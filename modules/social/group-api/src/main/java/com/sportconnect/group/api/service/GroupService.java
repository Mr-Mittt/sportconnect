package com.sportconnect.group.api.service;

import com.sportconnect.group.api.dto.CreateGroupRequest;
import com.sportconnect.group.api.dto.CreateInvitationRequest;
import com.sportconnect.group.api.dto.CreateJoinRequestRequest;
import com.sportconnect.group.api.dto.GroupGeneralDataResponse;
import com.sportconnect.group.api.dto.GroupInfoResponse;
import com.sportconnect.group.api.dto.GroupInvitationResponse;
import com.sportconnect.group.api.dto.GroupMemberResponse;
import com.sportconnect.group.api.dto.GroupMemberSearchResultResponse;
import com.sportconnect.group.api.dto.GroupPicture;
import com.sportconnect.group.api.dto.GroupResponse;
import com.sportconnect.group.api.dto.GroupSearchResponse;
import com.sportconnect.group.api.dto.SuggestedGroupResponse;
import com.sportconnect.group.api.dto.GroupSettingsResponse;
import com.sportconnect.group.api.dto.JoinRequestResponse;
import com.sportconnect.group.api.dto.PinnedPostResponse;
import com.sportconnect.group.api.dto.UpdateGroupGeneralDataRequest;
import com.sportconnect.group.api.dto.UpdateGroupRequest;
import com.sportconnect.group.api.dto.UpdateGroupSettingsRequest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface GroupService {

    // Group CRUD Operations
    GroupResponse createGroup(UUID userId, CreateGroupRequest request);
    
    /**
     * Returns full group details, including the top-3 pinned posts. Public groups are visible to
     * any caller. Private groups are visible only to members (owner/admin/member) — a non-member
     * or {@code null} {@code currentUserId} gets a {@code BadRequestException} rather than the
     * group's details, so callers can't read a private group's content just by knowing its id.
     */
    GroupResponse getGroup(Long groupId, UUID currentUserId);
    
    /**
     * Returns the groups {@code userId} is a member of. Ordering is whatever {@code pageable}
     * requests (no default sort applied). Only active (non-deleted) groups are included — a
     * membership row left over from a since-deleted group is silently excluded rather than
     * surfaced as an error.
     */
    Page<GroupResponse> getUserGroups(UUID userId, Pageable pageable);
    
    /**
     * Searches public groups. {@code sportId} is the legacy single-sport filter (kept for
     * back-compat); {@code sportIds} is a newer multi-sport filter (A10) — when non-empty it
     * takes priority over {@code sportId} rather than the two being combined/ORed together.
     */
    Page<GroupSearchResponse> getPublicGroups(UUID currentUserId, Long sportId, List<Long> sportIds, String keyword, Pageable pageable);

    /**
     * B26: "Groups you may want to join" and the Join Group dialog's search: a page of public groups the caller is not in, each with the
     * text of its newest active broadcast.
     *
     * <p>Candidates: public and active, the caller is not a member, has no pending join request to it and no {@code pending_user}
     * invitation to it (the Join requests and Invitations sections already show those), and the group is not full (a full group
     * refuses {@code createJoinRequest}, so a card for it would carry a button that is certain to fail). Optional filters, all
     * applied in the SQL: {@code keyword} (the group name contains it, case-insensitive, the rule of {@link #getPublicGroups}),
     * {@code sportIds} (the same {@code IS NULL OR IN} shape as {@link #getPublicGroups}: no check that the caller holds a profile for
     * them), and the place. <b>The narrower place wins and there is no fallback</b> (owner, 2026-12-04): with a {@code regionId} only
     * the groups of that region are listed ({@code countryId} is then ignored, a region is in one country); else with a
     * {@code countryId} only that country's; else every place. A level with no eligible group stays empty. The server never defaults
     * the place from the caller: the client sends the user's own region (else country) and the user may clear it.
     *
     * <p>Order: groups with an active broadcast first, newest broadcast first, then the groups without one, newest group first; the
     * group id breaks every tie.
     *
     * <p>Paging is by page number, like {@link #getPublicGroups}: a broadcast that ends or a join that happens between two page
     * requests can show one group on two pages or hide one until a refresh (the client drops a group id it already has). The
     * candidate list (ids, creation time, member count) is built in memory with <b>no cap</b>, so the newest broadcast is on top
     * whatever the age of its group; the page's totals count that list.
     *
     * <p>Flow: one candidate query, one light {@code PostService.getActiveBroadcastCreatedAt} call for every candidate, the in-memory
     * order, then, for the page only, one {@code PostService.getActiveBroadcastContents} call and one read of the page's group rows.
     * The caller must be active; a deactivated caller is refused before this method by the request filter (A25).
     *
     * @param callerId  the signed-in user
     * @param keyword   a part of the group name; null or blank for no name filter
     * @param sportIds  only these sports' groups; null or empty for every sport
     * @param countryId only this country's groups; ignored when {@code regionId} is given; null for no country filter
     * @param regionId  only this region's groups; null for no region filter
     */
    Page<SuggestedGroupResponse> getSuggestedGroups(UUID callerId, String keyword, List<Long> sportIds, Long countryId, Long regionId,
                                                    Pageable pageable);

    /**
     * B26: of the given ids, those of groups that are <b>public and active</b>, in one ids-only query. The guard
     * {@code PostService.getActiveBroadcastSummaries} uses so that the broadcast of a private or inactive group can never leave
     * the membership gate, whichever caller passes its id. Empty for a null or empty input; never null.
     */
    List<Long> getPublicActiveGroupIds(List<Long> groupIds);

    /**
     * B21: id to name of the given groups, one query, for a display (the title of a notification). Inactive groups are included on
     * purpose: a notification about a deleted group still names it. Unknown ids are absent from the map; empty for a null or empty
     * input; never null.
     */
    Map<Long, String> getGroupNamesByIds(Collection<Long> groupIds);
    
    GroupResponse updateGroup(Long groupId, UUID userId, UpdateGroupRequest request);
    
    void deleteGroup(Long groupId, UUID userId);

    // Member Management

    /**
     * Owner/admin adds {@code targetUserId} to the group. Does NOT add them immediately (B9) —
     * creates a {@code GroupInvitation} at {@code pending_user} (self-approved by the caller) that
     * {@code targetUserId} must accept via {@link #acceptInvitation}, same as a peer-sent
     * invitation once approved. Still requires the caller and target to be friends, same gate as
     * {@link #createInvitation}. Always results in a {@code group_member} role on acceptance —
     * promote via {@link #updateMemberRole} afterward if a higher role is needed.
     */
    void addMember(Long groupId, UUID adminUserId, UUID targetUserId);
    
    void removeMember(Long groupId, UUID adminUserId, UUID targetUserId);
    
    void updateMemberRole(Long groupId, UUID adminUserId, UUID targetUserId, String newRoleName);
    
    Page<GroupMemberResponse> getGroupMembers(Long groupId, UUID currentUserId, Pageable pageable);

    /**
     * B23 - searches the members of a group by name, for tagging in a group post and its comments.
     *
     * <p>Flow: the group must be active (404 {@code GROUP_NOT_FOUND}, checked first because {@link #isGroupMember} is
     * also false for an inactive group) and the caller one of its members, whatever their role (403
     * {@code GROUP_MEMBER_REQUIRED}); then {@link #getMemberUserIds} is the scope of the app's one name search
     * ({@code UserService.searchUserSummaries}: first and last name, word-start, accent- and case-insensitive, every
     * typed word must match; a deactivated user is never returned). The caller may be in the result. One database
     * search, never the members loaded one by one.
     *
     * @param query the typed words; null or blank lists the first members by name; cut to 100 characters
     * @param size  default 5, at least 1, at most 20
     * @return id, full name and avatar only, best match first
     */
    List<GroupMemberSearchResultResponse> searchGroupMembers(Long groupId, UUID callerId, String query, Integer size);
    
    void transferOwnership(Long groupId, UUID currentOwnerId, UUID newOwnerId);
    
    void leaveMember(Long groupId, UUID userId);

    // Join Request Management

    /**
     * Self-service request to join a group by name. B11: if the caller already has a
     * {@code pending_user} invitation for this group, this doesn't create an ordinary
     * pending row — it accepts that invitation directly (membership + welcome message) and returns
     * a {@code JoinRequestResponse} already at {@code status="accepted"}, with {@code reviewedBy}
     * attributed to whoever approved the invitation. Otherwise behaves as before: rejects if
     * already a member, if a pending request already exists, or if the group is at capacity.
     */
    JoinRequestResponse createJoinRequest(UUID userId, CreateJoinRequestRequest request);
    
    void acceptJoinRequest(Long requestId, UUID adminUserId);
    
    /**
     * Declines a pending join request (owner or admin only) and tells the requester.
     *
     * <p>B36: {@code reason} is optional free text the requester sees in their notification. It is trimmed, and a blank
     * value counts as none. It is not stored on the request: the notification is its only home. Throws
     * {@code GROUP_JOIN_REQUEST_NOT_FOUND}, {@code GROUP_ADMIN_REQUIRED} or {@code GROUP_JOIN_REQUEST_NOT_PENDING} before
     * anything is written or published.
     */
    void declineJoinRequest(Long requestId, UUID adminUserId, String reason);
    
    Page<JoinRequestResponse> getGroupJoinRequests(Long groupId, UUID adminUserId, Pageable pageable);
    
    Page<JoinRequestResponse> getUserJoinRequests(UUID userId, Pageable pageable);

    void cancelJoinRequest(Long requestId, UUID callerId);

    // Group Info
    /**
     * Legacy path (backs {@code GET /{groupId}/info}), kept unchanged — reserved for a different
     * future purpose, not general data going forward (use {@link #getGroupGeneralData} for that).
     * Privacy-gated, same shape as {@link #getGroup}: a private group's info is visible in full
     * only to its members (owner/admin/member); a non-member (including a {@code null}
     * {@code currentUserId}) gets a stub response — {@code groupId}/{@code groupName}/
     * {@code isPrivate} only, every other field {@code null} — rather than a thrown exception, so
     * a caller can still show "this group is private" without a special-case error path. A public
     * group, or any member of a private one, gets every field populated.
     */
    GroupInfoResponse getGroupInfo(Long groupId, UUID currentUserId);

    /**
     * Canonical read path for "general data" (B19/GRP-9), matching {@link #updateGroupGeneralData}
     * — a separate DTO from {@link #getGroupInfo}/{@link GroupInfoResponse} even though the fields
     * currently line up 1:1, since the two paths are expected to diverge (see {@link #getGroupInfo}).
     * Same privacy gate as {@link #getGroupInfo}: full data for a public group or any member of a
     * private one; a {@code groupId}/{@code groupName}/{@code isPrivate}-only stub otherwise.
     */
    GroupGeneralDataResponse getGroupGeneralData(Long groupId, UUID currentUserId);

    /**
     * Owner or admin only (same permission model as {@link #updateGroup}), partial update.
     * Scoped write path for the "general data" fields {@link #getGroupGeneralData} reads back
     * (groupName/description/avatarUrl/coverUrl/rules/schedule) — a subset of what
     * {@link #updateGroup}/{@link UpdateGroupRequest} also accepts (isPrivate excluded; that stays
     * on the generic update-group endpoint as its own immediate-apply toggle). Kept as a separate
     * method/DTO rather than folded into {@link #updateGroup} so a caller editing only this data
     * doesn't need the wider {@link UpdateGroupRequest} shape.
     */
    GroupGeneralDataResponse updateGroupGeneralData(Long groupId, UUID userId, UpdateGroupGeneralDataRequest request);

    /**
     * B35: sets a group's avatar or cover from a picture the caller uploaded and confirmed through the media module.
     *
     * <p>Flow: locks the active group row, checks the caller is its owner or an admin ({@link #canManageMembers}) and still active, claims the
     * media id for this group purpose (it must be the caller's own, confirmed and unused), releases the previous uploaded picture of that
     * field in the same transaction, stores the id and clears the legacy URL string. The reply is the group's general data with the new
     * signed URL. A failure anywhere undoes the claim and the release with the transaction.
     *
     * @throws com.sportconnect.common.exception.NotFoundException  {@code GROUP_NOT_FOUND}; {@code MEDIA_NOT_FOUND} for an id that is not the caller's or not a picture for this purpose
     * @throws com.sportconnect.common.exception.ForbiddenException {@code GROUP_ADMIN_REQUIRED}
     * @throws com.sportconnect.common.exception.ConflictException  {@code MEDIA_EXPIRED}, {@code MEDIA_ALREADY_USED}
     * @throws com.sportconnect.common.exception.BadRequestException {@code MEDIA_NOT_READY}
     */
    GroupGeneralDataResponse setGroupPicture(Long groupId, UUID userId, GroupPicture picture, UUID mediaId);

    /**
     * B35: removes a group's avatar or cover: releases the uploaded picture (if any) and clears the media id and the legacy URL string.
     * Same permission, locking and error rules as {@link #setGroupPicture}; removing a picture that is not there changes nothing.
     */
    GroupGeneralDataResponse removeGroupPicture(Long groupId, UUID userId, GroupPicture picture);

    // Group Settings
    GroupSettingsResponse getGroupSettings(Long groupId, UUID userId);

    GroupSettingsResponse updateGroupSettings(Long groupId, UUID userId, UpdateGroupSettingsRequest request);

    // Permission Checks
    /**
     * Existence/lifecycle only, no caller-identity component — true iff the group exists and is
     * not soft-deleted. Not exposed via a controller endpoint; its only intended callers are
     * same-JVM cross-domain {@code -api} consumers (e.g. a future {@code PostGate}/
     * {@code SessionGate}'s own {@code isAvailable()}) asking "is this resource's parent group
     * still active," independent of who's asking. {@link #isGroupOwner}/{@link #isGroupAdmin}/
     * {@link #isGroupMember} already call this internally, so callers checking role membership
     * don't need to call it separately first.
     */
    boolean isGroupActive(Long groupId);

    /** False for a non-existent groupId or a userId not owning it; also false if the group itself is soft-deleted (B18) — see {@link #isGroupActive}. */
    boolean isGroupOwner(Long groupId, UUID userId);

    /** False for a non-existent groupId or a userId not admining it; also false if the group itself is soft-deleted (B18) — see {@link #isGroupActive}. */
    boolean isGroupAdmin(Long groupId, UUID userId);

    /** False for a non-existent groupId or a userId not a member; also false if the group itself is soft-deleted (B18) — see {@link #isGroupActive}. */
    boolean isGroupMember(Long groupId, UUID userId);

    /**
     * SESSION-GL-64 — the user ids of every member of the group, for a caller that needs the group as a scope for
     * another domain's search (the people who can see a group session's thread). Ids only, in no particular order.
     * Empty for a non-existent group, and for a soft-deleted one (B18, see {@link #isGroupActive}). A group's size is
     * capped by its type (at most 500 members), so the list is bounded; it carries no names, roles or any access check
     * of its own: the caller must already have authorized the request.
     */
    List<UUID> getMemberUserIds(Long groupId);

    /**
     * SESSION-GROUP-4 — the group's current owner: who a server-written group post is authored as (the B9 welcome post's
     * rule: the current owner, not {@code createdBy}, and no system-user account) and who a generated session is created by.
     * Throws {@code NotFoundException} for a group with no owner row. No access check of its own: the caller must already have
     * authorized the request.
     */
    UUID getGroupOwnerId(Long groupId);

    /**
     * B28 — the group's sport, which post-impl stamps on every {@code GROUP_POST}, {@code GROUP_BROADCAST} and {@code GROUP_SYSTEM}
     * post it writes, so a group post's sport is the group's and never what a client sent. One ids-only read, no entity load.
     * {@code null} when the group has no sport (the column is nullable, though a group is created with one and nothing changes it
     * afterwards) and for an unknown id: the caller must already have established that the group exists.
     */
    Long getGroupSportId(Long groupId);

    boolean canManageMembers(Long groupId, UUID userId);
    
    boolean canManagePosts(Long groupId, UUID userId);

    String getUserRoleInGroup(Long groupId, UUID userId);

    // Pinned Posts
    PinnedPostResponse pinPost(Long groupId, UUID userId, Long postId);

    void unpinPost(Long groupId, UUID userId, Long postId);

    List<PinnedPostResponse> getPinnedPosts(Long groupId, UUID currentUserId);

    // Feed helpers
    List<Long> getGroupIdsBySportProfiles(UUID userId);

    List<Long> getGroupIdsForMember(UUID userId);

    /**
     * SESSION-GROUP-12: the ids of the <b>active</b> groups the user is a member of, in one ids-only query. The batch
     * form of {@link #isGroupMember} (which is false for an inactive group): a list of sessions asks it once per request
     * to hide the group sessions of a group the caller has left or that was deleted, so the list and the single-session
     * gate answer by one rule. Unlike {@link #getGroupIdsForMember} (used by the feed, kept as it is) an inactive group's
     * id is not returned. Empty when the user belongs to no active group; never null.
     */
    List<Long> getActiveGroupIdsForMember(UUID userId);

    // Invitations

    /**
     * Member-initiated invitation. B11 rule 1: if {@code inviterId} is the group's owner or admin,
     * the invitation skips {@code pending_owner} entirely (no one else needs to approve their own
     * action) — it's created heading straight for {@code pending_user}, itself subject to rule 2
     * below. A regular member's invitation is unaffected — still created at {@code pending_owner}.
     * <p>
     * B14: if {@code inviteeId} already has an in-flight ({@code pending_owner}/{@code
     * pending_user}) invitation to this group, no second {@code GroupInvitation} row is created —
     * {@code inviterId} is instead recorded as an additional co-inviter on the existing row (see
     * {@code GroupInvitationResponse#getInviterFullNames()}), unless they're already recorded. If
     * they're newly added and are the group's owner/admin and the row is still
     * {@code pending_owner}, joining as a co-inviter auto-approves it toward {@code pending_user}
     * (or straight to {@code accepted} under B11 rule 2) — the same reasoning as this method's own
     * B11-rule-1 self-approval, applied to a co-invite instead of the original invite.
     */
    GroupInvitationResponse createInvitation(Long groupId, UUID inviterId, CreateInvitationRequest request);

    /**
     * Owner/admin approves a member-sent invitation. B11 rule 2: if the invitee already has a
     * {@code pending} join request for this group, this doesn't move the invitation to
     * {@code pending_user} — it accepts it directly (membership + welcome message crediting the
     * original inviter) and marks that join request {@code accepted} too, rather than leaving it
     * dangling {@code pending}.
     */
    void approveInvitation(Long invitationId, UUID ownerId);

    void declineInvitation(Long invitationId, UUID ownerId);

    void acceptInvitation(Long invitationId, UUID inviteeId);

    /**
     * Invitee rejects a {@code pending_user} invitation. {@code reason} (B13) is optional —
     * persisted as-is, including {@code null}, on {@link GroupInvitationResponse#getRejectReason()}.
     */
    void rejectInvitation(Long invitationId, UUID inviteeId, String reason);

    Page<GroupInvitationResponse> getGroupInvitations(Long groupId, UUID ownerId, Pageable pageable);

    /**
     * B13: owner/admin-only view of this group's {@code declined_by_user} invitations (with their
     * {@code rejectReason}), so an invitation's original inviter(s) — or anyone who can manage the
     * group — can see why a rejected invitee declined. Deliberately excludes
     * {@code declined_by_owner} rows: those never reached the invitee, so there's no rejection
     * reason to show for them.
     */
    Page<GroupInvitationResponse> getDeclinedInvitations(Long groupId, UUID ownerId, Pageable pageable);

    Page<GroupInvitationResponse> getUserPendingInvitations(UUID userId, Pageable pageable);

    /**
     * Returns invitations {@code inviterId} sent for this group that are still in flight —
     * {@code "pending_owner"} (awaiting owner/admin approval) or {@code "pending_user"} (approved,
     * awaiting the invitee's response) — both statuses in a single page, distinguishable via each
     * row's {@link GroupInvitationResponse#getStatus()}. Terminal statuses (accepted/declined_*)
     * are never included, since a caller paging through their own "still waiting on" list has no
     * use for them here. B14: matches against any recorded co-inviter for the invitation, not just
     * the row's original/first inviter — a member who joined an already-pending invitation as a
     * co-inviter sees it here too, not only the person who created the row.
     */
    Page<GroupInvitationResponse> getMemberSentInvitations(Long groupId, UUID inviterId, Pageable pageable);

    /**
     * B14: a co-inviter withdraws their own invite while the invitation is still
     * {@code pending_owner} — mirrors {@link #cancelJoinRequest(Long, UUID)}'s "requestor withdraws
     * their own in-flight item" shape (co-inviter check, status check), but only removes
     * {@code callerId}'s own {@code group_invitation_inviters} row rather than unconditionally
     * deleting the invitation. The invitation itself is deleted only once its last remaining
     * co-inviter withdraws — any other co-inviter can still act on it in the meantime. Once an
     * owner/admin has approved it ({@code pending_user}), it's out of every co-inviter's hands —
     * cancelling at that point isn't supported by this method, for any of them.
     */
    void cancelInvitation(Long invitationId, UUID callerId);
}
