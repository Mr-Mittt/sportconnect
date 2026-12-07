package com.sportconnect.social.post.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of {@code post.like.created} (B7): {@code actorId} liked the post of {@code recipientUserId}. Single recipient, known at write time.
 * Not written for a like on a session or season thread post, for a like of one's own post, or for a {@code GROUP_SYSTEM} post.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostLikedEvent {

    private Long postId;
    private UUID actorId;
    private UUID recipientUserId;
}
