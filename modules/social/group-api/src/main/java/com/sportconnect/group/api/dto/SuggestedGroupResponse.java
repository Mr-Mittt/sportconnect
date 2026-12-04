package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * B26: one card of "Groups you may want to join": a public group the caller is not in, with its newest active broadcast.
 * The group fields are those of {@link GroupSearchResponse} (there is no {@code isMember}: a member is never suggested).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SuggestedGroupResponse {
    private Long id;
    private Long sportId;
    private String groupName;
    private String description;
    private String avatarUrl;
    private Integer memberCount;
    private String createdByFullName;
    /** The group's newest active broadcast, or {@code null} when it has none (such groups are listed after the ones that have one). */
    private SuggestedGroupBroadcastResponse broadcast;
}
