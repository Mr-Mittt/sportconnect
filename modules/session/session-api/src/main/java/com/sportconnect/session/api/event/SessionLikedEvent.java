package com.sportconnect.session.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload for {@code session.like.created} (SESSION-96): someone liked a standalone or group session ({@code POST
 * /api/sessions/{id}/like}). Single recipient: {@code recipientUserId} is the session's creator. Never written for the creator's
 * own like. Three-word key on purpose (the notification queue is bound with {@code session.*.*}).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionLikedEvent {

    private Long sessionId;
    private UUID actorId;
    private UUID recipientUserId;
}
