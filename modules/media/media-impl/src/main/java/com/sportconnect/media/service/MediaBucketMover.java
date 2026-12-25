package com.sportconnect.media.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.common.exception.ServiceUnavailableException;
import com.sportconnect.media.MediaErrorCodes;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.storage.MediaStorage;
import com.sportconnect.media.storage.MediaStorageException;
import java.time.Clock;
import java.util.EnumMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Moves a picture's variants from one bucket to the other (MEDIA-5), for a post whose audience changed. The logic behind
 * {@code MediaService.changeBucket}.
 *
 * <p>The variants are read and written again ({@code get} then {@code put}) rather than server-side copied: they are a few hundred
 * kilobytes, and the cache header must change with the bucket (a public object is immutable for a year, a private one is cached for
 * an hour), which a copy would need a metadata-replace directive for. No database transaction is open during an object-store call;
 * the only transaction is the one compare-and-set that switches the row.
 *
 * <p>Order matters: the objects are written to the target first, the row switches second, the old objects are deleted last by the
 * sweep ({@code cleanup_bucket}, after the grace period). So at every instant the row points at a bucket that holds the objects, and
 * a failure at any step leaves the picture where it was. The one exception, a move straight back racing the sweep's cleanup, is
 * closed by {@code ensureWritten}.
 */
@Slf4j
@Service
public class MediaBucketMover {

    private static final Set<MediaStatus> MOVABLE = Set.of(MediaStatus.READY, MediaStatus.ATTACHED);

    private final MediaRepository repository;
    private final MediaStorage storage;
    private final MediaProperties properties;
    private final TransactionTemplate transactions;
    private Clock clock = Clock.systemUTC();

    public MediaBucketMover(MediaRepository repository, MediaStorage storage, MediaProperties properties,
                            PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.storage = storage;
        this.properties = properties;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    /**
     * Flow: load the row (someone else's or unknown is {@code MEDIA_NOT_FOUND}); not confirmed is {@code MEDIA_NOT_READY}, gone is
     * {@code MEDIA_EXPIRED}; already in the target bucket is a no-op; read both variants; write both to the target; switch the row
     * with one compare-and-set. When the compare-and-set changes nothing the row is read back: another move already put it in the
     * target (the objects are the same bytes, so that is success), otherwise it was released meanwhile and the copies written here
     * are removed again.
     *
     * @throws ServiceUnavailableException {@code MEDIA_STORAGE_UNAVAILABLE}: a read or write failed; the copies already written are
     *                                     removed (best effort) and the row is unchanged
     */
    public void move(UUID mediaId, UUID ownerId, boolean toPublic) {
        Media media = repository.findById(mediaId)
                .filter(found -> found.getOwnerUserId().equals(ownerId))
                .orElseThrow(() -> new NotFoundException(MediaErrorCodes.NOT_FOUND, "Picture not found", null));
        requireMovable(media);
        MediaBucket target = toPublic ? MediaBucket.PUBLIC : MediaBucket.PRIVATE;
        MediaBucket from = media.getBucket();
        if (from == target) {
            return;
        }
        Map<MediaVariant, byte[]> bytes = read(mediaId, from);
        write(mediaId, target, bytes);
        Integer switched = transactions.execute(status ->
                repository.switchBucket(mediaId, from, target, clock.instant(), MOVABLE));
        if (switched != null && switched > 0) {
            ensureWritten(mediaId, target, bytes);
            return;
        }
        Media current = repository.findById(mediaId).orElse(null);
        if (current != null && MOVABLE.contains(current.getStatus()) && current.getBucket() == target) {
            return; // another move of the same picture won with the same bytes
        }
        removeVariants(mediaId, target);
        throw new ConflictException(MediaErrorCodes.EXPIRED, "This picture is no longer available", null);
    }

    /**
     * After the switch, both variants must exist in the new bucket. They can be missing in one case: the picture was moved to the
     * other bucket and straight back inside the grace period, and the sweep deleted the first move's old objects (this bucket) just
     * after this call wrote them. The switch waits for the sweep's row lock, so by the time it has returned every older cleanup is
     * finished and this check is reliable; the bytes are still in memory, so a missing object is simply written again.
     */
    private void ensureWritten(UUID id, MediaBucket target, Map<MediaVariant, byte[]> bytes) {
        String cacheControl = MediaUploadService.cacheControlFor(target);
        try {
            for (Map.Entry<MediaVariant, byte[]> variant : bytes.entrySet()) {
                String key = MediaUploadService.variantKey(id, variant.getKey());
                if (storage.head(bucketName(target), key) == null) {
                    log.warn("Media {}: {} was missing from the {} bucket right after the move (a sweep cleanup raced it), writing it again",
                            id, variant.getKey(), target);
                    storage.put(bucketName(target), key, variant.getValue(), "image/webp", cacheControl);
                }
            }
        } catch (MediaStorageException e) {
            log.error("Media {}: the move succeeded but the objects in the {} bucket could not be verified; the picture may not load", id, target, e);
            throw unavailable(e);
        }
    }

    private static void requireMovable(Media media) {
        switch (media.getStatus()) {
            case READY, ATTACHED -> {
                // movable
            }
            case PENDING -> throw new BadRequestException(MediaErrorCodes.NOT_READY, "The picture has not been confirmed yet", null);
            default -> throw new ConflictException(MediaErrorCodes.EXPIRED, "This picture is no longer available", null);
        }
    }

    private Map<MediaVariant, byte[]> read(UUID id, MediaBucket from) {
        Map<MediaVariant, byte[]> bytes = new EnumMap<>(MediaVariant.class);
        try {
            for (MediaVariant variant : MediaVariant.values()) {
                bytes.put(variant, storage.get(bucketName(from), MediaUploadService.variantKey(id, variant)));
            }
        } catch (MediaStorageException e) {
            log.warn("Media {}: could not read the variants to move them", id, e);
            throw unavailable(e);
        }
        return bytes;
    }

    private void write(UUID id, MediaBucket target, Map<MediaVariant, byte[]> bytes) {
        String cacheControl = MediaUploadService.cacheControlFor(target);
        try {
            for (Map.Entry<MediaVariant, byte[]> variant : bytes.entrySet()) {
                storage.put(bucketName(target), MediaUploadService.variantKey(id, variant.getKey()), variant.getValue(), "image/webp",
                        cacheControl);
            }
        } catch (MediaStorageException e) {
            log.warn("Media {}: could not write the variants to the other bucket, removing what was written", id, e);
            removeVariants(id, target);
            throw unavailable(e);
        }
    }

    private void removeVariants(UUID id, MediaBucket bucket) {
        for (MediaVariant variant : MediaVariant.values()) {
            try {
                storage.delete(bucketName(bucket), MediaUploadService.variantKey(id, variant));
            } catch (MediaStorageException e) {
                log.warn("Media {}: could not remove the copied {} from the {} bucket after a failed move", id, variant, bucket, e);
            }
        }
    }

    private String bucketName(MediaBucket bucket) {
        return bucket == MediaBucket.PUBLIC ? properties.getPublicBucket() : properties.getPrivateBucket();
    }

    private static ServiceUnavailableException unavailable(MediaStorageException cause) {
        return new ServiceUnavailableException(MediaErrorCodes.STORAGE_UNAVAILABLE, "The picture store is not answering, try again", cause);
    }
}
