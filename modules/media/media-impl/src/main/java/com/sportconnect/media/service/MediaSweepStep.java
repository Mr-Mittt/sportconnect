package com.sportconnect.media.service;

import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.storage.MediaStorage;
import com.sportconnect.media.storage.MediaStorageException;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * One row of the sweep, in its own transaction (MEDIA-1). A separate bean from {@link MediaSweepRunner} so the transaction
 * proxy applies to the call.
 *
 * <p>The row is locked with {@code FOR UPDATE SKIP LOCKED} and re-checked under the lock, so a row another runner holds, or one a
 * request just claimed, is skipped. A request that tries to claim a row while this step holds it waits for the commit and then
 * finds the status changed, so the picture is never both attached and deleted.
 */
@Slf4j
@Component
public class MediaSweepStep {

    private final MediaRepository repository;
    private final MediaStorage storage;
    private final MediaProperties properties;
    private Clock clock = Clock.systemUTC();

    public MediaSweepStep(MediaRepository repository, MediaStorage storage, MediaProperties properties) {
        this.repository = repository;
        this.storage = storage;
        this.properties = properties;
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    /**
     * Deletes the objects of one row and marks it {@code DELETED}; or, for a row that only has old objects left in the bucket it moved
     * out of (MEDIA-5, {@code cleanup_bucket}), deletes those and clears the column, leaving the status alone.
     *
     * @return true when the row was handled (deleted, or its delete failed and was counted), false when it was skipped
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean sweepOne(UUID id) {
        Optional<Media> locked = repository.findByIdForUpdateSkipLocked(id);
        if (locked.isEmpty()) {
            return false;
        }
        Media media = locked.get();
        Instant now = clock.instant();
        String reason = eligibleReason(media, now);
        boolean cleanupDue = cleanupDue(media, now);
        if (reason == null && !cleanupDue) {
            return false;
        }
        try {
            MediaBucket old = media.getCleanupBucket();
            if (old != null && old != media.getBucket()) {
                deleteVariants(id, old);
            }
            if (reason != null) {
                storage.delete(properties.getPrivateBucket(), MediaUploadService.incomingKey(id));
                deleteVariants(id, media.getBucket());
                media.setStatus(MediaStatus.DELETED);
                media.setStatusChangedAt(now);
                if (media.getFailureReason() == null && !reason.isEmpty()) {
                    media.setFailureReason(reason);
                }
            }
            media.setCleanupBucket(null);
        } catch (MediaStorageException e) {
            media.setAttempts(media.getAttempts() + 1);
            if (media.getAttempts() >= properties.getSweep().getMaxAttempts()) {
                log.error("Media {} ({}): {} deletes failed, giving up; its objects are still in the store", id, media.getStatus(),
                        media.getAttempts(), e);
            } else {
                log.warn("Media {} ({}): delete failed (attempt {}), the next sweep retries", id, media.getStatus(), media.getAttempts(), e);
            }
        }
        return true;
    }

    private void deleteVariants(UUID id, MediaBucket bucket) {
        String name = bucket == MediaBucket.PUBLIC ? properties.getPublicBucket() : properties.getPrivateBucket();
        for (MediaVariant variant : MediaVariant.values()) {
            storage.delete(name, MediaUploadService.variantKey(id, variant));
        }
    }

    /** MEDIA-5: a moved picture whose old objects are past the grace period (a reader may have held the old URL until then). */
    private boolean cleanupDue(Media media, Instant now) {
        return media.getCleanupBucket() != null && media.getAttempts() < properties.getSweep().getMaxAttempts()
                && media.getStatusChangedAt().isBefore(now.minus(properties.getSweep().getCleanupGrace()));
    }

    /** The reason to record ("" for none), or null when the row is not due. */
    private String eligibleReason(Media media, Instant now) {
        MediaProperties.Sweep sweep = properties.getSweep();
        if (media.getAttempts() >= sweep.getMaxAttempts()) {
            return null;
        }
        return switch (media.getStatus()) {
            case PENDING -> media.getStatusChangedAt().isBefore(now.minus(sweep.getPendingTtl())) ? "EXPIRED" : null;
            case READY -> media.getStatusChangedAt().isBefore(now.minus(sweep.getReadyTtl())) ? "NEVER_ATTACHED" : null;
            case RELEASED -> "";
            default -> null;
        };
    }
}
