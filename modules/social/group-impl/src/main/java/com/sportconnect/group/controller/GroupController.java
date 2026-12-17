package com.sportconnect.group.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.group.api.dto.CreateGroupRequest;
import com.sportconnect.group.api.dto.CreateInvitationRequest;
import com.sportconnect.group.api.dto.CreateJoinRequestRequest;
import com.sportconnect.group.api.dto.GroupGeneralDataResponse;
import com.sportconnect.group.api.dto.GroupPicture;
import com.sportconnect.group.api.dto.GroupInfoResponse;
import com.sportconnect.group.api.dto.GroupInvitationResponse;
import com.sportconnect.group.api.dto.GroupMemberResponse;
import com.sportconnect.group.api.dto.GroupMemberSearchResultResponse;
import com.sportconnect.group.api.dto.GroupResponse;
import com.sportconnect.group.api.dto.GroupSearchResponse;
import com.sportconnect.group.api.dto.SuggestedGroupResponse;
import com.sportconnect.group.api.dto.GroupSettingsResponse;
import com.sportconnect.group.api.dto.JoinRequestResponse;
import com.sportconnect.group.api.dto.PinPostRequest;
import com.sportconnect.group.api.dto.PinnedPostResponse;
import com.sportconnect.group.api.dto.DeclineJoinRequestRequest;
import com.sportconnect.group.api.dto.RejectInvitationRequest;
import com.sportconnect.group.api.dto.UpdateGroupGeneralDataRequest;
import com.sportconnect.group.api.dto.SetGroupPictureRequest;
import com.sportconnect.group.api.dto.UpdateGroupRequest;
import com.sportconnect.group.api.dto.UpdateGroupSettingsRequest;
import com.sportconnect.group.api.service.GroupService;
import java.util.List;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * All 36 endpoints require authentication ({@code /api/groups/**} is not in {@code SecurityConfig}'s
 * permitAll list, despite a couple of methods here defensively handling a null caller id) — {@code 401}
 * applies uniformly and isn't repeated in every method's Javadoc. Permission/ownership failures across
 * this whole controller are {@code ForbiddenException} (403) since A11 (they were {@code
 * BadRequestException} 400s before); state conflicts are {@code ConflictException} (409) and a vanished
 * group, invitation or join request is a 404. Every non-internal error carries a {@code GROUP_*}
 * {@code errorCode}, registered in {@code documentation/md/ERROR_CODES.md}.
 */
@RestController
@RequestMapping("/api/groups")
@RequiredArgsConstructor
@Tag(name = "Groups", description = "Group CRUD, membership, join requests, settings, pinned posts, invitations, and permission checks.")
public class GroupController {

    private final GroupService groupService;

    // Group CRUD Operations

    @Operation(summary = "Create a group", description = "The caller must have a sport profile for the group's sport.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Group created"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, or no sport profile for this sport"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Group name already exists"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PostMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupResponse>> createGroup(
            Authentication authentication,
            @Valid @RequestBody CreateGroupRequest request) {
        GroupResponse response = groupService.createGroup(SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Group created successfully", response));
    }

    @Operation(summary = "Get a group by id", description = "Public groups are visible to any authenticated caller. Private groups are visible only to members (owner/admin/member) — a non-member gets 400.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Group found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Group is private and the caller is not a member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupResponse>> getGroup(
            @PathVariable Long groupId,
            Authentication authentication) {
        GroupResponse response = groupService.getGroup(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "List a user's groups (paginated)")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Groups (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/user/{userId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupResponse>>> getUserGroups(
            @PathVariable UUID userId,
            Pageable pageable) {
        Page<GroupResponse> response = groupService.getUserGroups(userId, pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Search public groups", description = "Optional sportId/sportIds/keyword filters (sportIds, when non-empty, takes priority over the legacy single sportId). Member groups sort first when authenticated.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Matching groups (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/public")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupSearchResponse>>> getPublicGroups(
            Authentication authentication,
            @RequestParam(required = false) Long sportId,
            @RequestParam(required = false) List<Long> sportIds,
            @RequestParam(required = false) String keyword,
            Pageable pageable) {
        UUID currentUserId = SecurityUtils.extractUserId(authentication);
        Page<GroupSearchResponse> response = groupService.getPublicGroups(currentUserId, sportId, sportIds, keyword, pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Groups you may want to join",
            description = "B26. Public groups the caller is not in (no pending join request or invitation, not full), each with the text of its "
                    + "newest active broadcast (visible here to a non-member because the group is public; the group's posts stay members-only). "
                    + "Optional filters: keyword (name contains), sportIds, and the place: regionId, else countryId (the narrower wins, no "
                    + "fallback; the server never defaults it from the caller). Groups with an active broadcast first, newest first, then the "
                    + "rest, newest group first. Paged by page number (default 10). Joining is a request: POST /api/groups/join-requests.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "A page of suggested groups (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/suggested")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SuggestedGroupResponse>>> getSuggestedGroups(
            Authentication authentication,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) List<Long> sportIds,
            @RequestParam(required = false) Long countryId,
            @RequestParam(required = false) Long regionId,
            @PageableDefault(size = 10) Pageable pageable) {
        UUID currentUserId = SecurityUtils.extractUserId(authentication);
        Page<SuggestedGroupResponse> response = groupService.getSuggestedGroups(currentUserId, keyword, sportIds, countryId, regionId, pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Update a group", description = "Owner or admin only. Partial update — only non-null fields are applied.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Group updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Name already exists"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @PutMapping("/{groupId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupResponse>> updateGroup(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody UpdateGroupRequest request) {
        GroupResponse response = groupService.updateGroup(groupId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Group updated successfully", response));
    }

    @Operation(summary = "Delete a group", description = "Owner only. Soft delete (isActive=false).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Group deleted"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the group owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @DeleteMapping("/{groupId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> deleteGroup(
            @PathVariable Long groupId,
            Authentication authentication) {
        groupService.deleteGroup(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Group deleted successfully", null));
    }

    // Member Management

    @Operation(summary = "Invite a member directly", description = "Owner or admin only. Creates a "
            + "self-approved invitation (status pending_user) rather than adding the user "
            + "immediately — they must still accept it via the invitations accept endpoint. "
            + "Caller and target must be friends, same gate as a peer-sent invitation.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Invitation sent"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Not friends with the target"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already a member, or already has a pending invitation"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @PostMapping("/{groupId}/members")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> addMember(
            @PathVariable Long groupId,
            Authentication authentication,
            @RequestParam UUID targetUserId) {
        groupService.addMember(groupId, SecurityUtils.extractUserId(authentication), targetUserId);
        return ResponseEntity.ok(ApiResponse.<Void>success("Invitation sent — awaiting the user's acceptance", null));
    }

    @Operation(summary = "Remove a member", description = "Owner or admin only. The owner cannot be removed this way.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Member removed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Target is the group owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @DeleteMapping("/{groupId}/members/{targetUserId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> removeMember(
            @PathVariable Long groupId,
            @PathVariable UUID targetUserId,
            Authentication authentication) {
        groupService.removeMember(groupId, SecurityUtils.extractUserId(authentication), targetUserId);
        return ResponseEntity.ok(ApiResponse.<Void>success("Member removed successfully", null));
    }

    @Operation(summary = "Change a member's role", description = "Owner only. The owner's own role can't be changed this way (use transfer-ownership), and the owner role can't be assigned this way either.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Role updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Target is the owner, or newRoleName is group_owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found, target isn't a member, or newRoleName doesn't exist")
    })
    @PutMapping("/{groupId}/members/{targetUserId}/role")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> updateMemberRole(
            @PathVariable Long groupId,
            @PathVariable UUID targetUserId,
            Authentication authentication,
            @RequestParam String newRoleName) {
        groupService.updateMemberRole(groupId, SecurityUtils.extractUserId(authentication), targetUserId, newRoleName);
        return ResponseEntity.ok(ApiResponse.<Void>success("Member role updated successfully", null));
    }

    @Operation(summary = "List a group's members (paginated)")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Members"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/members")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupMemberResponse>>> getGroupMembers(
            @PathVariable Long groupId,
            Authentication authentication,
            Pageable pageable) {
        Page<GroupMemberResponse> response = groupService.getGroupMembers(groupId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Search a group's members by name", description = "B23 - for tagging in a group post and its comments. Members only (any role). q matches the start of a first or last name word (accent- and case-insensitive, every typed word must match); size defaults to 5, at most 20.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Members (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member of the group"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/members/search")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<GroupMemberSearchResultResponse>>> searchGroupMembers(
            @PathVariable Long groupId,
            @RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "size", required = false) Integer size,
            Authentication authentication) {
        List<GroupMemberSearchResultResponse> response = groupService.searchGroupMembers(
                groupId, SecurityUtils.extractUserId(authentication), query, size);
        return ResponseEntity.ok(ApiResponse.success("Members retrieved successfully", response));
    }

    @Operation(summary = "Transfer group ownership", description = "Current owner only. The new owner must already be a member; the previous owner becomes an admin.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Ownership transferred"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the current owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found, or newOwnerId isn't a member")
    })
    @PutMapping("/{groupId}/transfer-ownership")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> transferOwnership(
            @PathVariable Long groupId,
            Authentication authentication,
            @RequestParam UUID newOwnerId) {
        groupService.transferOwnership(groupId, SecurityUtils.extractUserId(authentication), newOwnerId);
        return ResponseEntity.ok(ApiResponse.<Void>success("Ownership transferred successfully", null));
    }

    @Operation(summary = "Leave a group", description = "The owner must transfer ownership first.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Left the group"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Caller is the owner and hasn't transferred ownership"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @DeleteMapping("/{groupId}/leave")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> leaveGroup(
            @PathVariable Long groupId,
            Authentication authentication) {
        groupService.leaveMember(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Left group successfully", null));
    }

    // Join Request Management

    @Operation(summary = "Request to join a group", description = "Looked up by group name (in the request body), not id.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Request sent"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already a member, or already has a pending request"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "No group with this name")
    })
    @PostMapping("/join-requests")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<JoinRequestResponse>> createJoinRequest(
            Authentication authentication,
            @Valid @RequestBody CreateJoinRequestRequest request) {
        JoinRequestResponse response = groupService.createJoinRequest(SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Join request sent successfully", response));
    }

    @Operation(summary = "Accept a join request", description = "Owner or admin only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Request accepted"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Request is no longer pending"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Request not found")
    })
    @PutMapping("/join-requests/{requestId}/accept")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> acceptJoinRequest(
            @PathVariable Long requestId,
            Authentication authentication) {
        groupService.acceptJoinRequest(requestId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Join request accepted", null));
    }

    @Operation(summary = "Decline a join request", description = "Owner or admin only. The body is optional: a reason (max 500 characters) is shown to the requester in their notification (B36).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Reason longer than 500 characters"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Request declined"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Request is no longer pending"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Request not found")
    })
    @PutMapping("/join-requests/{requestId}/decline")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> declineJoinRequest(
            @PathVariable Long requestId,
            Authentication authentication,
            @RequestBody(required = false) @Valid DeclineJoinRequestRequest request) {
        String reason = request != null ? request.getReason() : null;
        groupService.declineJoinRequest(requestId, SecurityUtils.extractUserId(authentication), reason);
        return ResponseEntity.ok(ApiResponse.<Void>success("Join request declined", null));
    }

    @Operation(summary = "List a group's pending join requests (paginated)", description = "Owner or admin only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Pending requests"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/join-requests")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<JoinRequestResponse>>> getGroupJoinRequests(
            @PathVariable Long groupId,
            Authentication authentication,
            Pageable pageable) {
        Page<JoinRequestResponse> response = groupService.getGroupJoinRequests(groupId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "List a user's pending join requests (paginated)")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Pending requests (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/join-requests/user/{userId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<JoinRequestResponse>>> getUserJoinRequests(
            @PathVariable UUID userId,
            Pageable pageable) {
        Page<JoinRequestResponse> response = groupService.getUserJoinRequests(userId, pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Cancel the caller's own join request")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Request cancelled"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the requester"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group no longer active"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Request no longer pending"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Request or group not found")
    })
    @DeleteMapping("/join-requests/{requestId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> cancelJoinRequest(
            @PathVariable Long requestId,
            Authentication authentication) {
        groupService.cancelJoinRequest(requestId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Join request cancelled", null));
    }

    // Group Info

    @Operation(summary = "Get a group's rules and schedule text")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Info found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/info")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupInfoResponse>> getGroupInfo(
            @PathVariable Long groupId,
            Authentication authentication) {
        GroupInfoResponse response = groupService.getGroupInfo(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Get a group's general data", description = "Privacy-gated like GET /{groupId}: "
            + "a non-member of a private group gets a stub (groupId/groupName/isPrivate only); everyone else gets every field. "
            + "Canonical path, matches PUT /{groupId}/generalData — GET /{groupId}/info above is kept unchanged "
            + "for its own separate purpose, not reused here.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "General data found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/generalData")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupGeneralDataResponse>> getGroupGeneralData(
            @PathVariable Long groupId,
            Authentication authentication) {
        GroupGeneralDataResponse response = groupService.getGroupGeneralData(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Update a group's general data", description = "Owner or admin only. Partial update — only non-null fields are applied. "
            + "Scoped write path for the fields getGroupGeneralData reads back (groupName/description/avatarUrl/coverUrl/rules/schedule).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "General data updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Name already exists"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @PutMapping("/{groupId}/generalData")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupGeneralDataResponse>> updateGroupGeneralData(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody UpdateGroupGeneralDataRequest request) {
        GroupGeneralDataResponse response = groupService.updateGroupGeneralData(groupId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Group general data updated successfully", response));
    }

    // B35: a group's pictures are set and removed through their own calls, never through the general update

    @Operation(summary = "Set a group's avatar", description = "Owner or admin only. Body: the mediaId of a picture the caller uploaded "
            + "and confirmed through /api/media (purpose GROUP_AVATAR). The previous uploaded avatar is released. "
            + "Returns the group's general data with the new signed URL.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Avatar set"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "MEDIA_NOT_READY"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group or media not found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "MEDIA_EXPIRED or MEDIA_ALREADY_USED")
    })
    @PutMapping("/{groupId}/avatar")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupGeneralDataResponse>> setGroupAvatar(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody SetGroupPictureRequest request) {
        GroupGeneralDataResponse response = groupService.setGroupPicture(
                groupId, SecurityUtils.extractUserId(authentication), GroupPicture.AVATAR, request.getMediaId());
        return ResponseEntity.ok(ApiResponse.success("Group avatar updated successfully", response));
    }

    @Operation(summary = "Remove a group's avatar", description = "Owner or admin only. Releases the uploaded avatar; a group with no avatar is unchanged.")
    @PreAuthorize("hasRole('USER')")
    @DeleteMapping("/{groupId}/avatar")
    public ResponseEntity<ApiResponse<GroupGeneralDataResponse>> removeGroupAvatar(
            @PathVariable Long groupId,
            Authentication authentication) {
        GroupGeneralDataResponse response = groupService.removeGroupPicture(
                groupId, SecurityUtils.extractUserId(authentication), GroupPicture.AVATAR);
        return ResponseEntity.ok(ApiResponse.success("Group avatar removed successfully", response));
    }

    @Operation(summary = "Set a group's cover", description = "Owner or admin only. Same rules as the avatar (purpose GROUP_COVER).")
    @PutMapping("/{groupId}/cover")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupGeneralDataResponse>> setGroupCover(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody SetGroupPictureRequest request) {
        GroupGeneralDataResponse response = groupService.setGroupPicture(
                groupId, SecurityUtils.extractUserId(authentication), GroupPicture.COVER, request.getMediaId());
        return ResponseEntity.ok(ApiResponse.success("Group cover updated successfully", response));
    }

    @Operation(summary = "Remove a group's cover", description = "Owner or admin only. Releases the uploaded cover; a group with no cover is unchanged.")
    @PreAuthorize("hasRole('USER')")
    @DeleteMapping("/{groupId}/cover")
    public ResponseEntity<ApiResponse<GroupGeneralDataResponse>> removeGroupCover(
            @PathVariable Long groupId,
            Authentication authentication) {
        GroupGeneralDataResponse response = groupService.removeGroupPicture(
                groupId, SecurityUtils.extractUserId(authentication), GroupPicture.COVER);
        return ResponseEntity.ok(ApiResponse.success("Group cover removed successfully", response));
    }

    // Group Settings

    @Operation(summary = "Get a group's settings", description = "Members only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Settings found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/settings")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupSettingsResponse>> getGroupSettings(
            @PathVariable Long groupId,
            Authentication authentication) {
        GroupSettingsResponse response = groupService.getGroupSettings(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Update a group's settings", description = "Owner only. Partial update — only non-null fields are applied.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Settings updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @PutMapping("/{groupId}/settings")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupSettingsResponse>> updateGroupSettings(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody UpdateGroupSettingsRequest request) {
        GroupSettingsResponse response = groupService.updateGroupSettings(groupId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Settings updated successfully", response));
    }

    // Pinned Posts

    @Operation(summary = "Pin a post", description = "Owner or admin only. Max 10 pins per group; only GROUP_POST posts belonging to this group can be pinned.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Post pinned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Pin limit reached, post belongs to a different group, or not a GROUP_POST"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already pinned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group or post not found")
    })
    @PostMapping("/{groupId}/pins")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<PinnedPostResponse>> pinPost(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody PinPostRequest request) {
        PinnedPostResponse response = groupService.pinPost(groupId, SecurityUtils.extractUserId(authentication), request.getPostId());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Post pinned successfully", response));
    }

    @Operation(summary = "Unpin a post", description = "Owner or admin only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Post unpinned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @DeleteMapping("/{groupId}/pins/{postId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> unpinPost(
            @PathVariable Long groupId,
            @PathVariable Long postId,
            Authentication authentication) {
        groupService.unpinPost(groupId, SecurityUtils.extractUserId(authentication), postId);
        return ResponseEntity.ok(ApiResponse.<Void>success("Post unpinned successfully", null));
    }

    @Operation(summary = "List a group's pinned posts", description = "Members only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Pinned posts (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/pins")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<PinnedPostResponse>>> getPinnedPosts(
            @PathVariable Long groupId,
            Authentication authentication) {
        List<PinnedPostResponse> response = groupService.getPinnedPosts(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    // Invitations

    @Operation(summary = "Invite a friend to the group", description = "Sender must be a group member, must be friends with the invitee, and the group's allowMemberInvites setting must be on. 3-step flow: member invites -> owner approves -> invitee accepts.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Invitation created (or the existing pending one returned, if already invited)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, or not friends with the invitee"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member, or invites disabled for this group"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Invitee already a member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @PostMapping("/{groupId}/invitations")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupInvitationResponse>> createInvitation(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody CreateInvitationRequest request) {
        GroupInvitationResponse response = groupService.createInvitation(groupId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Invitation sent successfully", response));
    }

    @Operation(summary = "Approve a member-sent invitation", description = "Owner or admin only. Moves the invitation to pending_user for the invitee to respond.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Invitation approved"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not pending owner approval"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Invitation not found")
    })
    @PutMapping("/invitations/{invitationId}/approve")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> approveInvitation(
            @PathVariable Long invitationId,
            Authentication authentication) {
        groupService.approveInvitation(invitationId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Invitation approved", null));
    }

    @Operation(summary = "Decline a member-sent invitation", description = "Owner or admin only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Invitation declined"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not pending owner approval"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Invitation not found")
    })
    @PutMapping("/invitations/{invitationId}/decline")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> declineInvitation(
            @PathVariable Long invitationId,
            Authentication authentication) {
        groupService.declineInvitation(invitationId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Invitation declined", null));
    }

    @Operation(summary = "Accept an owner-approved invitation", description = "Invitee only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Invitation accepted, caller is now a member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the invitee"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not pending the invitee's response"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Invitation not found")
    })
    @PutMapping("/invitations/{invitationId}/accept")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> acceptInvitation(
            @PathVariable Long invitationId,
            Authentication authentication) {
        groupService.acceptInvitation(invitationId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Invitation accepted", null));
    }

    @Operation(summary = "Reject an owner-approved invitation", description = "Invitee only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Invitation rejected"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the invitee"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not pending the invitee's response"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Invitation not found")
    })
    @PutMapping("/invitations/{invitationId}/reject")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> rejectInvitation(
            @PathVariable Long invitationId,
            Authentication authentication,
            @RequestBody(required = false) @Valid RejectInvitationRequest request) {
        String reason = request != null ? request.getReason() : null;
        groupService.rejectInvitation(invitationId, SecurityUtils.extractUserId(authentication), reason);
        return ResponseEntity.ok(ApiResponse.<Void>success("Invitation rejected", null));
    }

    @Operation(summary = "List a group's pending invitations awaiting owner approval (paginated)", description = "Owner or admin only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Pending invitations"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/invitations")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupInvitationResponse>>> getGroupInvitations(
            @PathVariable Long groupId,
            Authentication authentication,
            Pageable pageable) {
        Page<GroupInvitationResponse> response = groupService.getGroupInvitations(groupId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "List the caller's pending invitations awaiting their response (paginated)")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Pending invitations (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/invitations/user")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupInvitationResponse>>> getUserPendingInvitations(
            Authentication authentication,
            Pageable pageable) {
        Page<GroupInvitationResponse> response = groupService.getUserPendingInvitations(SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "List invitations the caller sent for this group (paginated)", description = "Group members only. Returns both pending_owner (awaiting owner/admin approval) and pending_user (owner/admin already approved, awaiting the invitee's response) rows in one page — each row's `status` tells them apart.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sent invitations (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/invitations/sent")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupInvitationResponse>>> getMemberSentInvitations(
            @PathVariable Long groupId,
            Authentication authentication,
            Pageable pageable) {
        Page<GroupInvitationResponse> response = groupService.getMemberSentInvitations(groupId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "List a group's invitations the invitee rejected (paginated)", description = "Owner or admin only. "
            + "Each row's `rejectReason` (B13) holds whatever the invitee optionally gave when rejecting. Excludes "
            + "invitations the owner/admin themselves declined (`declined_by_owner`) — those never reached the invitee.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Declined invitations (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping("/{groupId}/invitations/declined")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupInvitationResponse>>> getDeclinedInvitations(
            @PathVariable Long groupId,
            Authentication authentication,
            Pageable pageable) {
        Page<GroupInvitationResponse> response = groupService.getDeclinedInvitations(groupId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Cancel the caller's own invitation", description = "Only while it's still pending_owner (awaiting owner/admin approval) — once approved, it's out of the inviter's hands.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Invitation cancelled"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the inviter"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group no longer active"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Invitation no longer pending_owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Invitation or group not found")
    })
    @DeleteMapping("/invitations/{invitationId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> cancelInvitation(
            @PathVariable Long invitationId,
            Authentication authentication) {
        groupService.cancelInvitation(invitationId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.<Void>success("Invitation cancelled", null));
    }

    // Permission Checks

    @Operation(summary = "Check whether the caller owns the group", description = "Never 404s — a nonexistent group or non-membership both just resolve to false.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "true/false"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/{groupId}/permissions/is-owner")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Boolean>> isGroupOwner(
            @PathVariable Long groupId,
            Authentication authentication) {
        boolean isOwner = groupService.isGroupOwner(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(isOwner));
    }

    @Operation(summary = "Check whether the caller admins the group", description = "Never 404s, same as is-owner.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "true/false"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/{groupId}/permissions/is-admin")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Boolean>> isGroupAdmin(
            @PathVariable Long groupId,
            Authentication authentication) {
        boolean isAdmin = groupService.isGroupAdmin(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(isAdmin));
    }

    @Operation(summary = "Check whether the caller belongs to the group", description = "Never 404s, same as is-owner.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "true/false"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/{groupId}/permissions/is-member")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Boolean>> isGroupMember(
            @PathVariable Long groupId,
            Authentication authentication) {
        boolean isMember = groupService.isGroupMember(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(isMember));
    }

    @Operation(summary = "Get the caller's role name in the group", description = "Returns null (never 404s) if the caller isn't a member or the group doesn't exist.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Role name, or null if not a member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/{groupId}/permissions/user-role")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<String>> getUserRole(
            @PathVariable Long groupId,
            Authentication authentication) {
        String role = groupService.getUserRoleInGroup(groupId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success(role));
    }
}
