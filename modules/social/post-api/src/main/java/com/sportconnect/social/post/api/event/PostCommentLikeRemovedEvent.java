package com.sportconnect.social.post.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of {@code post.comment_like.removed} (B7): {@code actorId} took back a like on a comment written by {@code recipientUserId}. Written
 * under the same conditions as {@link PostCommentLikedEvent}.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostCommentLikeRemovedEvent {

    private Long postId;
    private Long commentId;
    private UUID actorId;
    private UUID recipientUserId;
}
