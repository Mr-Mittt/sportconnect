package com.sportconnect.group.api.service;

import com.sportconnect.group.api.dto.ChangeGroupFundTreasurerRequest;
import com.sportconnect.group.api.dto.GroupFundStateResponse;
import com.sportconnect.group.api.dto.SetGroupFundPaymentQrRequest;
import com.sportconnect.group.api.dto.UpdateGroupFundPaymentInfoRequest;
import com.sportconnect.group.api.dto.UpdateGroupFundRequest;

import java.util.UUID;

/**
 * B29: the group fund's settings (design: {@code modules/social/group-impl/docs/GROUP_FUND_DESIGN.md}). A group can switch on a
 * fund with one Treasurer; the tasks that move its balance are B30. Every method needs an active group (404
 * {@code GROUP_NOT_FOUND}, checked before any permission) and refuses a caller who is not allowed (403).
 */
public interface GroupFundService {

    /**
     * The fund's state for a member of the group.
     *
     * @throws com.sportconnect.common.exception.NotFoundException {@code GROUP_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException {@code GROUP_MEMBER_REQUIRED} for a non-member
     */
    GroupFundStateResponse getState(Long groupId, UUID callerId);

    /**
     * Switches the fund on or off (owner or admin). The <b>first</b> enable needs {@code treasurerId} (an active member) and may
     * set {@code openingBalance}; any later enable or disable keeps the Treasurer, the balance and every task, and ignores the
     * two extra fields.
     */
    GroupFundStateResponse updateFund(Long groupId, UUID callerId, UpdateGroupFundRequest request);

    /**
     * Owner or admin, at any time (also when the current Treasurer is deactivated). Makes an active member the Treasurer and, in the
     * same transaction, hands the old Treasurer's {@code OPEN} and {@code DONE} tasks (the InFlows they authored, the OutFlow
     * requests assigned to them) to the new one, last-action columns kept. The new Treasurer may already be the author or the
     * assignee of such a task: author equal to assignee is a valid case.
     */
    GroupFundStateResponse changeTreasurer(Long groupId, UUID callerId, ChangeGroupFundTreasurerRequest request);

    /**
     * B37: the Treasurer, and only the Treasurer (not the owner or an admin), replaces the four text payment details. Check order:
     * {@code GROUP_NOT_FOUND} (404), {@code GROUP_MEMBER_REQUIRED} (403), {@code GROUP_FUND_NOT_SET_UP} (409), then
     * {@code GROUP_FUND_TREASURER_ONLY} (403, also for a deactivated caller), then {@code GROUP_FUND_PAYMENT_FIELD_TOO_LONG} (400).
     * Takes the fund row lock and re-checks the Treasurer under it, so an edit racing {@link #changeTreasurer} loses.
     */
    GroupFundStateResponse setPaymentInfo(Long groupId, UUID callerId, UpdateGroupFundPaymentInfoRequest request);

    /**
     * B37: attaches a confirmed {@code GROUP_FUND_QR} picture the caller uploaded, and releases the previous one in the same
     * transaction. The same id again changes nothing. Same checks and lock as {@link #setPaymentInfo}, then the media codes.
     */
    GroupFundStateResponse setPaymentQr(Long groupId, UUID callerId, SetGroupFundPaymentQrRequest request);

    /** B37: releases the picture and clears it; a fund with none is unchanged. Same checks and lock as {@link #setPaymentInfo}. */
    GroupFundStateResponse removePaymentQr(Long groupId, UUID callerId);

    /**
     * The leave and remove guard: refuses the Treasurer and any member with an {@code OPEN} or {@code DONE} fund task as author or
     * assignee. Takes the member's row lock first, so it cannot interleave with {@link #changeTreasurer}. Call it inside the
     * leave or remove transaction, before the member row is deleted.
     *
     * @param removal true when someone else removes the member, false when the member leaves (picks the error code)
     * @throws com.sportconnect.common.exception.ConflictException {@code GROUP_FUND_TREASURER_CANNOT_LEAVE},
     *         {@code GROUP_FUND_TREASURER_CANNOT_BE_REMOVED} or {@code GROUP_FUND_MEMBER_HAS_OPEN_TASKS}
     */
    void requireMemberMayLeave(Long groupId, UUID memberId, boolean removal);
}
