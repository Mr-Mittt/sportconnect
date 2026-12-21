package com.sportconnect.user.api.service;

import com.sportconnect.user.api.dto.FriendRequestResponse;
import com.sportconnect.user.api.dto.UserInfoResponse;
import com.sportconnect.user.api.dto.UserRelationshipResponse;

import java.util.List;
import java.util.UUID;

public interface UserFriendService {

    void sendFriendRequest(UUID senderId, UUID receiverId);

    void acceptFriendRequest(UUID requestId, UUID receiverId);

    void declineFriendRequest(UUID requestId, UUID receiverId);

    void cancelFriendRequest(UUID requestId, UUID senderId);

    void removeFriend(UUID userId, UUID friendId);

    /**
     * The caller's accepted friends. PII-free (U17) — the same {@link UserInfoResponse} shape U11 already gives
     * every non-owner lookup; the endpoint previously returned a raw partial {@code UserResponse} that carried
     * {@code email} and precise {@code location} (lat/long), neither of which any client field reads today.
     * {@code activeSportIds} is always empty here (no per-friend cross-domain call — the friend rail doesn't
     * render sport pills; a caller that needs them per friend should call {@code toPublicUserInfo} per user).
     */
    List<UserInfoResponse> getFriends(UUID userId);

    List<UUID> getAcceptedFriendIds(UUID userId);

    boolean areFriends(UUID userId, UUID otherUserId);

    /**
     * U36: the caller's friendship state with {@code targetId}, plus the id of the pending request between
     * them when there is one (what accept, decline and cancel are keyed by).
     *
     * <p>Flow: the caller must be active (404 {@code USER_NOT_FOUND}, the rule of {@code sendFriendRequest}); a
     * lookup of oneself is {@code NONE}; an unknown target is 404; a deactivated target is {@code NONE}, never
     * {@code FRIENDS} or a pending state, because nothing new can reach that account. Otherwise: friends, else a
     * pending request the caller sent, else one the caller received, else {@code NONE}. Only {@code PENDING} rows
     * count: an accepted, declined or cancelled request is {@code NONE}. At most three point queries.
     */
    UserRelationshipResponse getRelationship(UUID callerId, UUID targetId);

    List<FriendRequestResponse> getPendingReceivedRequests(UUID userId);

    List<FriendRequestResponse> getPendingSentRequests(UUID userId);
}
