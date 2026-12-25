package com.sportconnect.media.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.common.exception.ServiceUnavailableException
import com.sportconnect.media.api.dto.UploadUrlRequest
import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.model.MediaStatus
import com.sportconnect.media.api.model.MediaVariant
import com.sportconnect.media.config.MediaProperties
import com.sportconnect.media.entity.Media
import com.sportconnect.media.entity.MediaBucket
import com.sportconnect.media.repository.MediaRepository
import com.sportconnect.media.storage.MediaStorage
import com.sportconnect.media.storage.MediaStorageException
import org.springframework.transaction.PlatformTransactionManager
import spock.lang.Specification

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** MEDIA-1: asking for an upload URL and confirming the upload, with the repository, the store and the image processor mocked. */
class MediaUploadServiceSpec extends Specification {

    static final UUID OWNER = UUID.randomUUID()
    static final Instant NOW = Instant.parse('2026-12-15T10:00:00Z')

    MediaRepository repository = Mock()
    MediaStorage storage = Mock()
    MediaImageProcessor processor = Mock()
    PlatformTransactionManager transactions = Mock()
    def properties = new MediaProperties()
    MediaUploadService service

    def setup() {
        service = new MediaUploadService(repository, storage, processor, properties, transactions)
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
    }

    static Media media(UUID id, MediaStatus status, UUID owner = OWNER, MediaPurpose purpose = MediaPurpose.USER_AVATAR) {
        new Media(id: id, ownerUserId: owner, purpose: purpose, status: status, contentType: 'image/jpeg', sizeBytes: 1000L,
                bucket: purpose.isPublicBucket() ? MediaBucket.PUBLIC : MediaBucket.PRIVATE, createdAt: NOW, statusChangedAt: NOW)
    }

    def processed() {
        new MediaImageProcessor.Processed(512, 384, [(MediaVariant.FULL): [1] as byte[], (MediaVariant.THUMB): [2] as byte[]])
    }

    // ---- upload-url ---------------------------------------------------------------------------------------------------------------

