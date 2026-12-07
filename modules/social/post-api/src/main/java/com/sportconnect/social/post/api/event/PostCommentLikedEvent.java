package com.sportconnect.social.post.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of {@code post.comment_like.created} (B7): {@code actorId} liked a comment written by {@code recipientUserId}. Not written for a like of
 * one's own comment or on a session or season thread.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostCommentLikedEvent {

    private Long postId;
    private Long commentId;
    private UUID actorId;
    private UUID recipientUserId;
}
