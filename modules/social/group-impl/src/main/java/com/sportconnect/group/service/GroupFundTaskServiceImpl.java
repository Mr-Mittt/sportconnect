package com.sportconnect.group.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.group.access.GroupFundTaskGate;
import com.sportconnect.group.api.dto.CreateGroupFundContributionRequest;
import com.sportconnect.group.api.dto.CreateGroupFundExpenseRequest;
import com.sportconnect.group.api.dto.CreateGroupFundInflowRequest;
import com.sportconnect.group.api.dto.CreateGroupFundOutflowRequest;
import com.sportconnect.group.api.dto.GroupFundHistoryEntryResponse;
import com.sportconnect.group.api.dto.GroupFundTaskActionRequest;
import com.sportconnect.group.api.dto.GroupFundTaskResponse;
import com.sportconnect.group.api.dto.UpdateGroupFundTaskRequest;
import com.sportconnect.group.api.event.GroupFundEventTypes;
import com.sportconnect.group.api.event.GroupFundTaskEvent;
import com.sportconnect.group.api.service.GroupFundTaskService;
import com.sportconnect.group.entity.GroupFund;
import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.entity.GroupFundTaskKind;
import com.sportconnect.group.entity.GroupFundTaskStatus;
import com.sportconnect.group.repository.GroupFundHistoryRow;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupFundTaskRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.service.GroupFundTaskRules.Action;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * B30: the group fund's money flow. Every transition is one compare-and-set native update in {@link GroupFundTaskRepository}
 * (status, amount and the actor's own party must still match, and the fund must still be enabled); a verify that moves money also
 * runs the atomic balance update in the same transaction and rolls everything back if the fund was switched off in between.
 *
 * <p>Written against repositories (like {@link GroupFundServiceImpl}), never {@code GroupService}. Names are a display lookup
 * ({@code getUserSummariesByIds}, one batch per page, deactivated accounts included); a new InFlow's assignees are an
 * interaction, so they go through {@code getActiveUserIds}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GroupFundTaskServiceImpl implements GroupFundTaskService {

    private static final int MAX_PAGE_SIZE = 50;
    private static final Set<GroupFundTaskStatus> DEFAULT_LIST_STATUSES = EnumSet.of(GroupFundTaskStatus.OPEN, GroupFundTaskStatus.DONE);

    private final GroupFundRepository fundRepository;
    private final GroupFundTaskRepository taskRepository;
    private final GroupMemberRepository memberRepository;
    private final GroupRepository groupRepository;
    private final UserService userService;
    private final GroupFundTaskGate gate;
    private final GroupOutboxWriter outbox;

    // ------------------------------------------------------------ create

    @Override
    @Transactional
    public List<GroupFundTaskResponse> createInflows(Long groupId, UUID callerId, CreateGroupFundInflowRequest request) {
        GroupFund fund = requireEnabledFundForMember(groupId, callerId);
        requireTreasurer(fund, callerId);
        Instant now = Instant.now();
        Instant deadline = resolveDeadline(request.getDeadline(), now);
        requireValidAssignees(groupId, request.getAssigneeIds());

        List<GroupFundTask> tasks = new ArrayList<>();
        for (UUID assigneeId : request.getAssigneeIds()) {
            tasks.add(GroupFundTask.builder()
                    .groupId(groupId).kind(GroupFundTaskKind.IN)
                    .authorId(callerId).assigneeId(assigneeId)
                    .amount(request.getAmount()).message(clean(request.getMessage())).deadline(deadline)
                    .status(GroupFundTaskStatus.OPEN).build());
        }
        List<GroupFundTask> saved = taskRepository.saveAllAndFlush(tasks);
        saved.forEach(task -> publish(GroupFundEventTypes.TASK_ASSIGNED, task, callerId));
        log.info("Group {} fund: Treasurer {} created {} InFlow task(s) of {}", groupId, callerId, saved.size(), request.getAmount());
        return toResponses(saved, callerId);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse createOutflow(Long groupId, UUID callerId, CreateGroupFundOutflowRequest request) {
        GroupFund fund = requireEnabledFundForMember(groupId, callerId);
        // a request to a deactivated Treasurer would reach nobody: a new interaction, so refuse it
        if (!userService.getActiveUserIds(List.of(fund.getTreasurerId())).contains(fund.getTreasurerId())) {
            throw new ConflictException("GROUP_FUND_TREASURER_INACTIVE",
                    "The Treasurer's account is deactivated. Ask the owner or an admin to choose a new Treasurer.", null);
        }
        Instant now = Instant.now();
        GroupFundTask saved = taskRepository.saveAndFlush(GroupFundTask.builder()
                .groupId(groupId).kind(GroupFundTaskKind.OUT)
                .authorId(callerId).assigneeId(fund.getTreasurerId())
                .amount(request.getAmount()).message(clean(request.getMessage()))
                .deadline(resolveDeadline(request.getDeadline(), now))
                .status(GroupFundTaskStatus.OPEN).build());
        publish(GroupFundEventTypes.TASK_ASSIGNED, saved, callerId);
        log.info("Group {} fund: member {} asked the fund for {}", groupId, callerId, request.getAmount());
        return toResponses(List.of(saved), callerId).get(0);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse createContribution(Long groupId, UUID callerId, CreateGroupFundContributionRequest request) {
        GroupFund fund = requireEnabledFundForMember(groupId, callerId);
        // a contribution to a deactivated Treasurer would reach nobody: a new interaction, so refuse it
        if (!userService.getActiveUserIds(List.of(fund.getTreasurerId())).contains(fund.getTreasurerId())) {
            throw new ConflictException("GROUP_FUND_TREASURER_INACTIVE",
                    "The Treasurer's account is deactivated. Ask the owner or an admin to choose a new Treasurer.", null);
        }
        // the member says "I paid": created DONE, no deadline, waiting for the Treasurer (the assignee) to verify or decline it
        GroupFundTask saved = taskRepository.saveAndFlush(GroupFundTask.builder()
                .groupId(groupId).kind(GroupFundTaskKind.CONTRIBUTION)
                .authorId(callerId).assigneeId(fund.getTreasurerId())
                .amount(request.getAmount()).message(clean(request.getMessage()))
                .status(GroupFundTaskStatus.DONE).authorAction(GroupFundTaskRules.ACT_DONE).build());
        publish(GroupFundEventTypes.TASK_ASSIGNED, saved, callerId);
        log.info("Group {} fund: member {} made a contribution of {}", groupId, callerId, request.getAmount());
        return toResponses(List.of(saved), callerId).get(0);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse createExpense(Long groupId, UUID callerId, CreateGroupFundExpenseRequest request) {
        GroupFund fund = requireEnabledFundForMember(groupId, callerId);
        requireTreasurer(fund, callerId);
        String message = clean(request.getMessage());
        if (message == null) {
            throw new BadRequestException("GROUP_FUND_MESSAGE_REQUIRED", "A direct expense needs a message", null);
        }
        Instant now = Instant.now();
        GroupFundTask saved = taskRepository.saveAndFlush(GroupFundTask.builder()
                .groupId(groupId).kind(GroupFundTaskKind.OUT).authorId(callerId)
                .amount(request.getAmount()).message(message)
                .status(GroupFundTaskStatus.VERIFIED).authorAction(GroupFundTaskRules.ACT_VERIFIED)
                .direct(true).verifiedAt(now).build());
        moveBalance(groupId, -request.getAmount(), now);
        log.info("Group {} fund: Treasurer {} recorded a direct expense of {}", groupId, callerId, request.getAmount());
        return toResponses(List.of(saved), callerId).get(0);
    }

    // ------------------------------------------------------------ actions

    @Override
    @Transactional
    public GroupFundTaskResponse markDone(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request) {
        return assigneeAct(groupId, callerId, taskId, Action.DONE, GroupFundTaskStatus.DONE, GroupFundTaskRules.ACT_DONE, request);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse decline(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request) {
        return assigneeAct(groupId, callerId, taskId, Action.DECLINE, GroupFundTaskStatus.DECLINED, GroupFundTaskRules.ACT_DECLINED, request);
    }

    private GroupFundTaskResponse assigneeAct(Long groupId, UUID callerId, Long taskId, Action action,
                                              GroupFundTaskStatus toStatus, String storedAction, GroupFundTaskActionRequest request) {
        GroupFundTask task = loadForAction(groupId, callerId, taskId, action);
        int rows = taskRepository.assigneeAct(taskId, groupId, callerId, task.getStatus().name(), toStatus.name(), storedAction,
                comment(request), Instant.now());
        requireUpdated(rows);
        if (action == Action.DONE && GroupFundTaskRules.isSelfTask(task)) {
            // owner, 2026-12-12: the Treasurer marking their own task done has nobody to judge it, so DONE is DONE + VERIFY in one transaction
            Instant now = Instant.now();
            requireUpdated(taskRepository.verify(taskId, groupId, GroupFundTaskStatus.DONE.name(), task.getAmount(), task.getAssigneeId(), callerId,
                    GroupFundTaskRules.ACT_VERIFIED, null, now));
            moveBalance(groupId, GroupFundTaskRules.balanceDelta(task), now);
            log.info("Group {} fund task {}: self task done and verified by {}", groupId, taskId, callerId);
            return reload(taskId, callerId);
        }
        if (action == Action.DECLINE && GroupFundTaskRules.isSelfTask(task)) {
            // owner, 2026-12-12: declining one's own task is also accepting the decline: CANCELLED at once, no money moves
            requireUpdated(taskRepository.acceptDecline(taskId, groupId, callerId, null, Instant.now()));
            log.info("Group {} fund task {}: self task declined and cancelled by {}", groupId, taskId, callerId);
            return reload(taskId, callerId);
        }
        publish(action == Action.DONE ? GroupFundEventTypes.TASK_DONE : GroupFundEventTypes.TASK_DECLINED, task, callerId);
        log.info("Group {} fund task {}: {} by assignee {} ({} -> {})", groupId, taskId, action, callerId, task.getStatus(), toStatus);
        return reload(taskId, callerId);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse verify(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request) {
        GroupFundTask task = loadForAction(groupId, callerId, taskId, Action.VERIFY);
        Instant now = Instant.now();
        if (GroupFundTaskRules.verifyAcceptsDecline(task)) {
            // the author accepts the assignee's decline: the task ends CANCELLED and no money moves (owner, 2026-12-11)
            requireUpdated(taskRepository.acceptDecline(taskId, groupId, callerId, comment(request), now));
            publish(GroupFundEventTypes.TASK_CANCELLED, task, callerId);
            log.info("Group {} fund task {}: decline accepted by {} (CANCELLED, no money)", groupId, taskId, callerId);
            return reload(taskId, callerId);
        }
        long delta = GroupFundTaskRules.balanceDelta(task);
        int rows = GroupFundTaskRules.isContribution(task)
                ? taskRepository.verifyContribution(taskId, groupId, task.getAmount(), task.getAuthorId(), callerId, comment(request), now)
                : taskRepository.verify(taskId, groupId, task.getStatus().name(), task.getAmount(), task.getAssigneeId(), callerId,
                        GroupFundTaskRules.ACT_VERIFIED, comment(request), now);
        requireUpdated(rows);
        moveBalance(groupId, delta, now);
        publish(GroupFundEventTypes.TASK_VERIFIED, task, callerId);
        log.info("Group {} fund task {}: verified by {} from {} (balance delta {})", groupId, taskId, callerId, task.getStatus(), delta);
        return reload(taskId, callerId);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse reject(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request) {
        GroupFundTask task = loadForAction(groupId, callerId, taskId, Action.REJECT);
        GroupFundTaskStatus target = GroupFundTaskRules.rejectTarget(task);
        requireUpdated(taskRepository.reject(taskId, groupId, task.getStatus().name(), target.name(), callerId, comment(request), Instant.now()));
        publish(GroupFundEventTypes.TASK_REJECTED, task, callerId);
        log.info("Group {} fund task {}: rejected by {} (back to {} from {})", groupId, taskId, callerId, target, task.getStatus());
        return reload(taskId, callerId);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse cancel(Long groupId, UUID callerId, Long taskId, GroupFundTaskActionRequest request) {
        GroupFundTask task = loadForAction(groupId, callerId, taskId, Action.CANCEL);
        requireUpdated(taskRepository.cancel(taskId, groupId, task.getStatus().name(), callerId, comment(request), Instant.now()));
        publish(GroupFundEventTypes.TASK_CANCELLED, task, callerId);
        log.info("Group {} fund task {}: cancelled by {} (from {})", groupId, taskId, callerId, task.getStatus());
        return reload(taskId, callerId);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse remind(Long groupId, UUID callerId, Long taskId) {
        GroupFundTask task = loadForAction(groupId, callerId, taskId, Action.REMIND);
        // no state change: the reminder is the event itself (B31), checked like any other action above
        publish(GroupFundEventTypes.TASK_REMINDED, task, callerId);
        log.info("Group {} fund task {}: reminder by {} (status {})", groupId, taskId, callerId, task.getStatus());
        return toResponses(List.of(task), callerId).get(0);
    }

    @Override
    @Transactional
    public GroupFundTaskResponse update(Long groupId, UUID callerId, Long taskId, UpdateGroupFundTaskRequest request) {
        GroupFundTask task = loadForAction(groupId, callerId, taskId, Action.EDIT);
        Instant now = Instant.now();

        Long newAmount = request.getAmount() != null && request.getAmount() != task.getAmount() ? request.getAmount() : null;
        Instant newDeadline = request.getDeadline() != null && !request.getDeadline().equals(task.getDeadline()) ? request.getDeadline() : null;
        if (newDeadline != null && newDeadline.isBefore(now)) {
            throw new BadRequestException("GROUP_FUND_DEADLINE_IN_PAST", "The deadline is already past", null);
        }
        boolean setMessage = false;
        String newMessage = null;
        if (request.getMessage() != null) {
            newMessage = clean(request.getMessage());
            setMessage = !Objects.equals(newMessage, task.getMessage());
        }
        if (newAmount == null && newDeadline == null && !setMessage) {
            return toResponses(List.of(task), callerId).get(0); // nothing changes: no write
        }
        // owner, 2026-12-11: the amount and the message are what the assignee answers to, so they change only while the assignee has not
        // answered (a rejected task keeps that answer, so it stays locked); the deadline moves no money and may change in any non-final
        // status, without sending the task back to OPEN. A contribution has no deadline: a deadline in the request is ignored.
        if (GroupFundTaskRules.isContribution(task)) {
            newDeadline = null;
            if (newAmount == null && !setMessage) {
                return toResponses(List.of(task), callerId).get(0);
            }
        }
        boolean needFresh = newAmount != null || setMessage;
        if (needFresh && !GroupFundTaskRules.isFresh(task)) {
            throw new ConflictException("GROUP_FUND_TASK_EDIT_NOT_ALLOWED",
                    "The amount and the message can only be changed before the other person has answered", null);
        }
        requireUpdated(taskRepository.edit(taskId, groupId, task.getStatus().name(), callerId, newAmount, newDeadline,
                needFresh ? 1 : 0, setMessage ? 1 : 0, newMessage, now));
        log.info("Group {} fund task {}: edited by {} (amount {}, deadline {}, message {})",
                groupId, taskId, callerId, newAmount != null, newDeadline != null, setMessage);
        return reload(taskId, callerId);
    }

    // ------------------------------------------------------------ reads

    @Override
    @Transactional(readOnly = true)
    public Page<GroupFundTaskResponse> getTasks(Long groupId, UUID callerId, boolean asAssignee, Set<String> statuses, int page, int size) {
        requireEnabledFundForMember(groupId, callerId);
        Set<GroupFundTaskStatus> wanted = parseStatuses(statuses);
        PageRequest pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE));
        Page<GroupFundTask> result = asAssignee
                ? taskRepository.findAssignedTo(groupId, callerId, wanted, pageable)
                : taskRepository.findAuthoredBy(groupId, callerId, wanted, pageable);
        return new PageImpl<>(toResponses(result.getContent(), callerId), pageable, result.getTotalElements());
    }

    @Override
    @Transactional(readOnly = true)
    public Page<GroupFundHistoryEntryResponse> getHistory(Long groupId, UUID callerId, int page, int size) {
        requireEnabledFundForMember(groupId, callerId);
        PageRequest pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE));
        Page<GroupFundHistoryRow> rows = taskRepository.findHistory(groupId, pageable);
        Map<UUID, UserSummaryResponse> names = lookupNames(rows.getContent().stream()
                .flatMap(r -> Stream.of(r.authorId(), r.assigneeId())).toList());
        return rows.map(r -> GroupFundHistoryEntryResponse.builder()
                .id(r.id()).kind(r.kind().name()).amount(r.amount()).message(r.message())
                .authorId(r.authorId()).authorName(nameOf(names, r.authorId()))
                .assigneeId(r.assigneeId()).assigneeName(nameOf(names, r.assigneeId()))
                .direct(r.direct()).counted(true)
                .verifiedAt(r.verifiedAt()).build());
    }

    // ------------------------------------------------------------ helpers

    /** The group is active, the caller is a member and the fund is switched on; returns the fund. */
    private GroupFund requireEnabledFundForMember(Long groupId, UUID callerId) {
        requireActiveGroup(groupId);
        if (!memberRepository.existsByGroupIdAndUserId(groupId, callerId)) {
            throw new ForbiddenException("GROUP_MEMBER_REQUIRED", "Only group members can use the group fund", null);
        }
        return fundRepository.findByGroupId(groupId).filter(GroupFund::isEnabled)
                .orElseThrow(() -> new NotFoundException("GROUP_FUND_NOT_ENABLED", "The group fund is not enabled", null));
    }

    private void requireActiveGroup(Long groupId) {
        if (!groupRepository.existsByIdAndIsActiveTrue(groupId)) {
            throw new NotFoundException("GROUP_NOT_FOUND", "Group not found", null);
        }
    }

    private void requireTreasurer(GroupFund fund, UUID callerId) {
        if (!callerId.equals(fund.getTreasurerId())) {
            throw new ForbiddenException("GROUP_FUND_NOT_TREASURER", "Only the Treasurer can do this", null);
        }
    }

    /**
     * Loads a task for a single-item action, in the gate's order: group (404), task in this group (404), available (404, fund off),
     * visible (403, not author or assignee); then the action's own party (403) and status (409).
     */
    private GroupFundTask loadForAction(Long groupId, UUID callerId, Long taskId, Action action) {
        requireActiveGroup(groupId);
        GroupFundTask task = taskRepository.findByIdAndGroupId(taskId, groupId)
                .orElseThrow(() -> new NotFoundException("GROUP_FUND_TASK_NOT_FOUND", "Task not found", null));
        gate.require(task, callerId, "GROUP_FUND_NOT_ENABLED", "The group fund is not enabled",
                "GROUP_FUND_TASK_FORBIDDEN", "This task is visible only to its author and assignee");
        if (action == Action.REMIND && !GroupFundTaskRules.statusAllows(Action.REMIND, task)) {
            throw new ConflictException("GROUP_FUND_REMIND_NOT_ALLOWED", "This task cannot be reminded now", null);
        }
        if (!GroupFundTaskRules.partyMayAttempt(action, task, callerId)) {
            throw new ForbiddenException("GROUP_FUND_TASK_ACTION_FORBIDDEN", "You cannot do this on this task", null);
        }
        if (!GroupFundTaskRules.statusAllows(action, task)) {
            throw new ConflictException("GROUP_FUND_TASK_STATE_CHANGED", "The task is no longer in a state that allows this", null);
        }
        return task;
    }

    /**
     * B31: writes the task step's outbox event in the caller's transaction. The recipient is the other party of the task at this moment
     * (the assignee when the author acts, the author when the assignee acts); nothing is written for a self task, a direct expense (no
     * assignee) or any case where the recipient would be the actor.
     */
    private void publish(String eventType, GroupFundTask task, UUID actorId) {
        UUID recipient = actorId.equals(task.getAuthorId()) ? task.getAssigneeId() : task.getAuthorId();
        if (recipient == null || recipient.equals(actorId)) {
            return;
        }
        outbox.record(eventType, GroupFundTaskEvent.builder()
                .groupId(task.getGroupId()).taskId(task.getId()).actorId(actorId).recipientUserId(recipient)
                .kind(task.getKind().name()).amount(task.getAmount()).build());
    }

    private void requireUpdated(int rows) {
        if (rows == 0) {
            throw new ConflictException("GROUP_FUND_TASK_STATE_CHANGED", "The task was changed by someone else. Reload and try again.", null);
        }
    }

    /** One atomic SQL update of the stored balance; 0 rows means the fund was switched off meanwhile, and the whole transaction rolls back. */
    private void moveBalance(Long groupId, long delta, Instant now) {
        if (fundRepository.addToBalance(groupId, delta, now) == 0) {
            throw new NotFoundException("GROUP_FUND_NOT_ENABLED", "The group fund is not enabled", null);
        }
    }

    private void requireValidAssignees(Long groupId, List<UUID> assigneeIds) {
        Set<UUID> distinct = new LinkedHashSet<>(assigneeIds);
        Set<UUID> invalid = new LinkedHashSet<>();
        if (distinct.size() != assigneeIds.size()) {
            Set<UUID> seen = new HashSet<>();
            for (UUID id : assigneeIds) {
                if (!seen.add(id)) {
                    invalid.add(id);
                }
            }
        }
        Set<UUID> members = new HashSet<>(memberRepository.findMemberUserIds(groupId, distinct));
        Set<UUID> active = userService.getActiveUserIds(distinct);
        for (UUID id : distinct) {
            if (!members.contains(id) || !active.contains(id)) {
                invalid.add(id);
            }
        }
        if (!invalid.isEmpty()) {
            throw new BadRequestException("GROUP_FUND_ASSIGNEE_INVALID",
                    "Every assignee must be a different, active member of the group",
                    Map.of("userIds", invalid.stream().map(UUID::toString).toList()));
        }
    }

    private Instant resolveDeadline(Instant requested, Instant now) {
        if (requested == null) {
            return GroupFundTaskRules.defaultDeadline(now);
        }
        if (requested.isBefore(now)) {
            throw new BadRequestException("GROUP_FUND_DEADLINE_IN_PAST", "The deadline is already past", null);
        }
        return requested;
    }

    private Set<GroupFundTaskStatus> parseStatuses(Set<String> statuses) {
        if (statuses == null || statuses.isEmpty()) {
            return DEFAULT_LIST_STATUSES;
        }
        Set<GroupFundTaskStatus> parsed = EnumSet.noneOf(GroupFundTaskStatus.class);
        for (String s : statuses) {
            try {
                parsed.add(GroupFundTaskStatus.valueOf(s.trim().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException e) {
                throw new BadRequestException("GROUP_FUND_FILTER_INVALID", "Unknown task status: " + s, null);
            }
        }
        return parsed;
    }

    private GroupFundTaskResponse reload(Long taskId, UUID callerId) {
        GroupFundTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> new NotFoundException("GROUP_FUND_TASK_NOT_FOUND", "Task not found", null));
        return toResponses(List.of(task), callerId).get(0);
    }

    private static String comment(GroupFundTaskActionRequest request) {
        return request == null ? null : clean(request.getComment());
    }

    /** Trimmed text, or null when blank. */
    private static String clean(String text) {
        if (text == null) {
            return null;
        }
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** One batch name lookup for the whole page (display lookup: a deactivated person keeps a real name), then one response per task. */
    private List<GroupFundTaskResponse> toResponses(List<GroupFundTask> tasks, UUID callerId) {
        List<UUID> ids = new ArrayList<>();
        for (GroupFundTask t : tasks) {
            ids.add(t.getAuthorId());
            ids.add(t.getAssigneeId());
        }
        Map<UUID, UserSummaryResponse> names = lookupNames(ids);
        List<GroupFundTaskResponse> responses = new ArrayList<>();
        for (GroupFundTask t : tasks) {
            responses.add(GroupFundTaskResponse.builder()
                    .id(t.getId()).kind(t.getKind().name()).status(t.getStatus().name())
                    .amount(t.getAmount()).message(t.getMessage()).deadline(t.getDeadline())
                    .authorId(t.getAuthorId()).authorName(nameOf(names, t.getAuthorId()))
                    .assigneeId(t.getAssigneeId()).assigneeName(nameOf(names, t.getAssigneeId()))
                    .authorAction(t.getAuthorAction()).authorComment(t.getAuthorComment())
                    .assigneeAction(t.getAssigneeAction()).assigneeComment(t.getAssigneeComment())
                    .direct(t.isDirect()).verifiedAt(t.getVerifiedAt())
                    .createdAt(t.getCreatedAt()).updatedAt(t.getUpdatedAt())
                    .actions(GroupFundTaskRules.allowedActions(t, callerId).stream().map(Enum::name).toList())
                    .build());
        }
        return responses;
    }

    private Map<UUID, UserSummaryResponse> lookupNames(List<UUID> ids) {
        List<UUID> distinct = ids.stream().filter(Objects::nonNull).distinct().toList();
        return distinct.isEmpty() ? Map.of() : userService.getUserSummariesByIds(distinct);
    }

    private static String nameOf(Map<UUID, UserSummaryResponse> names, UUID id) {
        UserSummaryResponse user = id == null ? null : names.get(id);
        return user == null ? null : user.getFullName();
    }
}
