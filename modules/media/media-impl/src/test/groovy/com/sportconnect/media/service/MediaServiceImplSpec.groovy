package com.sportconnect.media.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.model.MediaStatus
import com.sportconnect.media.api.model.MediaVariant
import com.sportconnect.media.config.MediaProperties
import com.sportconnect.media.entity.Media
import com.sportconnect.media.entity.MediaBucket
import com.sportconnect.media.repository.MediaRepository
import com.sportconnect.media.repository.MediaUrlView
import com.sportconnect.media.storage.PrivateUrlSigner
import spock.lang.Specification

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** MEDIA-1: what other domains call: claim, release and the batch of URLs. */
class MediaServiceImplSpec extends Specification {

    static final UUID OWNER = UUID.randomUUID()
    static final Instant NOW = Instant.parse('2026-12-15T10:30:00Z')

    MediaRepository repository = Mock()
    def properties = new MediaProperties(publicBaseUrl: 'https://cdn.example.test/', endpoint: 'http://localhost:9000')
    def signer = new PrivateUrlSigner('http://localhost:9000', 'us-east-1', 'minioadmin', 'minioadmin')
    MediaBucketMover mover = Mock()
    MediaServiceImpl service

    def setup() {
        service = new MediaServiceImpl(repository, properties, signer, mover)
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
    }

    def row(UUID id, MediaStatus status, UUID owner = OWNER, MediaPurpose purpose = MediaPurpose.USER_AVATAR) {
        new Media(id: id, ownerUserId: owner, purpose: purpose, status: status)
    }

    def "claim is one atomic update for this owner and purpose"() {
        given:
        def id = UUID.randomUUID()

        when:
        service.claim(id, OWNER, MediaPurpose.USER_AVATAR)

        then:
        1 * repository.claim(id, OWNER, MediaPurpose.USER_AVATAR, NOW, MediaStatus.READY, MediaStatus.ATTACHED) >> 1
        0 * repository.findById(_)
    }

    def "a claim that changes nothing names why: someone else's, another purpose or unknown are all MEDIA_NOT_FOUND"() {
        given:
        def id = UUID.randomUUID()
        repository.claim(*_) >> 0
        repository.findById(id) >> found

        when:
        service.claim(id, OWNER, MediaPurpose.USER_AVATAR)

        then:
        def e = thrown(NotFoundException)
        e.errorCode == 'MEDIA_NOT_FOUND'

        where:
        found << [Optional.empty(),
                  Optional.of(new Media(ownerUserId: UUID.randomUUID(), purpose: MediaPurpose.USER_AVATAR, status: MediaStatus.READY)),
                  Optional.of(new Media(ownerUserId: OWNER, purpose: MediaPurpose.GROUP_AVATAR, status: MediaStatus.READY))]
    }

    def "the caller's own picture explains itself: not confirmed, in use, or gone"() {
        given:
        def id = UUID.randomUUID()
        repository.claim(*_) >> 0
        repository.findById(id) >> Optional.of(row(id, status))

        when:
        service.claim(id, OWNER, MediaPurpose.USER_AVATAR)

        then:
        def e = thrown(exception)
        e.errorCode == code

        where:
        status                | exception          | code
        MediaStatus.PENDING   | BadRequestException | 'MEDIA_NOT_READY'
        MediaStatus.ATTACHED  | ConflictException   | 'MEDIA_ALREADY_USED'
        MediaStatus.RELEASED  | ConflictException   | 'MEDIA_EXPIRED'
        MediaStatus.DELETED   | ConflictException   | 'MEDIA_EXPIRED'
    }

    def "B13: a claim of a set of purposes is one atomic update that accepts any of them"() {
        given:
        def id = UUID.randomUUID()
        def purposes = [MediaPurpose.POST_PUBLIC, MediaPurpose.POST_PRIVATE] as Set

        when:
        service.claim(id, OWNER, purposes)

        then:
        1 * repository.claimOneOf(id, OWNER, purposes, NOW, MediaStatus.READY, MediaStatus.ATTACHED) >> 1
        0 * repository.findById(_)
    }

