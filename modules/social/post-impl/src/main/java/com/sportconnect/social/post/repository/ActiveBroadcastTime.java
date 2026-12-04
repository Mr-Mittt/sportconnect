package com.sportconnect.social.post.repository;

import java.time.Instant;

/**
 * B26: the two columns {@code PostService.getActiveBroadcastCreatedAt} needs (the group and when its broadcast was created), selected by a
 * constructor expression: the light first step of the suggested-groups order, with no text and no author.
 */
public record ActiveBroadcastTime(Long groupId, Instant createdAt) {
}
