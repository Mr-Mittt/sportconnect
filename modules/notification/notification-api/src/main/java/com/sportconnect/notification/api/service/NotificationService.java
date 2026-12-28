package com.sportconnect.notification.api.service;

import com.sportconnect.notification.api.dto.NotificationRecordResult;
import com.sportconnect.notification.api.dto.NotificationResponse;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

/**
 * Per-recipient aggregated notifications — see
 * {@code documentation/md/vision/NOTIFICATION_MODULE_VISION.md} for the full design and
 * {@code modules/notification/docs/MVP/NTF-1_MODULE_SCAFFOLDING.md} for this module's scope. NTF-2's
 * RabbitMQ consumer is {@link #recordEvent}'s caller; NTF-3 uses its return value to trigger a live
 * STOMP push after the write commits.
 */
public interface NotificationService {

    /** Newest-active-first (by last aggregation update, not creation), paginated. */
    Page<NotificationResponse> getNotifications(UUID recipientUserId, Pageable pageable);

    long getUnreadCount(UUID recipientUserId);

    /**
     * NTF-10: one of the recipient's own notifications in the same enriched shape as the list (actor names, entity title),
     * for the web push text. Empty when the id does not exist or belongs to someone else.
     */
    Optional<NotificationResponse> getNotification(UUID recipientUserId, Long notificationId);

    /**
     * Marks one notification read. Throws {@code NotFoundException} ({@code NOTIFICATION_NOT_FOUND})
     * if it doesn't exist, {@code ForbiddenException} ({@code NOTIFICATION_FORBIDDEN}) if it exists
     * but doesn't belong to {@code recipientUserId} (see {@code NotificationGate}). Idempotent — marking an already-read row read again is a no-op.
     */
    void markAsRead(UUID recipientUserId, Long notificationId);

    /**
     * NTF-8: hard-deletes every notification of {@code recipientUserId} that is already read, for good (no soft delete,
     * nothing is kept). Unread notifications and other users' notifications are never touched, so there is no
     * not-found or forbidden case; it does nothing and returns 0 when there is nothing read. The unread count does not
     * change, and a later matching event starts a fresh row, as after any mark-read.
     *
     * @return how many notifications were deleted
     */
    long deleteReadNotifications(UUID recipientUserId);

    /**
     * Records one notification-worthy event, upserting into the open (unread) aggregation group
     * for {@code (recipientUserId, type, entityType, entityId)} if one exists, or starting a new
     * one otherwise. {@code actorId} is deduped and prepended into the bounded 3-entry
     * {@code actorIds} list; {@code actorCount} is bumped unconditionally (it counts total matched
     * events, not distinct actors — see {@code Notification}'s Javadoc). A row already marked read
     * is never matched — it's a closed group, and this always starts a fresh row in that case.
     * {@code actorId} may be null (SESSION-18) for a system-triggered event with no human actor —
     * the actor list is left untouched in that case, but {@code actorCount} still increments.
     *
     * @return the upserted row's id and the recipient's unread count immediately after this write —
     *     used by NTF-3's live-delivery push so it doesn't need a second query for the same data.
     */
    default NotificationRecordResult recordEvent(UUID recipientUserId, String type, String entityType, String entityId, UUID actorId) {
        return recordEvent(recipientUserId, type, entityType, entityId, actorId, null);
    }

    /**
     * Same as the five-argument form, and the group's {@code message} is set to the given text on every write (NTF-8):
     * the latest event wins, so a later event with no message clears an earlier one rather than leaving a stale text
     * next to a newer event. The text is trimmed, a blank one becomes {@code null} and one over 500 characters is cut
     * to 500. Only types that carry a message ever pass one; the aggregation key includes the type, so every other
     * type's rows keep {@code null}.
     */
    NotificationRecordResult recordEvent(UUID recipientUserId, String type, String entityType, String entityId, UUID actorId, String message);

    /**
     * NTF-9: records one like on {@code (recipientUserId, type, entityType, entityId)}. Unlike {@link #recordEvent}, a like notification has
     * <b>one row per key for good</b>: a row that was already read is reopened (read becomes unread and the update time moves, so it sorts to
     * the top again) instead of a new row being started. The liker goes to the front of the bounded actor list and the count goes up by one.
     * Safe against two likes at once: the row is created if absent ({@code INSERT ... ON CONFLICT DO NOTHING} on a unique index over the like
     * types) and then locked ({@code SELECT ... FOR UPDATE}) before it is changed, so the second writer updates the row the first made.
     * Only the like types ({@code post.like.created}, {@code post.comment_like.created}, {@code session.like.created},
     * {@code session.comment_like.created}) are covered by that index; calling this with any other type is a programming error.
     *
     * @return the row's id and the recipient's unread count right after the write, for the live push
     */
    NotificationRecordResult recordLikeEvent(UUID recipientUserId, String type, String entityType, String entityId, UUID actorId);

    /**
     * NTF-9: takes one like off the count of the like notification for the key (a like was taken back). One atomic bulk {@code UPDATE}
     * (count - 1, never below 0) that does <b>not</b> touch the actor list, the read state or the update time, so the notification does not
     * jump to the top; a row left at 0 is deleted. Does nothing when there is no such row (it was cleared, or the like was never counted).
     */
    void retractLikeEvent(UUID recipientUserId, String type, String entityType, String entityId);
}
