package com.sportconnect.session.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload for the {@code session.reminder.matched} routing key (SESSION-111): a public session became {@code SCHEDULED} and
 * fits one of the recipient's session reminders (SESSION-110). Single-recipient event, one per player notified however many of
 * their reminders match: {@code actorId} is the session's host, {@code recipientUserId} the player with the reminder. No
 * participant row exists for the player; the notification opens the session and the player decides whether to join.
 *
 * <p>The routing key has three words on purpose: the notification queue is bound with {@code session.*.*}.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionReminderMatchedEvent {

    private Long sessionId;
    private UUID actorId;
    private UUID recipientUserId;
}
