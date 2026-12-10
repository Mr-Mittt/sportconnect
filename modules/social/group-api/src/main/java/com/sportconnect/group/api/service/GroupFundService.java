package com.sportconnect.group.api.service;

import com.sportconnect.group.api.dto.ChangeGroupFundTreasurerRequest;
import com.sportconnect.group.api.dto.GroupFundStateResponse;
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
     * Switches the fund on or off. The <b>first</b> enable is owner only and needs {@code treasurerId} (an active member) and may
     * set {@code openingBalance}; any later enable or disable is the owner's or an admin's, keeps the Treasurer, the balance and
     * every task, and ignores the two extra fields.
     */
    GroupFundStateResponse updateFund(Long groupId, UUID callerId, UpdateGroupFundRequest request);

    /**
     * Owner only, at any time (also when the current Treasurer is deactivated). Makes an active member the Treasurer and, in the
     * same transaction, hands the old Treasurer's {@code OPEN} and {@code DONE} tasks (the InFlows they authored, the OutFlow
     * requests assigned to them) to the new one, last-action columns kept. The new Treasurer may already be the author or the
     * assignee of such a task: author equal to assignee is a valid case.
     */
    GroupFundStateResponse changeTreasurer(Long groupId, UUID callerId, ChangeGroupFundTreasurerRequest request);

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
