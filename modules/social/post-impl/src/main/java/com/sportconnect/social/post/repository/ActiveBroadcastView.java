package com.sportconnect.social.post.repository;

import java.time.Instant;
import java.util.UUID;

/**
 * B26: the six columns of an active group broadcast that {@code PostService.getActiveBroadcastSummaries} needs, selected by a
 * constructor expression. A reader selects only what it uses: {@code Post} is wide (a geography point, a JSON column of system
 * parameters, visibility flags) and none of that leaves the reduced summary.
 */
public record ActiveBroadcastView(Long postId, Long groupId, UUID authorId, String content, Instant createdAt, Instant broadcastEndTime) {
}
