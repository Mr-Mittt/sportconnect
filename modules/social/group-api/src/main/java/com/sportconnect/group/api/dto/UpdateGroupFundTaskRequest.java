package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * B30: the author edits a task. A {@code null} field is left as it is; an empty {@code message} clears the message. The amount and
 * the message change only while the task is {@code OPEN} (otherwise {@code 409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED}, owner 2026-12-11);
 * the deadline changes in any non-final status and never changes the status. Nothing sends a task back to {@code OPEN} but a reject.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateGroupFundTaskRequest {
    @Min(1)
    @Max(1_000_000_000_000L)
    private Long amount;
    @Size(max = 500)
    private String message;
    private Instant deadline;
}
