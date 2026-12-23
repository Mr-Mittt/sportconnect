package com.sportconnect.group.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.group.api.dto.ChangeGroupFundTreasurerRequest;
import com.sportconnect.group.api.dto.GroupFundStateResponse;
import com.sportconnect.group.api.dto.SetGroupFundPaymentQrRequest;
import com.sportconnect.group.api.dto.UpdateGroupFundPaymentInfoRequest;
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
import org.springframework.web.bind.annotation.DeleteMapping;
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
            description = "Owner or admin. The first enable needs treasurerId (an active member); openingBalance is optional (0 to 10^12). Later enables and disables keep the Treasurer, the balance and the tasks, and ignore treasurerId and openingBalance.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The new state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, or no Treasurer on the first enable (GROUP_FUND_TREASURER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner or admin (GROUP_ADMIN_REQUIRED)"),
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

    @Operation(summary = "Change the Treasurer", description = "Owner or admin, at any time. The old Treasurer's OPEN and DONE tasks move to the new one in the same transaction.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The new state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not owner or admin (GROUP_ADMIN_REQUIRED)"),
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

    @Operation(summary = "Set the payment details' text", description = "The Treasurer only (not the owner or an admin). Replaces bankName, accountNumber, accountHolder and note; a blank value empties that field. Limits 100 / 50 / 100 / 500.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The new state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "A value is too long (GROUP_FUND_PAYMENT_FIELD_TOO_LONG, with field and max)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member (GROUP_MEMBER_REQUIRED), or not the Treasurer or deactivated (GROUP_FUND_TREASURER_ONLY)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "The fund has not been set up (GROUP_FUND_NOT_SET_UP)")
    })
    @PutMapping("/payment-info")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundStateResponse>> setPaymentInfo(
            @PathVariable Long groupId,
            Authentication authentication,
            @RequestBody UpdateGroupFundPaymentInfoRequest request) {
        return ResponseEntity.ok(ApiResponse.success("Payment details updated",
                groupFundService.setPaymentInfo(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Attach the payment QR picture", description = "The Treasurer only. mediaId is a GROUP_FUND_QR picture the caller uploaded and confirmed; the previous picture is released in the same transaction.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The new state"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The picture is not confirmed yet (MEDIA_NOT_READY)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member, or not the Treasurer / deactivated (GROUP_FUND_TREASURER_ONLY)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Group not found, or the picture is not the caller's or not for this purpose (MEDIA_NOT_FOUND)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "No fund (GROUP_FUND_NOT_SET_UP), or the picture expired or is used elsewhere (MEDIA_EXPIRED, MEDIA_ALREADY_USED)")
    })
    @PutMapping("/payment-info/qr")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundStateResponse>> setPaymentQr(
            @PathVariable Long groupId,
            Authentication authentication,
            @Valid @RequestBody SetGroupFundPaymentQrRequest request) {
        return ResponseEntity.ok(ApiResponse.success("Payment QR updated",
                groupFundService.setPaymentQr(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Remove the payment QR picture", description = "The Treasurer only. Releases the picture; a fund with none is unchanged.")
    @DeleteMapping("/payment-info/qr")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundStateResponse>> removePaymentQr(@PathVariable Long groupId, Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Payment QR removed",
                groupFundService.removePaymentQr(groupId, SecurityUtils.extractUserId(authentication))));
    }
}
