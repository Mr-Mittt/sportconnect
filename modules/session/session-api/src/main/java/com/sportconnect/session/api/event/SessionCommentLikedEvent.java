package com.sportconnect.session.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload for {@code session.comment_like.created} (SESSION-96): someone liked a comment in a session's discussion thread.
 * {@code recipientUserId} is the comment's author; the notification points at the session. Not written for a like on one's own comment.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionCommentLikedEvent {

    private Long sessionId;
    private Long commentId;
    private UUID actorId;
    private UUID recipientUserId;
}
