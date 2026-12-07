package com.sportconnect.session.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload for {@code session.comment_like.removed} (SESSION-96): a comment like was taken back; counts down the comment
 * author's {@code session.comment_like.created} notification for the session.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionCommentLikeRemovedEvent {

    private Long sessionId;
    private Long commentId;
    private UUID actorId;
    private UUID recipientUserId;
}
