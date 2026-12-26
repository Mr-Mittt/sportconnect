package com.sportconnect.media.service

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
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

/** MEDIA-1: the sweep's per-row step (its four rules, its failure cap) and its run. Mocks only; the locking is proven on PostgreSQL. */
class MediaSweepSpec extends Specification {

    static final Instant NOW = Instant.parse('2026-12-15T10:00:00Z')

    MediaRepository repository = Mock()
    MediaStorage storage = Mock()
    def properties = new MediaProperties()
    MediaSweepStep step

    def setup() {
        step = new MediaSweepStep(repository, storage, properties)
        step.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
    }

    def row(MediaStatus status, Duration age, MediaBucket bucket = MediaBucket.PUBLIC, int attempts = 0, String reason = null) {
        new Media(id: UUID.randomUUID(), ownerUserId: UUID.randomUUID(), purpose: MediaPurpose.USER_AVATAR, bucket: bucket,
                status: status, attempts: attempts, failureReason: reason, statusChangedAt: NOW.minus(age))
    }

    def "a row another runner holds, or that is gone, is skipped"() {
        given:
        def id = UUID.randomUUID()
        repository.findByIdForUpdateSkipLocked(id) >> Optional.empty()

        when:
        def handled = step.sweepOne(id)

        then:
        !handled
        0 * storage._
    }

    def "a PENDING row older than an hour expires: the raw upload and the variants go, the reason is EXPIRED"() {
        given:
        def media = row(MediaStatus.PENDING, Duration.ofMinutes(61))
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        def handled = step.sweepOne(media.id)

        then:
        handled
        1 * storage.delete('sc-media-private', "incoming/${media.id}")
        1 * storage.delete('sc-media-public', "m/${media.id}/thumb.webp")
        1 * storage.delete('sc-media-public', "m/${media.id}/full.webp")
        media.status == MediaStatus.DELETED
        media.failureReason == 'EXPIRED'
        media.statusChangedAt == NOW
    }

    def "a group picture's variants are deleted from the private bucket"() {
        given:
        def media = row(MediaStatus.RELEASED, Duration.ofMinutes(1), MediaBucket.PRIVATE)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        step.sweepOne(media.id)

        then:
        1 * storage.delete('sc-media-private', "m/${media.id}/full.webp")
        0 * storage.delete('sc-media-public', _)
        _ * storage.delete(*_)
    }

    def "a READY row never attached within a day is deleted as NEVER_ATTACHED"() {
        given:
        def media = row(MediaStatus.READY, Duration.ofHours(25))
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        step.sweepOne(media.id)

        then:
        media.status == MediaStatus.DELETED
        media.failureReason == 'NEVER_ATTACHED'
    }

    def "a RELEASED row is deleted at once and keeps the reason it was released with"() {
        given:
        def evicted = row(MediaStatus.RELEASED, Duration.ofSeconds(5), MediaBucket.PUBLIC, 0, 'EVICTED')
        def replaced = row(MediaStatus.RELEASED, Duration.ofSeconds(5))
        repository.findByIdForUpdateSkipLocked(evicted.id) >> Optional.of(evicted)
        repository.findByIdForUpdateSkipLocked(replaced.id) >> Optional.of(replaced)

        when:
        step.sweepOne(evicted.id)
        step.sweepOne(replaced.id)

        then:
        evicted.status == MediaStatus.DELETED && evicted.failureReason == 'EVICTED'
        replaced.status == MediaStatus.DELETED && replaced.failureReason == null
    }

    def "a row that is not due, or is in use, is left alone and not deleted from the store"() {
        given:
        def media = row(status, age)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        def handled = step.sweepOne(media.id)

        then:
        !handled
        0 * storage._
        media.status == status

        where:
        status               | age
        MediaStatus.PENDING  | Duration.ofMinutes(59)
        MediaStatus.READY    | Duration.ofHours(23)
        MediaStatus.ATTACHED | Duration.ofDays(400)
        MediaStatus.DELETED  | Duration.ofDays(400)
    }

    def "a failed delete keeps the row, counts the attempt and does not throw"() {
        given:
        def media = row(MediaStatus.RELEASED, Duration.ofMinutes(5))
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)
        storage.delete(*_) >> { throw new MediaStorageException('R2 is down', null) }

        when:
        def handled = step.sweepOne(media.id)

