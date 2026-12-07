package com.sportconnect.social.post.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of {@code post.comment.created} (B7): a root comment was written on a post. Fan-out event, no recipient list is baked in: the consumer
 * resolves {@code postOwnerId} plus {@code PostService.getDistinctCommenterIds(postId)} minus {@code actorId} at consume time (NTF-9), so the
 * earlier commenters are the ones alive then. Replies write {@link PostCommentRepliedEvent} instead.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostCommentCreatedEvent {

    private Long postId;
    private Long commentId;
    private UUID actorId;
    private UUID postOwnerId;
}
