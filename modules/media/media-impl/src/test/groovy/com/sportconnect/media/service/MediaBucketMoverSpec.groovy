package com.sportconnect.media.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.common.exception.ServiceUnavailableException
import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.model.MediaStatus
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

/**
 * MEDIA-5: moving a picture between buckets. Mocks only; the real objects and the race are proven in MediaIntegrationTest and
 * MediaPostgresRaceTest.
 */
class MediaBucketMoverSpec extends Specification {

    static final UUID OWNER = UUID.randomUUID()
    static final Instant NOW = Instant.parse('2026-12-26T10:00:00Z')
    static final String PUBLIC_CACHE = 'public, max-age=31536000, immutable'
    static final String PRIVATE_CACHE = 'private, max-age=3600'

    MediaRepository repository = Mock()
    MediaStorage storage = Mock()
    PlatformTransactionManager transactions = Mock()
    def properties = new MediaProperties()
    MediaBucketMover mover

    Set<String> missing = [] as Set

    def setup() {
        mover = new MediaBucketMover(repository, storage, properties, transactions)
        mover.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
        storage.head(*_) >> { bucket, key -> missing.contains(key) ? null : new MediaStorage.ObjectInfo(1L) }
    }

    def media(MediaStatus status = MediaStatus.ATTACHED, MediaBucket bucket = MediaBucket.PRIVATE, UUID owner = OWNER) {
        new Media(id: UUID.randomUUID(), ownerUserId: owner, purpose: MediaPurpose.POST_PRIVATE, bucket: bucket, status: status)
    }

    def "a private picture moves to the public bucket: both variants are read, written with the public cache header, then the row switches"() {
        given:
        def m = media()
        repository.findById(m.id) >> Optional.of(m)
        storage.get('sc-media-private', "m/${m.id}/full.webp") >> ([1, 2, 3] as byte[])
        storage.get('sc-media-private', "m/${m.id}/thumb.webp") >> ([4, 5] as byte[])

        when:
        mover.move(m.id, OWNER, true)

        then: 'the copies are written first'
        1 * storage.put('sc-media-public', "m/${m.id}/full.webp", { it == ([1, 2, 3] as byte[]) }, 'image/webp', PUBLIC_CACHE)
        1 * storage.put('sc-media-public', "m/${m.id}/thumb.webp", { it == ([4, 5] as byte[]) }, 'image/webp', PUBLIC_CACHE)

        then: 'the row switches with one compare-and-set, only after both copies exist'
        1 * repository.switchBucket(m.id, MediaBucket.PRIVATE, MediaBucket.PUBLIC, NOW,
                { it == [MediaStatus.READY, MediaStatus.ATTACHED] as Set }) >> 1

        and: 'nothing is deleted here: the old objects are the sweep\'s, after the grace period'
        0 * storage.delete(*_)
    }

    def "a public picture moves to the private bucket with the private cache header"() {
        given:
        def m = media(MediaStatus.READY, MediaBucket.PUBLIC)
        repository.findById(m.id) >> Optional.of(m)
        storage.get('sc-media-public', _) >> ([9] as byte[])

        when:
        mover.move(m.id, OWNER, false)

        then:
        2 * storage.put('sc-media-private', _, _, 'image/webp', PRIVATE_CACHE)
        1 * repository.switchBucket(m.id, MediaBucket.PUBLIC, MediaBucket.PRIVATE, NOW, _) >> 1
    }

    def "a picture already in the target bucket is left alone"() {
        given:
        def m = media(MediaStatus.ATTACHED, MediaBucket.PUBLIC)
        repository.findById(m.id) >> Optional.of(m)

        when:
        mover.move(m.id, OWNER, true)

        then:
        0 * storage._
        0 * repository.switchBucket(*_)
    }

    def "another owner's picture is MEDIA_NOT_FOUND"() {
        given:
        def theirs = media(MediaStatus.ATTACHED, MediaBucket.PRIVATE, UUID.randomUUID())
        repository.findById(theirs.id) >> Optional.of(theirs)

        when:
        mover.move(theirs.id, OWNER, true)

        then:
        def e = thrown(NotFoundException)
        e.errorCode == 'MEDIA_NOT_FOUND'
        0 * storage._
        0 * repository.switchBucket(*_)
    }

    def "an unknown id is the same MEDIA_NOT_FOUND"() {
        given:
        def missing = UUID.randomUUID()
        repository.findById(missing) >> Optional.empty()

        when:
        mover.move(missing, OWNER, true)

        then:
        def e = thrown(NotFoundException)
        e.errorCode == 'MEDIA_NOT_FOUND'
        0 * storage._
    }

