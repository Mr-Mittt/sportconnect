package com.sportconnect.group.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.group.api.dto.CreateGroupFundContributionRequest;
import com.sportconnect.group.api.dto.CreateGroupFundExpenseRequest;
import com.sportconnect.group.api.dto.CreateGroupFundInflowRequest;
import com.sportconnect.group.api.dto.CreateGroupFundOutflowRequest;
import com.sportconnect.group.api.dto.GroupFundHistoryEntryResponse;
import com.sportconnect.group.api.dto.GroupFundTaskActionRequest;
import com.sportconnect.group.api.dto.GroupFundTaskResponse;
import com.sportconnect.group.api.dto.UpdateGroupFundTaskRequest;
import com.sportconnect.group.api.service.GroupFundTaskService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;

/**
 * B30: the group fund's tasks and history. An inactive group is a 404 and a disabled fund a 404 {@code GROUP_FUND_NOT_ENABLED}
 * before any permission check. A task is visible only to its author and assignee. Error codes are registered in
 * {@code documentation/md/ERROR_CODES.md}; a transition lost to a concurrent change is {@code 409 GROUP_FUND_TASK_STATE_CHANGED}.
 */
@RestController
@RequestMapping("/api/groups/{groupId}/fund")
@RequiredArgsConstructor
@Tag(name = "Group fund tasks", description = "InFlows, OutFlow requests, direct expenses, their actions, the caller's lists and the history.")
public class GroupFundTaskController {

    private final GroupFundTaskService taskService;

    @Operation(summary = "Create InFlow tasks", description = "Treasurer only: one OPEN task per assignee (an active member, the Treasurer included). Deadline defaults to the end of the month in Asia/Ho_Chi_Minh; a past deadline is refused.")
    @PostMapping("/inflows")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<GroupFundTaskResponse>>> createInflows(
            @PathVariable Long groupId, Authentication authentication, @Valid @RequestBody CreateGroupFundInflowRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("InFlow tasks created",
                taskService.createInflows(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Ask the fund for money", description = "Any member. The assignee is the Treasurer. Refused while the Treasurer is deactivated.")
    @PostMapping("/outflows")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> createOutflow(
            @PathVariable Long groupId, Authentication authentication, @Valid @RequestBody CreateGroupFundOutflowRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Request created",
                taskService.createOutflow(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Make a contribution", description = "Any member: \"I paid\". Created DONE with the Treasurer as the assignee, who verifies it (money in) or declines it. Refused while the Treasurer is deactivated.")
    @PostMapping("/contributions")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> createContribution(
            @PathVariable Long groupId, Authentication authentication, @Valid @RequestBody CreateGroupFundContributionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Contribution created",
                taskService.createContribution(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Record a direct expense", description = "Treasurer only. Verified on creation; a message is required; the balance drops by the amount.")
    @PostMapping("/expenses")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> createExpense(
            @PathVariable Long groupId, Authentication authentication, @Valid @RequestBody CreateGroupFundExpenseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Expense recorded",
                taskService.createExpense(groupId, SecurityUtils.extractUserId(authentication), request)));
    }

    @Operation(summary = "Mark a task done", description = "The assignee, while OPEN. The body is optional.")
    @PostMapping("/tasks/{taskId}/done")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> markDone(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication,
            @Valid @RequestBody(required = false) GroupFundTaskActionRequest request) {
        return ok(taskService.markDone(groupId, SecurityUtils.extractUserId(authentication), taskId, request));
    }

    @Operation(summary = "Decline a task", description = "The assignee, while OPEN.")
    @PostMapping("/tasks/{taskId}/decline")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> decline(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication,
            @Valid @RequestBody(required = false) GroupFundTaskActionRequest request) {
        return ok(taskService.decline(groupId, SecurityUtils.extractUserId(authentication), taskId, request));
    }

    @Operation(summary = "Verify a task", description = "The author, from DONE or DECLINED (no money), or straight from OPEN for an InFlow or a task whose author is also its assignee. Moves the balance in the same transaction.")
    @PostMapping("/tasks/{taskId}/verify")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> verify(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication,
            @Valid @RequestBody(required = false) GroupFundTaskActionRequest request) {
        return ok(taskService.verify(groupId, SecurityUtils.extractUserId(authentication), taskId, request));
    }

    @Operation(summary = "Reject a task", description = "The author, from DONE or DECLINED back to OPEN. The assignee's last action stays.")
    @PostMapping("/tasks/{taskId}/reject")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> reject(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication,
            @Valid @RequestBody(required = false) GroupFundTaskActionRequest request) {
        return ok(taskService.reject(groupId, SecurityUtils.extractUserId(authentication), taskId, request));
    }

    @Operation(summary = "Cancel a task", description = "The author, from OPEN, DONE or DECLINED.")
    @PostMapping("/tasks/{taskId}/cancel")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> cancel(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication,
            @Valid @RequestBody(required = false) GroupFundTaskActionRequest request) {
        return ok(taskService.cancel(groupId, SecurityUtils.extractUserId(authentication), taskId, request));
    }

    @Operation(summary = "Remind the other party", description = "The author while OPEN, the assignee while DONE; not when author equals assignee. Checked and acknowledged only: the notification comes with B31.")
    @PostMapping("/tasks/{taskId}/remind")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> remind(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication) {
        return ok(taskService.remind(groupId, SecurityUtils.extractUserId(authentication), taskId));
    }

    @Operation(summary = "Edit a task", description = "The author. The amount and the message only while the task is OPEN (409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED otherwise); the deadline in any non-final status. The status never changes. A null field is left as it is.")
    @PutMapping("/tasks/{taskId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupFundTaskResponse>> update(
            @PathVariable Long groupId, @PathVariable Long taskId, Authentication authentication,
            @Valid @RequestBody UpdateGroupFundTaskRequest request) {
        return ok(taskService.update(groupId, SecurityUtils.extractUserId(authentication), taskId, request));
    }

    @Operation(summary = "The caller's tasks", description = "as=assignee (default) or as=author; status repeats (default OPEN and DONE); newest first; size at most 50.")
    @GetMapping("/tasks")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupFundTaskResponse>>> getTasks(
            @PathVariable Long groupId, Authentication authentication,
            @RequestParam(name = "as", defaultValue = "assignee") String as,
            @RequestParam(name = "status", required = false) Set<String> status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (!"assignee".equals(as) && !"author".equals(as)) {
            throw new BadRequestException("GROUP_FUND_FILTER_INVALID", "as must be assignee or author", null);
        }
        return ResponseEntity.ok(ApiResponse.success(taskService.getTasks(groupId, SecurityUtils.extractUserId(authentication),
                "assignee".equals(as), status, page, size)));
    }

    @Operation(summary = "The fund's history", description = "Verified entries, newest first, for any member; counted=false marks a declined task verified with no money; size at most 50.")
    @GetMapping("/history")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<GroupFundHistoryEntryResponse>>> getHistory(
            @PathVariable Long groupId, Authentication authentication,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.success(taskService.getHistory(groupId, SecurityUtils.extractUserId(authentication), page, size)));
    }

    private static ResponseEntity<ApiResponse<GroupFundTaskResponse>> ok(GroupFundTaskResponse task) {
        return ResponseEntity.ok(ApiResponse.success(task));
    }
}
