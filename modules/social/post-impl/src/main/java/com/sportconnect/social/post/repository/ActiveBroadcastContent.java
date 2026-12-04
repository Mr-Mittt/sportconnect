package com.sportconnect.social.post.repository;

/**
 * B26: the two columns of an active group broadcast that {@code PostService.getActiveBroadcastContents} needs (the group and the text),
 * selected by a constructor expression. A reader selects only what it uses: {@code Post} is wide (a geography point, a JSON column of
 * system parameters, visibility flags) and none of that leaves the text.
 */
public record ActiveBroadcastContent(Long groupId, String content) {
}
