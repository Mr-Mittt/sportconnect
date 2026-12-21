package com.sportconnect.user.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

/**
 * U36: the caller's friendship state with one other user, for the client's user info card.
 * {@link #requestId} is set only for {@link UserFriendshipStatus#PENDING_SENT} and
 * {@link UserFriendshipStatus#PENDING_RECEIVED} (the id accept, decline and cancel are keyed by);
 * it is {@code null} for {@code NONE} and {@code FRIENDS}.
 */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserRelationshipResponse {
    private UserFriendshipStatus status;
    private UUID requestId;
}
