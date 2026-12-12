package com.sportconnect.group.api.service;

import com.sportconnect.group.api.dto.CreateGroupFundContributionRequest;
import com.sportconnect.group.api.dto.CreateGroupFundExpenseRequest;
import com.sportconnect.group.api.dto.CreateGroupFundInflowRequest;
import com.sportconnect.group.api.dto.CreateGroupFundOutflowRequest;
import com.sportconnect.group.api.dto.GroupFundHistoryEntryResponse;
import com.sportconnect.group.api.dto.GroupFundTaskActionRequest;
import com.sportconnect.group.api.dto.GroupFundTaskResponse;
import com.sportconnect.group.api.dto.UpdateGroupFundTaskRequest;
import org.springframework.data.domain.Page;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * B30: the group fund's money flow (design: {@code modules/social/group-impl/docs/GROUP_FUND_DESIGN.md}). Every method needs an
 * active group (404 {@code GROUP_NOT_FOUND}) and an enabled fund (404 {@code GROUP_FUND_NOT_ENABLED}); creating and listing need
 * a member (403 {@code GROUP_MEMBER_REQUIRED}); a task is visible only to its author and assignee (403 {@code GROUP_FUND_TASK_FORBIDDEN}).
 * Every transition is one compare-and-set update, so the loser of a race gets 409 {@code GROUP_FUND_TASK_STATE_CHANGED}.
 */
public interface GroupFundTaskService {

    /** Treasurer only: one {@code OPEN} task per assignee (the Treasurer may be one). Refused whole when an assignee is not an active member. */
    List<GroupFundTaskResponse> createInflows(Long groupId, UUID callerId, CreateGroupFundInflowRequest request);

    /**
     * Any member: "I paid" (CLIENT-GROUP-FUND-2). A {@code CONTRIBUTION} task authored by the caller, assigned to the Treasurer and created
     * {@code DONE}; the Treasurer verifies it (money in) or declines it. Refused while the Treasurer is deactivated.
     */
    GroupFundTaskResponse createContribution(Long groupId, UUID callerId, CreateGroupFundContributionRequest request);

    /** Any member: a request to the Treasurer, created {@code OPEN}. Refused while the Treasurer is deactivated. */
    GroupFundTaskResponse createOutflow(Long groupId, UUID callerId, CreateGroupFundOutflowRequest request);

    /** Treasurer only: a direct expense, {@code VERIFIED} on creation; the balance drops by the amount in the same transaction. */
    GroupFundTaskResponse createExpense(Long groupId, UUID callerId, CreateGroupFundExpenseRequest request);

    /** The assignee marks an {@code OPEN} task done. */
    GroupFundTaskResponse markDone(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request);

    /** The assignee declines an {@code OPEN} task. */
    GroupFundTaskResponse decline(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request);

    /**
     * The author verifies: from {@code DONE}, from {@code DECLINED} (acknowledged, no money) or straight from {@code OPEN} for an
     * InFlow or when author equals assignee. Moves the balance in the same transaction unless the task was declined.
     */
    GroupFundTaskResponse verify(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request);

    /** The author sends a {@code DONE} or {@code DECLINED} task back to {@code OPEN}; the assignee's last action stays. */
    GroupFundTaskResponse reject(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request);

    /** The author cancels an {@code OPEN}, {@code DONE} or {@code DECLINED} task. */
    GroupFundTaskResponse cancel(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request);

    /** Checks that a reminder is allowed (author to assignee while {@code OPEN}, assignee to author while {@code DONE}) and returns the task, and tells the other party (B31). */
    GroupFundTaskResponse remind(Long groupId, UUID callerId, Long taskId);

    /** The author edits a task: amount and message only while {@code OPEN}, the deadline in any non-final status; see {@link UpdateGroupFundTaskRequest}. No notification. */
    GroupFundTaskResponse update(Long groupId, UUID callerId, Long taskId, UpdateGroupFundTaskRequest request);

    /**
     * The caller's own tasks: {@code asAssignee} true lists the ones assigned to them, false the ones they authored. {@code statuses}
     * empty means {@code OPEN} and {@code DONE}. Newest first. One query for the page, one batch lookup for every name.
     */
    Page<GroupFundTaskResponse> getTasks(Long groupId, UUID callerId, boolean asAssignee, Set<String> statuses, int page, int size);

    /** The fund's verified entries, newest first, for any member. */
    Page<GroupFundHistoryEntryResponse> getHistory(Long groupId, UUID callerId, int page, int size);
}
