package com.sportconnect.media.api.service;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaVariant;
import java.util.Collection;
import java.util.Map;
import java.util.Set;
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

    /**
     * {@link #claim(UUID, UUID, MediaPurpose)} for a picture whose purpose may be any of {@code purposes} (B13): a post picture is
     * uploaded as {@code POST_PUBLIC} or {@code POST_PRIVATE} for the audience the composer had then, {@link #changeBucket} moves the
     * objects when the post's audience differs, and the row's purpose stays as uploaded, so the post cannot know which of the two to
     * name. Same atomic update, same owner check, same exceptions; only the purpose test is {@code IN}.
     *
     * @param purposes at least one purpose
     * @throws IllegalArgumentException when {@code purposes} is empty
     */
    void claim(UUID mediaId, UUID ownerId, Set<MediaPurpose> purposes);

    /** {@code ATTACHED} to {@code RELEASED}; the sweep deletes the files later. A no-op for a picture that is not attached. */
    void release(UUID mediaId);

    /**
     * One URL per picture, for a whole page in one call. A public picture gets its CDN URL; a private one a signed URL that stays
     * the same text for an hour (so it caches). An id that is unknown, released or deleted is simply missing from the result.
     */
    Map<UUID, String> getUrls(Collection<UUID> mediaIds, MediaVariant variant);

    /**
     * Moves a picture to the other bucket (MEDIA-5): a post whose audience changed (a sport added or removed) or whose picture was
     * uploaded for the other audience. The row's {@code purpose} does not change, only where the objects are.
     *
     * <p>Flow: read the row; already in the target bucket is a no-op; read both variants from the old bucket and write them to the
     * target with that bucket's cache header; then one compare-and-set switches {@code bucket} and records the old one for the sweep,
     * which deletes the old objects after a grace period ({@code app.media.sweep.cleanup-grace}). A reader holding the old URL keeps
     * working until then. A public-to-private move does <b>not</b> purge Cloudflare's cache: anyone who already held the CDN URL may
     * still load the picture until the cache evicts it.
     *
     * <p><b>Transaction rule.</b> It suspends the caller's transaction ({@code NOT_SUPPORTED}) and works on committed rows: no
     * database transaction is open during an object-store call. So call it before or after the caller's own transaction, never
     * expect it to see an uncommitted {@link #claim}. The row must be {@code READY} or {@code ATTACHED}. <b>Never call it after a
     * {@code claim} of the same picture in the same transaction:</b> that update holds the row locked until the caller commits and the
     * move's own transaction would wait for it, which is a deadlock with itself. Move first (while the picture is {@code READY}), or
     * after the commit.
     *
     * @throws com.sportconnect.common.exception.NotFoundException           {@code MEDIA_NOT_FOUND}: no such id, or it is not the caller's
     * @throws com.sportconnect.common.exception.ConflictException           {@code MEDIA_EXPIRED}: released, deleted or never confirmed
     * @throws com.sportconnect.common.exception.ServiceUnavailableException {@code MEDIA_STORAGE_UNAVAILABLE}: a copy failed; nothing changed
     */
    void changeBucket(UUID mediaId, UUID ownerId, boolean toPublic);

    /** {@link #getUrls(Collection, MediaVariant)} for the {@link MediaVariant#FULL} size. */
    default Map<UUID, String> getUrls(Collection<UUID> mediaIds) {
        return getUrls(mediaIds, MediaVariant.FULL);
    }
}
