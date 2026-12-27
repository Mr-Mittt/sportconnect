package com.sportconnect.notification.api.dto;

/**
 * What {@code NotificationService#recordEvent} produces after an aggregation upsert: the id of the
 * (possibly just-created) row, and the recipient's unread count immediately after the write. Exists
 * so a caller that needs to trigger a live-delivery push (e.g. NTF-3's STOMP relay) has what it
 * needs without an extra query — {@code recordEvent} already knows both values at the point it
 * saves.
 *
 * <p>{@code becameUnread} (NTF-10): the write created the row, or reopened a read like row; {@code false} when the event
 * only counted into a notification that was already unread. A web push goes out only when it is true, so the second like
 * of an unread notification does not push again.
 */
public record NotificationRecordResult(Long notificationId, long unreadCount, boolean becameUnread) {

    /** A result for a notification that became unread with this write (the common case). */
    public NotificationRecordResult(Long notificationId, long unreadCount) {
        this(notificationId, unreadCount, true);
    }
}
