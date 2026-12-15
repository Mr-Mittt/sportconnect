package com.sportconnect.media.api.service;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaVariant;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * What other domains use of the media module (MEDIA-1). They keep only the {@code mediaId}; they never see a bucket, a key or an
 * R2 client. Uploading and confirming go through the module's own REST endpoints, not through this interface.
 *
 * <p>{@link #claim} and {@link #release} join the caller's transaction (they never start their own), so a failed profile or group
 * save also undoes the claim, and a replaced picture is released in the same transaction that stores the new id.
 */
public interface MediaService {

    /**
     * Attaches a confirmed picture: {@code READY} to {@code ATTACHED}, one atomic update that also checks the owner and the purpose.
     *
     * @throws com.sportconnect.common.exception.NotFoundException  {@code MEDIA_NOT_FOUND}: no such id, or it is not the caller's
     *                                                              or not for this purpose (the two are never told apart)
     * @throws com.sportconnect.common.exception.ConflictException  {@code MEDIA_EXPIRED}: the caller's own upload is gone
     *                                                              (expired, evicted or released);
     *                                                              {@code MEDIA_ALREADY_USED}: attached elsewhere
     * @throws com.sportconnect.common.exception.BadRequestException {@code MEDIA_NOT_READY}: not confirmed yet
     */
    void claim(UUID mediaId, UUID ownerId, MediaPurpose purpose);

    /** {@code ATTACHED} to {@code RELEASED}; the sweep deletes the files later. A no-op for a picture that is not attached. */
    void release(UUID mediaId);

    /**
     * One URL per picture, for a whole page in one call. A public picture gets its CDN URL; a private one a signed URL that stays
     * the same text for an hour (so it caches). An id that is unknown, released or deleted is simply missing from the result.
     */
    Map<UUID, String> getUrls(Collection<UUID> mediaIds, MediaVariant variant);

    /** {@link #getUrls(Collection, MediaVariant)} for the {@link MediaVariant#FULL} size. */
    default Map<UUID, String> getUrls(Collection<UUID> mediaIds) {
        return getUrls(mediaIds, MediaVariant.FULL);
    }
}
