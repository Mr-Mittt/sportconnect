package com.sportconnect.media.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.common.exception.ServiceUnavailableException;
import com.sportconnect.media.MediaErrorCodes;
import com.sportconnect.media.api.dto.MediaResponse;
import com.sportconnect.media.api.dto.UploadUrlRequest;
import com.sportconnect.media.api.dto.UploadUrlResponse;
import com.sportconnect.media.api.model.MediaPurpose;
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
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The two endpoints that bring a picture in (MEDIA-1): ask for an upload URL, then confirm the upload.
 *
 * <p>Every raw upload lands in the <b>private</b> bucket under {@code incoming/{id}}, whatever the picture is for: an unconfirmed
 * original (with its EXIF) must never be readable through the public domain. Confirm reads it from there and writes the variants to
 * the bucket the purpose names.
 *
 * <p>No database transaction is open while talking to the object store. The few database steps run in short transactions of their
 * own ({@link TransactionTemplate}), so a slow store never holds a connection.
 */
@Slf4j
@Service
public class MediaUploadService {

    private static final Set<String> ALLOWED_TYPES = Set.of("image/jpeg", "image/png", "image/webp");
    private static final Set<MediaStatus> UNUSED = Set.of(MediaStatus.PENDING, MediaStatus.READY);
    private static final String PUBLIC_CACHE = "public, max-age=31536000, immutable";
    /** A signed URL is the same text for an hour, so a private picture may be cached for as long. */
    private static final String PRIVATE_CACHE = "private, max-age=3600";

    private final MediaRepository repository;
    private final MediaStorage storage;
    private final MediaImageProcessor processor;
    private final MediaProperties properties;
    private final TransactionTemplate transactions;
    private final Semaphore confirms;
    private Clock clock = Clock.systemUTC();

