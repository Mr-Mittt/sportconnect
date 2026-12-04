package com.sportconnect.group.repository;

import java.util.UUID;

/**
 * B26: the six columns of a group that a suggested-group card shows, selected by a constructor expression
 * ({@link GroupRepository#findSuggestedGroupRows}). A reader selects only what it uses: {@code Group} also holds a cover, the rules and
 * the schedule text, none of which a card shows.
 */
public record SuggestedGroupRow(Long id, Long sportId, String groupName, String description, String avatarUrl, UUID createdBy) {
}