    def "a picture that is not confirmed or is gone cannot move"() {
        given:
        def m = media(status)
        repository.findById(m.id) >> Optional.of(m)

        when:
        mover.move(m.id, OWNER, true)

        then:
        def e = thrown(type)
        e.errorCode == code
        0 * storage._
        0 * repository.switchBucket(*_)

        where:
        status               | type                 | code
        MediaStatus.PENDING  | BadRequestException  | 'MEDIA_NOT_READY'
        MediaStatus.RELEASED | ConflictException    | 'MEDIA_EXPIRED'
        MediaStatus.DELETED  | ConflictException    | 'MEDIA_EXPIRED'
    }

    def "a failed read changes nothing and answers MEDIA_STORAGE_UNAVAILABLE"() {
        given:
        def m = media()
        repository.findById(m.id) >> Optional.of(m)
        storage.get(*_) >> { throw new MediaStorageException('down', null) }

        when:
        mover.move(m.id, OWNER, true)

        then:
        def e = thrown(ServiceUnavailableException)
        e.errorCode == 'MEDIA_STORAGE_UNAVAILABLE'
        0 * storage.put(*_)
        0 * repository.switchBucket(*_)
    }

    def "a failed write removes the copy already written and does not switch the row"() {
        given:
        def m = media()
        repository.findById(m.id) >> Optional.of(m)
        storage.get(*_) >> ([1] as byte[])
        storage.put(_, { it.endsWith('full.webp') }, *_) >> null
        storage.put(_, { it.endsWith('thumb.webp') }, *_) >> { throw new MediaStorageException('full', null) }

        when:
        mover.move(m.id, OWNER, true)

        then:
        thrown(ServiceUnavailableException)
        1 * storage.delete('sc-media-public', "m/${m.id}/full.webp")
        1 * storage.delete('sc-media-public', "m/${m.id}/thumb.webp")
        0 * storage.delete('sc-media-private', _)
        0 * repository.switchBucket(*_)
    }

    def "losing the switch to another move of the same picture is a success and keeps the copies"() {
        given:
        def m = media()
        def after = new Media(id: m.id, ownerUserId: OWNER, bucket: MediaBucket.PUBLIC, status: MediaStatus.ATTACHED)
        repository.findById(m.id) >>> [Optional.of(m), Optional.of(after)]
        storage.get(*_) >> ([1] as byte[])
        repository.switchBucket(*_) >> 0

        when:
        mover.move(m.id, OWNER, true)

        then:
        noExceptionThrown()
        0 * storage.delete(*_)
    }

    def "losing the switch because the picture was released removes the copies written here"() {
        given:
        def m = media()
        def after = new Media(id: m.id, ownerUserId: OWNER, bucket: MediaBucket.PRIVATE, status: MediaStatus.RELEASED)
        repository.findById(m.id) >>> [Optional.of(m), Optional.of(after)]
        storage.get(*_) >> ([1] as byte[])
        repository.switchBucket(*_) >> 0

        when:
        mover.move(m.id, OWNER, true)

        then:
        def e = thrown(ConflictException)
        e.errorCode == 'MEDIA_EXPIRED'
        1 * storage.delete('sc-media-public', "m/${m.id}/full.webp")
        1 * storage.delete('sc-media-public', "m/${m.id}/thumb.webp")
        0 * storage.delete('sc-media-private', _)
    }

    def "an object missing from the new bucket right after the switch is written again (a sweep cleanup raced the move)"() {
        given: 'a picture moved away and straight back: the sweep deleted what this move had just written'
        def m = media()
        repository.findById(m.id) >> Optional.of(m)
        storage.get('sc-media-private', "m/${m.id}/full.webp") >> ([1, 2, 3] as byte[])
        storage.get('sc-media-private', "m/${m.id}/thumb.webp") >> ([4, 5] as byte[])
        repository.switchBucket(*_) >> 1
        missing << "m/${m.id}/full.webp".toString()

        when:
        mover.move(m.id, OWNER, true)

        then: 'the two normal writes, then exactly one more for the missing variant'
        2 * storage.put('sc-media-public', "m/${m.id}/full.webp", { it == ([1, 2, 3] as byte[]) }, 'image/webp', PUBLIC_CACHE)
        1 * storage.put('sc-media-public', "m/${m.id}/thumb.webp", { it == ([4, 5] as byte[]) }, 'image/webp', PUBLIC_CACHE)
    }
}