    def "a type that is not JPEG, PNG or WebP is refused before anything is written"() {
        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'image/gif', 1000L))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'MEDIA_TYPE_NOT_ALLOWED'
        0 * repository._
        0 * storage._
    }

    def "a file over the size cap is refused"() {
        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'image/png', properties.maxBytes + 1))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'MEDIA_TOO_LARGE'
        e.errorParams.maxBytes == properties.maxBytes
        0 * repository.save(_)
    }

    def "a PENDING row is stored for the owner and the URL is signed for the PRIVATE bucket under incoming/"() {
        given:
        def id = UUID.randomUUID()
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, _, _) >> 0L

        when:
        def response = service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'IMAGE/JPEG ', 2048L))

        then: 'a public-bucket purpose still uploads to the private bucket: a raw original is never public'
        1 * repository.save({ Media m ->
            m.ownerUserId == OWNER && m.status == MediaStatus.PENDING && m.bucket == MediaBucket.PUBLIC &&
                    m.purpose == MediaPurpose.USER_AVATAR && m.contentType == 'image/jpeg' && m.sizeBytes == 2048L &&
                    m.createdAt == NOW && m.statusChangedAt == NOW
        }) >> { Media m -> m.id = id; m }
        1 * storage.presignPut('sc-media-private', "incoming/${id}", 'image/jpeg', 2048L, properties.uploadUrlTtl) >>
                new MediaStorage.PresignedPut('https://upload', ['content-type': 'image/jpeg'])
        response.mediaId() == id
        response.uploadUrl() == 'https://upload'
        response.headers() == ['content-type': 'image/jpeg']
        response.expiresAt() == NOW.plus(properties.uploadUrlTtl)
    }

    def "under the limit nothing is evicted"() {
        given:
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, _, _) >> 9L
        repository.save(_) >> { Media m -> m.id = UUID.randomUUID(); m }
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_COVER, 'image/png', 10L))

        then:
        0 * repository.evict(*_)
    }

    def "the cap counts per purpose: a full set of post pictures does not evict an avatar upload"() {
        given:
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, MediaPurpose.POST_PRIVATE, _) >> 10L
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, MediaPurpose.USER_AVATAR, _) >> 0L
        repository.save(_) >> { Media m -> m.id = UUID.randomUUID(); m }
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'image/png', 10L))

        then:
        0 * repository.evict(*_)
        0 * repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(*_)
    }

    def "at the limit of one purpose only that purpose's oldest upload is evicted"() {
        given:
        def oldestPost = UUID.randomUUID()
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, MediaPurpose.POST_PRIVATE, _) >> 10L
        repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, MediaPurpose.POST_PRIVATE, MediaStatus.PENDING, _) >> [oldestPost]
        repository.save(_) >> { Media m -> m.id = UUID.randomUUID(); m }
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.POST_PRIVATE, 'image/jpeg', 10L))

        then:
        1 * repository.evict(oldestPost, 'EVICTED', NOW, _, MediaStatus.RELEASED) >> 1
        0 * repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, { it != MediaPurpose.POST_PRIVATE }, _, _)
    }

    def "a post picture is stored in the bucket its purpose names"() {
        given:
        repository.countByOwnerUserIdAndPurposeAndStatusIn(*_) >> 0L
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(purpose, 'image/jpeg', 10L))

        then:
        1 * repository.save({ Media m -> m.bucket == bucket && m.purpose == purpose }) >> { Media m -> m.id = UUID.randomUUID(); m }

        where:
        purpose                    | bucket
        MediaPurpose.POST_PUBLIC   | MediaBucket.PUBLIC
        MediaPurpose.POST_PRIVATE  | MediaBucket.PRIVATE
    }

    def "at the limit the oldest PENDING upload goes first, with the reason EVICTED"() {
        given:
        def oldestPending = UUID.randomUUID()
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, _, _) >> 10L
        repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, _, MediaStatus.PENDING, _) >> [oldestPending]
        repository.save(_) >> { Media m -> m.id = UUID.randomUUID(); m }
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'image/png', 10L))

        then: 'one is evicted (10 held, the new one would be the 11th), and a confirmed one is not asked for'
        1 * repository.evict(oldestPending, 'EVICTED', NOW, _, MediaStatus.RELEASED) >> 1
        0 * repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, _, MediaStatus.READY, _)
    }

    def "with no PENDING upload left the oldest confirmed-but-unattached one is evicted"() {
        given:
        def oldestReady = UUID.randomUUID()
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, _, _) >> 10L
        repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, _, MediaStatus.PENDING, _) >> []
        repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, _, MediaStatus.READY, _) >> [oldestReady]
        repository.save(_) >> { Media m -> m.id = UUID.randomUUID(); m }
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'image/png', 10L))

        then:
        1 * repository.evict(oldestReady, 'EVICTED', NOW, _, MediaStatus.RELEASED) >> 1
    }

    def "a candidate claimed between the read and the update is skipped and the next one is evicted"() {
        given:
        def claimedMeanwhile = UUID.randomUUID()
        def next = UUID.randomUUID()
        repository.countByOwnerUserIdAndPurposeAndStatusIn(OWNER, _, _) >> 10L
        repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, _, MediaStatus.PENDING, _) >> []
        repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(OWNER, _, MediaStatus.READY, _) >> [claimedMeanwhile, next]
        repository.save(_) >> { Media m -> m.id = UUID.randomUUID(); m }
        storage.presignPut(*_) >> new MediaStorage.PresignedPut('u', [:])

        when:
        service.createUploadUrl(OWNER, new UploadUrlRequest(MediaPurpose.USER_AVATAR, 'image/png', 10L))

        then:
        1 * repository.evict(claimedMeanwhile, 'EVICTED', NOW, _, MediaStatus.RELEASED) >> 0
        1 * repository.evict(next, 'EVICTED', NOW, _, MediaStatus.RELEASED) >> 1
    }

    // ---- confirm ------------------------------------------------------------------------------------------------------------------

    def "someone else's id and an unknown id are both MEDIA_NOT_FOUND"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> found

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(NotFoundException)
        e.errorCode == 'MEDIA_NOT_FOUND'
        0 * storage._

        where:
        found << [Optional.of(media(UUID.randomUUID(), MediaStatus.PENDING, UUID.randomUUID())), Optional.empty()]
    }

    def "a second confirm of an already READY or ATTACHED picture gives the same answer and touches nothing"() {
        given:
        def id = UUID.randomUUID()
        def row = media(id, status)
        row.width = 512; row.height = 384
        repository.findById(id) >> Optional.of(row)

        when:
        def response = service.confirm(OWNER, id)

        then:
        response.status() == status
        response.width() == 512
        0 * storage._
        0 * processor._

        where:
        status << [MediaStatus.READY, MediaStatus.ATTACHED]
    }

    def "an upload that was released, evicted or expired is MEDIA_EXPIRED for its owner"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, status))

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(ConflictException)
        e.errorCode == 'MEDIA_EXPIRED'

        where:
        status << [MediaStatus.RELEASED, MediaStatus.DELETED]
    }

    def "no free decode permit is MEDIA_BUSY (503)"() {
        given:
        properties.concurrentConfirms = 0
        service = new MediaUploadService(repository, storage, processor, properties, transactions)
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, MediaStatus.PENDING))

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(ServiceUnavailableException)
        e.errorCode == 'MEDIA_BUSY'
        0 * storage._
    }

    def "confirm before the file arrived is MEDIA_NOT_UPLOADED"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, MediaStatus.PENDING))
        storage.head('sc-media-private', "incoming/${id}") >> null

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'MEDIA_NOT_UPLOADED'
    }

    def "an uploaded object over the size cap is MEDIA_TOO_LARGE and is not read"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, MediaStatus.PENDING))
        storage.head(*_) >> new MediaStorage.ObjectInfo(properties.maxBytes + 1)

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'MEDIA_TOO_LARGE'
        0 * storage.get(*_)
    }

    def "bytes that are not a picture are MEDIA_INVALID_IMAGE with the reason, and the row stays PENDING"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, MediaStatus.PENDING))
        storage.head(*_) >> new MediaStorage.ObjectInfo(10L)
        storage.get(*_) >> ([1, 2, 3] as byte[])
        processor.process(_, _) >> { throw new MediaImageException('FORMAT', 'no') }

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'MEDIA_INVALID_IMAGE'
        e.errorParams.reason == 'FORMAT'
        0 * repository.markReady(*_)
        0 * storage.put(*_)
    }

    def "a store failure is MEDIA_STORAGE_UNAVAILABLE (503)"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, MediaStatus.PENDING))
        storage.head(*_) >> { throw new MediaStorageException('down', null) }

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(ServiceUnavailableException)
        e.errorCode == 'MEDIA_STORAGE_UNAVAILABLE'
    }

    def "a good upload writes both variants to the purpose's bucket, flips PENDING to READY and deletes the raw upload"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >> Optional.of(media(id, purpose.isPublicBucket() ? MediaStatus.PENDING : MediaStatus.PENDING, OWNER, purpose))
        storage.head(*_) >> new MediaStorage.ObjectInfo(10L)
        storage.get('sc-media-private', "incoming/${id}") >> ([9] as byte[])
        processor.process(_, purpose) >> processed()

        when:
        def response = service.confirm(OWNER, id)

        then:
        1 * storage.put(bucket, "m/${id}/full.webp", _, 'image/webp', cache)
        1 * storage.put(bucket, "m/${id}/thumb.webp", _, 'image/webp', cache)
        then:
        1 * repository.markReady(id, 512, 384, NOW, MediaStatus.PENDING, MediaStatus.READY) >> 1
        then:
        1 * storage.delete('sc-media-private', "incoming/${id}")
        response.status() == MediaStatus.READY
        response.width() == 512 && response.height() == 384

        where:
        purpose                  | bucket            | cache
        MediaPurpose.USER_AVATAR | 'sc-media-public'  | 'public, max-age=31536000, immutable'
        MediaPurpose.GROUP_COVER | 'sc-media-private' | 'private, max-age=3600'
        MediaPurpose.GROUP_FUND_QR | 'sc-media-private' | 'private, max-age=3600'
    }

    def "when a second confirm won the race this one answers the same and keeps the variants"() {
        given:
        def id = UUID.randomUUID()
        def ready = media(id, MediaStatus.READY)
        ready.width = 512; ready.height = 384
        repository.findById(id) >>> [Optional.of(media(id, MediaStatus.PENDING)), Optional.of(ready)]
        storage.head(*_) >> new MediaStorage.ObjectInfo(10L)
        storage.get(*_) >> ([9] as byte[])
        processor.process(*_) >> processed()
        repository.markReady(*_) >> 0

        when:
        def response = service.confirm(OWNER, id)

        then:
        response.status() == MediaStatus.READY
        0 * storage.delete(*_)
    }

    def "when the sweep expired the row meanwhile the variants this call wrote are removed and the answer is MEDIA_EXPIRED"() {
        given:
        def id = UUID.randomUUID()
        repository.findById(id) >>> [Optional.of(media(id, MediaStatus.PENDING)), Optional.of(media(id, MediaStatus.DELETED))]
        storage.head(*_) >> new MediaStorage.ObjectInfo(10L)
        storage.get(*_) >> ([9] as byte[])
        processor.process(*_) >> processed()
        repository.markReady(*_) >> 0

        when:
        service.confirm(OWNER, id)

        then:
        def e = thrown(ConflictException)
        e.errorCode == 'MEDIA_EXPIRED'
        1 * storage.delete('sc-media-public', "m/${id}/full.webp")
        1 * storage.delete('sc-media-public', "m/${id}/thumb.webp")
    }
}
