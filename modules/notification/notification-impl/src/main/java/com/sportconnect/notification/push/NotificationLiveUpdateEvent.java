package com.sportconnect.notification.push;

import java.util.UUID;

/**
 * Published once per resolved recipient after {@code NotificationService.recordEvent} returns —
 * consumed by {@link NotificationLiveUpdateListener} after the enclosing transaction commits. See
 * that listener's Javadoc for why this can't just be a direct call from inside {@code recordEvent}
 * or its caller.
 *
 * <p>{@code becameUnread} (NTF-10): the write created the notification or reopened a read like row, so it is news to the
 * recipient; only then does a web push follow. The STOMP ping is sent either way (it carries the new unread count).
 */
public record NotificationLiveUpdateEvent(UUID recipientUserId, Long notificationId, long unreadCount, boolean becameUnread) {
}
