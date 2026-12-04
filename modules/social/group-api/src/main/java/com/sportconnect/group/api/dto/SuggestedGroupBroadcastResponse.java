package com.sportconnect.group.api.dto;

import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * B26: the reduced view of a suggested group's active broadcast (see {@code GroupBroadcastSummary} in post-api, which this mirrors).
 * It is a separate DTO so that group-api does not depend on post-api: group-impl maps one to the other. Visible to a reader who is
 * not a member yet, because the group is public.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SuggestedGroupBroadcastResponse {
    private Long postId;
    /** The broadcast text as stored (it may carry the app's tag markup, which the client renders). */
    private String content;
    private Instant createdAt;
    private Instant broadcastEndTime;
    private UUID authorId;
    private String authorFullName;
    private String authorAvatarUrl;
}
