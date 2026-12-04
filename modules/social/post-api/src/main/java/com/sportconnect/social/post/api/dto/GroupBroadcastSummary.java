package com.sportconnect.social.post.api.dto;

import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * B26: a deliberately <b>reduced</b> view of a group's active broadcast, for a reader who may not be a member of the group
 * (the Groups page's "Groups you may want to join"). It carries the text, the two times and the author's display fields and
 * nothing else: no comments, no likes, no hashtags, no visibility flags. A member reads the full {@link PostResponse} through the
 * gated post endpoints; this summary is the only form of a broadcast that leaves the membership gate, and only for a group that is
 * public and active (see {@code PostService.getActiveBroadcastSummaries}).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupBroadcastSummary {
    private Long postId;
    private Long groupId;
    /** The broadcast text as stored (it may carry the app's tag markup, which the client renders). */
    private String content;
    private Instant createdAt;
    /** When the broadcast stops being active; always in the future for a summary this API returns. */
    private Instant broadcastEndTime;
    private UUID authorId;
    private String authorFullName;
    private String authorAvatarUrl;
}
