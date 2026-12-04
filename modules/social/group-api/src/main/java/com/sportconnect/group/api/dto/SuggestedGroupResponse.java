package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * B26: one card of "Groups you may want to join" (and of the Join Group dialog's search): a public group the caller is not in, with
 * the text of its newest active broadcast. Only what a card shows: the group, its place as reference ids (the client resolves the
 * names, like every other group screen), its member count and the broadcast text. There is no {@code isMember} (a member is never
 * listed), no description, no creator and no broadcast author or time.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SuggestedGroupResponse {
    private Long id;
    private Long sportId;
    private String groupName;
    private String avatarUrl;
    private Integer memberCount;
    private Long countryId;
    private Long regionId;
    /** The text of the group's newest active broadcast, or {@code null} when it has none (such groups are listed after the ones that have one). */
    private String broadcastContent;
}
