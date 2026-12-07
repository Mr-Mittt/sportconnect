package com.sportconnect.social.post.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of {@code post.like.removed} (B7): {@code actorId} took back a like on the post of {@code recipientUserId}. Written under the same
 * conditions as {@link PostLikedEvent}; the consumer takes one off the like notification's count.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostLikeRemovedEvent {

    private Long postId;
    private UUID actorId;
    private UUID recipientUserId;
}
