package com.sportconnect.group.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.group.api.dto.ChangeGroupFundTreasurerRequest;
import com.sportconnect.group.api.dto.GroupFundStateResponse;
import com.sportconnect.group.api.dto.UpdateGroupFundRequest;
import com.sportconnect.group.api.service.GroupFundService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * B29: the group fund's settings. All endpoints need a signed-in caller; an inactive group is a 404 before any permission check.
 * Errors carry {@code GROUP_*} codes registered in {@code documentation/md/ERROR_CODES.md}.
 */
@RestController
@RequestMapping("/api/groups/{groupId}/fund")
@RequiredArgsConstructor
@Tag(name = "Group fund", description = "A group's fund: its state, the on/off switch and the Treasurer.")
public class GroupFundController {

    private final GroupFundService groupFundService;

    @Operation(summary = "The group fund's state", description = "Any member. A group that never set the fund up answers enabled=false. While the fund is disabled a plain member gets only enabled=false and their own flags.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member (GROUP_MEMBER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found")
    })
    @GetMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundStateResponse>> getState(@PathVariable Long groupId, Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success(groupFundService.getState(groupId, SecurityUtils.extractUserId(authentication))));
    }

    @Operation(summary = "Switch the group fund on or off",
            description = "The first enable is owner only and needs treasurerId (an active member); openingBalance is optional (0 to 10^12). Later enables and disables are the owner's or an admin's, keep the Treasurer, the balance and the tasks, and ignore treasurerId and openingBalance.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The new state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, or no Treasurer on the first enable (GROUP_FUND_TREASURER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner or admin (GROUP_ADMIN_REQUIRED), or not the owner on the first enable (GROUP_OWNER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found, or the Treasurer is not an active member (GROUP_MEMBER_NOT_FOUND)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Disable before any setup (GROUP_FUND_NOT_SET_UP)")
    })
    @PutMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundStateResponse>> updateFund(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody UpdateGroupFundRequest request) {
        return ResponseEntity.ok(ApiResponse.success("Group fund updated",
                groupFundService.updateFund(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Change the Treasurer", description = "Owner only, at any time. The old Treasurer's OPEN and DONE tasks move to the new one in the same transaction.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The new state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the owner (GROUP_OWNER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found, or the new Treasurer is not an active member (GROUP_MEMBER_NOT_FOUND)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "The fund has not been set up (GROUP_FUND_NOT_SET_UP)")
    })
    @PutMapping("/treasurer")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundStateResponse>> changeTreasurer(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody ChangeGroupFundTreasurerRequest request) {
        return ResponseEntity.ok(ApiResponse.success("Treasurer changed",
                groupFundService.changeTreasurer(groupId, SecurityUtils.extractUserId(authentication), request)));
    }
}
