package com.sportconnect.session.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload for {@code session.like.removed} (SESSION-96): a like on a session was taken back. The consumer takes one off the
 * count of the creator's {@code session.like.created} notification; it never changes the actor list or moves the notification.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionLikeRemovedEvent {

    private Long sessionId;
    private UUID actorId;
    private UUID recipientUserId;
}
