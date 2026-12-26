package com.sportconnect.media.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.media.MediaErrorCodes;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.repository.MediaUrlView;
import com.sportconnect.media.storage.PrivateUrlSigner;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@link MediaService}: what other domains call. It holds no object-store client: it reads and updates the {@code media} table, and
 * {@link #changeBucket} hands the one operation that touches the store to {@link MediaBucketMover}.
 */
@Service
public class MediaServiceImpl implements MediaService {

    private static final Set<MediaStatus> SHOWN = Set.of(MediaStatus.READY, MediaStatus.ATTACHED);

    private final MediaRepository repository;
    private final MediaProperties properties;
    private final PrivateUrlSigner signer;
    private final MediaBucketMover mover;
    private Clock clock = Clock.systemUTC();

    public MediaServiceImpl(MediaRepository repository, MediaProperties properties, PrivateUrlSigner signer,
                            MediaBucketMover mover) {
        this.repository = repository;
        this.properties = properties;
        this.signer = signer;
        this.mover = mover;
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    /**
     * Flow: one atomic update ({@code READY} to {@code ATTACHED} for this owner and purpose). When it changes nothing the row is
     * read back only to name the reason: someone else's or unknown is {@code MEDIA_NOT_FOUND}; the caller's own picture decides
     * between {@code MEDIA_NOT_READY} (not confirmed), {@code MEDIA_ALREADY_USED} (attached) and {@code MEDIA_EXPIRED} (gone).
     */
    @Override
    @Transactional
    public void claim(UUID mediaId, UUID ownerId, MediaPurpose purpose) {
        if (repository.claim(mediaId, ownerId, purpose, clock.instant(), MediaStatus.READY, MediaStatus.ATTACHED) > 0) {
            return;
        }
        throwWhyNotClaimed(mediaId, ownerId, Set.of(purpose));
    }

    /** B13: {@link #claim(UUID, UUID, MediaPurpose)} with a set of acceptable purposes; same flow and same exceptions. */
    @Override
    @Transactional
    public void claim(UUID mediaId, UUID ownerId, Set<MediaPurpose> purposes) {
        if (purposes.isEmpty()) {
            throw new IllegalArgumentException("at least one purpose is needed");
        }
        if (repository.claimOneOf(mediaId, ownerId, purposes, clock.instant(), MediaStatus.READY, MediaStatus.ATTACHED) > 0) {
            return;
        }
        throwWhyNotClaimed(mediaId, ownerId, purposes);
    }

    private void throwWhyNotClaimed(UUID mediaId, UUID ownerId, Set<MediaPurpose> purposes) {
        Media media = repository.findById(mediaId)
                .filter(found -> found.getOwnerUserId().equals(ownerId) && purposes.contains(found.getPurpose()))
                .orElseThrow(() -> new NotFoundException(MediaErrorCodes.NOT_FOUND, "Picture not found", null));
        switch (media.getStatus()) {
            case PENDING -> throw new BadRequestException(MediaErrorCodes.NOT_READY, "The picture has not been confirmed yet", null);
            case ATTACHED -> throw new ConflictException(MediaErrorCodes.ALREADY_USED, "The picture is already in use", null);
            default -> throw new ConflictException(MediaErrorCodes.EXPIRED,
                    "This upload is no longer available, please choose the picture again", null);
        }
    }

    @Override
    @Transactional
    public void release(UUID mediaId) {
        repository.release(mediaId, clock.instant(), MediaStatus.ATTACHED, MediaStatus.RELEASED);
    }

    /**
     * MEDIA-5: suspends the caller's transaction (no database transaction may be open during an object-store call) and delegates to
     * {@link MediaBucketMover}, which works on committed rows. See {@link MediaService#changeBucket}.
     */
    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void changeBucket(UUID mediaId, UUID ownerId, boolean toPublic) {
        mover.move(mediaId, ownerId, toPublic);
    }

    /** One query for the whole page; signing a private URL is local, so the cost is the same for ten pictures or a hundred. */
    @Override
    @Transactional(readOnly = true)
    public Map<UUID, String> getUrls(Collection<UUID> mediaIds, MediaVariant variant) {
        if (mediaIds == null || mediaIds.isEmpty()) {
            return Map.of();
        }
        List<MediaUrlView> rows = repository.findUrlViews(mediaIds, SHOWN);
        Map<UUID, String> urls = new HashMap<>();
        Instant now = clock.instant();
        for (MediaUrlView row : rows) {
            String key = MediaUploadService.variantKey(row.id(), variant);
            urls.put(row.id(), row.bucket() == MediaBucket.PUBLIC
                    ? properties.getPublicBaseUrl().replaceAll("/+$", "") + "/" + key
                    : signer.signedGetUrl(properties.getPrivateBucket(), key, now));
        }
        return urls;
    }
}
