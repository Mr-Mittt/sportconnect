package com.sportconnect.social.post.api.event;

import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of {@code post.comment.replied} (B7): a reply was written to a comment. Recipients are known at write time: the parent comment's author and
 * the post owner, minus {@code actorId}, without repeats. Not written when that list is empty.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostCommentRepliedEvent {

    private Long postId;
    private Long commentId;
    private Long parentCommentId;
    private UUID actorId;
    private List<UUID> recipientUserIds;
}