    public MediaUploadService(MediaRepository repository, MediaStorage storage, MediaImageProcessor processor,
                              MediaProperties properties, PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.storage = storage;
        this.processor = processor;
        this.properties = properties;
        this.transactions = new TransactionTemplate(transactionManager);
        this.confirms = new Semaphore(properties.getConcurrentConfirms());
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    /**
     * Records a pending upload and returns the presigned PUT for it.
     *
     * <p>Flow: check the type and the size; in one transaction evict the owner's oldest unused uploads if they already hold the
     * limit (pending ones first, then confirmed-but-never-attached ones, oldest first) and insert the new {@code PENDING} row; sign the URL
     * (a local computation, no request). The limit is soft: two upload URLs asked at the same instant can both pass it.
     */
    public UploadUrlResponse createUploadUrl(UUID ownerId, UploadUrlRequest request) {
        String contentType = request.contentType().trim().toLowerCase();
        if (!ALLOWED_TYPES.contains(contentType)) {
            throw new BadRequestException(MediaErrorCodes.TYPE_NOT_ALLOWED, "Only JPEG, PNG and WebP pictures are accepted",
                    Map.of("allowed", "image/jpeg, image/png, image/webp"));
        }
        if (request.sizeBytes() > properties.getMaxBytes()) {
            throw new BadRequestException(MediaErrorCodes.TOO_LARGE, "The picture is too large",
                    Map.of("maxBytes", properties.getMaxBytes()));
        }
        Instant now = clock.instant();
        UUID id = transactions.execute(status -> {
            if (Boolean.TRUE.equals(request.releaseUnused())) {
                repository.releaseAllUnused(ownerId, request.purpose(), "RELEASED_BY_OWNER", now, UNUSED, MediaStatus.RELEASED);
            }
            evictOverflow(ownerId, request.purpose(), now);
            Media media = new Media();
            media.setOwnerUserId(ownerId);
            media.setPurpose(request.purpose());
            media.setBucket(request.purpose().isPublicBucket() ? MediaBucket.PUBLIC : MediaBucket.PRIVATE);
            media.setStatus(MediaStatus.PENDING);
            media.setContentType(contentType);
            media.setSizeBytes(request.sizeBytes());
            media.setCreatedAt(now);
            media.setStatusChangedAt(now);
            return repository.save(media).getId();
        });
        MediaStorage.PresignedPut put = storage(() -> storage.presignPut(properties.getPrivateBucket(), incomingKey(id), contentType,
                request.sizeBytes(), properties.getUploadUrlTtl()));
        return new UploadUrlResponse(id, put.url(), put.headers(), now.plus(properties.getUploadUrlTtl()));
    }

    /**
     * Verifies the upload and writes the variants; the same answer on a repeat.
     *
     * <p>Flow: load the row (not the caller's: {@code MEDIA_NOT_FOUND}); already {@code READY} or {@code ATTACHED}: answer again;
     * gone: {@code MEDIA_EXPIRED}; otherwise take one of the decode permits ({@code MEDIA_BUSY} when none is free), HEAD the
     * upload for its size, read it, decode and re-encode it ({@link MediaImageProcessor}), write both variants, then flip
     * {@code PENDING} to {@code READY} with one compare-and-set and delete the raw upload. When the compare-and-set loses (a second
     * confirm won, or the sweep expired the row meanwhile) the variants this call wrote are removed again unless the winner needs them.
     */
    public MediaResponse confirm(UUID ownerId, UUID mediaId) {
        Media media = loadOwned(ownerId, mediaId);
        switch (media.getStatus()) {
            case READY, ATTACHED -> {
                return respond(media);
            }
            case RELEASED, DELETED -> throw expired();
            default -> {
                // PENDING: go on
            }
        }
        if (!confirms.tryAcquire()) {
            throw new ServiceUnavailableException(MediaErrorCodes.BUSY, "Too many pictures are being processed, try again in a moment", null);
        }
        try {
            return process(media);
        } finally {
            confirms.release();
        }
    }

    private MediaResponse process(Media media) {
        UUID id = media.getId();
        String privateBucket = properties.getPrivateBucket();
        MediaStorage.ObjectInfo info = storage(() -> storage.head(privateBucket, incomingKey(id)));
        if (info == null) {
            throw new BadRequestException(MediaErrorCodes.NOT_UPLOADED, "No file arrived at the upload URL", null);
        }
        if (info.sizeBytes() > properties.getMaxBytes()) {
            throw new BadRequestException(MediaErrorCodes.TOO_LARGE, "The picture is too large",
                    Map.of("maxBytes", properties.getMaxBytes()));
        }
        byte[] bytes = storage(() -> storage.get(privateBucket, incomingKey(id)));
        MediaImageProcessor.Processed processed;
        try {
            processed = processor.process(bytes, media.getPurpose());
        } catch (MediaImageException e) {
            log.info("Media {} rejected: {} ({})", id, e.reason(), e.getMessage());
            throw new BadRequestException(MediaErrorCodes.INVALID_IMAGE, "The file is not a usable picture",
                    Map.of("reason", e.reason()));
        }
        String targetBucket = bucketName(media.getBucket());
        String cacheControl = cacheControlFor(media.getBucket());
        for (Map.Entry<MediaVariant, byte[]> variant : processed.variants().entrySet()) {
            storage(() -> {
                storage.put(targetBucket, variantKey(id, variant.getKey()), variant.getValue(), "image/webp", cacheControl);
                return null;
            });
        }
        Instant now = clock.instant();
        Integer won = transactions.execute(status -> repository.markReady(id, processed.width(), processed.height(), now,
                MediaStatus.PENDING, MediaStatus.READY));
        if (won == null || won == 0) {
            Media current = repository.findById(id).orElse(null);
            if (current != null && (current.getStatus() == MediaStatus.READY || current.getStatus() == MediaStatus.ATTACHED)) {
                return respond(current); // a second confirm of the same upload won: same answer
            }
            removeVariants(media, targetBucket);
            throw expired();
        }
        try {
            storage.delete(privateBucket, incomingKey(id));
        } catch (MediaStorageException e) {
            log.warn("Media {}: the raw upload could not be deleted, the sweep and the bucket's lifecycle rule will", id, e);
        }
        return new MediaResponse(id, MediaStatus.READY, processed.width(), processed.height());
    }

    /**
     * MEDIA-6: the caller drops one of their own uploads they no longer need (a picture removed from a composer). An unused upload
     * ({@code PENDING} or {@code READY}) becomes {@code RELEASED} (the sweep deletes its files); one already released, deleted or
     * attached is left as it is, so a repeat is harmless and a picture that a post uses is never touched. Not the caller's or
     * unknown: {@code MEDIA_NOT_FOUND}, the same answer for both.
     */
    public void discard(UUID ownerId, UUID mediaId) {
        Media media = loadOwned(ownerId, mediaId);
        Instant now = clock.instant();
        transactions.execute(status -> repository.evict(media.getId(), "RELEASED_BY_OWNER", now, UNUSED, MediaStatus.RELEASED));
    }

    /** MEDIA-5: the cap is per owner and purpose, so an avatar upload never evicts a post picture (and the reverse). */
    private void evictOverflow(UUID ownerId, MediaPurpose purpose, Instant now) {
        long unused = repository.countByOwnerUserIdAndPurposeAndStatusIn(ownerId, purpose, UNUSED);
        long excess = unused - properties.getMaxUnusedPerOwner() + 1;
        if (excess <= 0) {
            return;
        }
        long evicted = 0;
        for (MediaStatus status : List.of(MediaStatus.PENDING, MediaStatus.READY)) {
            if (evicted >= excess) {
                return;
            }
            // a little slack: a candidate may be claimed between the read and the update, and then it is skipped
            for (UUID victim : repository.findIdsByOwnerAndPurposeAndStatusOldestFirst(ownerId, purpose, status, PageRequest.of(0, (int) excess + 3))) {
                if (evicted >= excess) {
                    return;
                }
                if (repository.evict(victim, "EVICTED", now, UNUSED, MediaStatus.RELEASED) > 0) {
                    evicted++;
                }
            }
        }
    }

    private Media loadOwned(UUID ownerId, UUID mediaId) {
        return repository.findById(mediaId)
                .filter(media -> media.getOwnerUserId().equals(ownerId))
                .orElseThrow(() -> new NotFoundException(MediaErrorCodes.NOT_FOUND, "Picture not found", null));
    }

    private void removeVariants(Media media, String bucket) {
        for (MediaVariant variant : MediaVariant.values()) {
            try {
                storage.delete(bucket, variantKey(media.getId(), variant));
            } catch (MediaStorageException e) {
                log.warn("Media {}: could not remove {} after losing the confirm race; the sweep will", media.getId(), variant, e);
            }
        }
    }

    private MediaResponse respond(Media media) {
        return new MediaResponse(media.getId(), media.getStatus(),
                media.getWidth() == null ? 0 : media.getWidth(), media.getHeight() == null ? 0 : media.getHeight());
    }

    private static ConflictException expired() {
        return new ConflictException(MediaErrorCodes.EXPIRED, "This upload is no longer available, please choose the picture again", null);
    }

    private <T> T storage(Supplier<T> call) {
        try {
            return call.get();
        } catch (MediaStorageException e) {
            log.warn("Object store failed: {}", e.getMessage(), e);
            throw new ServiceUnavailableException(MediaErrorCodes.STORAGE_UNAVAILABLE, "The picture store is not answering, try again", e);
        }
    }

    private String bucketName(MediaBucket bucket) {
        return bucket == MediaBucket.PUBLIC ? properties.getPublicBucket() : properties.getPrivateBucket();
    }

    /** The cache header a variant gets in a bucket: the public ones never change, a private URL is the same text for an hour. */
    static String cacheControlFor(MediaBucket bucket) {
        return bucket == MediaBucket.PUBLIC ? PUBLIC_CACHE : PRIVATE_CACHE;
    }

    public static String incomingKey(UUID id) {
        return "incoming/" + id;
    }

    public static String variantKey(UUID id, MediaVariant variant) {
        return "m/" + id + "/" + variant.fileName() + ".webp";
    }
}