    def "B13: a set claim that changes nothing names why, and a purpose outside the set is MEDIA_NOT_FOUND"() {
        given:
        def id = UUID.randomUUID()
        repository.claimOneOf(*_) >> 0
        repository.findById(id) >> Optional.of(row(id, status, OWNER, purpose))

        when:
        service.claim(id, OWNER, [MediaPurpose.POST_PUBLIC, MediaPurpose.POST_PRIVATE] as Set)

        then:
        def e = thrown(exception)
        e.errorCode == code

        where:
        status               | purpose                    | exception           | code
        MediaStatus.READY    | MediaPurpose.USER_AVATAR   | NotFoundException   | 'MEDIA_NOT_FOUND'
        MediaStatus.PENDING  | MediaPurpose.POST_PRIVATE  | BadRequestException | 'MEDIA_NOT_READY'
        MediaStatus.ATTACHED | MediaPurpose.POST_PUBLIC   | ConflictException   | 'MEDIA_ALREADY_USED'
        MediaStatus.RELEASED | MediaPurpose.POST_PRIVATE  | ConflictException   | 'MEDIA_EXPIRED'
    }

    def "B13: a set claim with no purpose is refused before any query"() {
        when:
        service.claim(UUID.randomUUID(), OWNER, [] as Set)

        then:
        thrown(IllegalArgumentException)
        0 * repository._
    }

    def "release moves ATTACHED to RELEASED and is a no-op for anything else"() {
        given:
        def id = UUID.randomUUID()

        when:
        service.release(id)

        then:
        1 * repository.release(id, NOW, MediaStatus.ATTACHED, MediaStatus.RELEASED) >> 0
        notThrown(Exception)
    }

    def "no ids is no query"() {
        expect:
        service.getUrls(ids) == [:]

        where:
        ids << [null, []]
    }

    def "one query for the whole page: public pictures get the CDN URL, private ones a signed URL"() {
        given:
        def publicId = UUID.randomUUID()
        def privateId = UUID.randomUUID()
        def missing = UUID.randomUUID()

        when:
        def urls = service.getUrls([publicId, privateId, missing], MediaVariant.THUMB)

        then:
        1 * repository.findUrlViews({ it as Set == [publicId, privateId, missing] as Set }, [MediaStatus.READY, MediaStatus.ATTACHED] as Set) >>
                [new MediaUrlView(publicId, MediaBucket.PUBLIC), new MediaUrlView(privateId, MediaBucket.PRIVATE)]
        urls[publicId] == "https://cdn.example.test/m/${publicId}/thumb.webp"
        urls[privateId].startsWith("http://localhost:9000/sc-media-private/m/${privateId}/thumb.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256")
        !urls.containsKey(missing)
    }

    def "the default variant is FULL"() {
        given:
        def id = UUID.randomUUID()
        repository.findUrlViews(*_) >> [new MediaUrlView(id, MediaBucket.PUBLIC)]

        expect:
        service.getUrls([id])[id].endsWith("/m/${id}/full.webp")
    }

    def "a private URL is the same text all hour, so the browser can cache it"() {
        given:
        def id = UUID.randomUUID()
        repository.findUrlViews(*_) >> [new MediaUrlView(id, MediaBucket.PRIVATE)]

        when:
        def first = service.getUrls([id])[id]
        service.setClock(Clock.fixed(Instant.parse('2026-12-15T10:59:00Z'), ZoneOffset.UTC))
        def later = service.getUrls([id])[id]
        service.setClock(Clock.fixed(Instant.parse('2026-12-15T11:01:00Z'), ZoneOffset.UTC))
        def nextHour = service.getUrls([id])[id]

        then:
        first == later
        first != nextHour
    }

    def "changeBucket hands the move to the mover"() {
        given:
        def id = UUID.randomUUID()

        when:
        service.changeBucket(id, OWNER, true)

        then:
        1 * mover.move(id, OWNER, true)
    }

    def "changeBucket suspends the caller's transaction: no database transaction may be open during an object-store call"() {
        expect:
        MediaServiceImpl.getMethod('changeBucket', UUID, UUID, boolean)
                .getAnnotation(org.springframework.transaction.annotation.Transactional).propagation() ==
                org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED
    }
}