        then:
        handled
        media.status == MediaStatus.RELEASED
        media.attempts == 1
    }

    def "a row that failed five times is given up on: not attempted again"() {
        given:
        def media = row(MediaStatus.RELEASED, Duration.ofDays(2), MediaBucket.PUBLIC, 5)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        def handled = step.sweepOne(media.id)

        then:
        !handled
        0 * storage._
    }

    // ---- the run ----------------------------------------------------------------------------------------------------------------

    def moved(MediaStatus status, Duration age, MediaBucket bucket, MediaBucket old, int attempts = 0) {
        def media = row(status, age, bucket, attempts)
        media.cleanupBucket = old
        media
    }

    def "a moved picture's old objects are deleted after the grace period and the column is cleared; the picture stays attached"() {
        given:
        def media = moved(MediaStatus.ATTACHED, Duration.ofMinutes(16), MediaBucket.PUBLIC, MediaBucket.PRIVATE)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        def handled = step.sweepOne(media.id)

        then:
        handled
        1 * storage.delete('sc-media-private', "m/${media.id}/full.webp")
        1 * storage.delete('sc-media-private', "m/${media.id}/thumb.webp")
        0 * storage.delete('sc-media-public', _)
        0 * storage.delete(_, { it.startsWith('incoming/') })
        media.status == MediaStatus.ATTACHED
        media.cleanupBucket == null
        media.statusChangedAt == NOW.minus(Duration.ofMinutes(16))
    }

    def "a moved picture still inside the grace period is left alone"() {
        given:
        def media = moved(MediaStatus.ATTACHED, Duration.ofMinutes(10), MediaBucket.PUBLIC, MediaBucket.PRIVATE)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        def handled = step.sweepOne(media.id)

        then:
        !handled
        0 * storage._
        media.cleanupBucket == MediaBucket.PRIVATE
    }

    def "a released picture that had moved is deleted from both buckets"() {
        given:
        def media = moved(MediaStatus.RELEASED, Duration.ofMinutes(1), MediaBucket.PUBLIC, MediaBucket.PRIVATE)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        step.sweepOne(media.id)

        then:
        1 * storage.delete('sc-media-private', "m/${media.id}/full.webp")
        1 * storage.delete('sc-media-private', "m/${media.id}/thumb.webp")
        1 * storage.delete('sc-media-public', "m/${media.id}/full.webp")
        1 * storage.delete('sc-media-public', "m/${media.id}/thumb.webp")
        _ * storage.delete(_, "incoming/${media.id}")
        media.status == MediaStatus.DELETED
        media.cleanupBucket == null
    }

    def "the live bucket is never deleted: a cleanup column equal to the bucket is only cleared"() {
        given:
        def media = moved(MediaStatus.ATTACHED, Duration.ofMinutes(16), MediaBucket.PUBLIC, MediaBucket.PUBLIC)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        step.sweepOne(media.id)

        then:
        0 * storage._
        media.cleanupBucket == null
        media.status == MediaStatus.ATTACHED
    }

    def "a failed cleanup keeps the column, counts the attempt and does not throw"() {
        given:
        def media = moved(MediaStatus.ATTACHED, Duration.ofMinutes(16), MediaBucket.PUBLIC, MediaBucket.PRIVATE)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)
        storage.delete(*_) >> { throw new MediaStorageException('down', null) }

        when:
        def handled = step.sweepOne(media.id)

        then:
        handled
        media.attempts == 1
        media.cleanupBucket == MediaBucket.PRIVATE
        media.status == MediaStatus.ATTACHED
    }

    def "a moved picture that failed five times is given up on"() {
        given:
        def media = moved(MediaStatus.ATTACHED, Duration.ofMinutes(16), MediaBucket.PUBLIC, MediaBucket.PRIVATE, 5)
        repository.findByIdForUpdateSkipLocked(media.id) >> Optional.of(media)

        when:
        def handled = step.sweepOne(media.id)

        then:
        !handled
        0 * storage._
    }

    def "a run takes one batch of due ids, handles each, and purges old finished rows"() {
        given:
        PlatformTransactionManager transactions = Mock()
        MediaSweepStep stepMock = Mock()
        def runner = new MediaSweepRunner(repository, stepMock, properties, transactions)
        runner.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
        def a = UUID.randomUUID(); def b = UUID.randomUUID(); def c = UUID.randomUUID()

        when:
        def handled = runner.runOnce()

        then:
        1 * repository.findSweepCandidateIds(MediaStatus.PENDING, NOW.minus(Duration.ofHours(1)), MediaStatus.READY,
                NOW.minus(Duration.ofHours(24)), MediaStatus.RELEASED, NOW.minus(Duration.ofMinutes(15)), 5, { it.pageSize == 100 }) >> [a, b, c]
        1 * stepMock.sweepOne(a) >> true
        1 * stepMock.sweepOne(b) >> false
        1 * stepMock.sweepOne(c) >> true
        1 * repository.purgeDeletedBefore(NOW.minus(Duration.ofDays(90)), 500) >> 7
        handled == 2
    }

    def "one row that blows up does not stop the rest of the run"() {
        given:
        PlatformTransactionManager transactions = Mock()
        MediaSweepStep stepMock = Mock()
        def runner = new MediaSweepRunner(repository, stepMock, properties, transactions)
        def a = UUID.randomUUID(); def b = UUID.randomUUID()
        repository.findSweepCandidateIds(*_) >> [a, b]
        stepMock.sweepOne(a) >> { throw new IllegalStateException('boom') }

        when:
        def handled = runner.runOnce()

        then:
        1 * stepMock.sweepOne(b) >> true
        handled == 1
    }
}
