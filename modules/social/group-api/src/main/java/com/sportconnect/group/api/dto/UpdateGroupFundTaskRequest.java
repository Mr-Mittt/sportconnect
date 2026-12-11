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
 * B30: the author edits a task in any non-final status. A {@code null} field is left as it is; an empty {@code message} clears the
 * message. A new amount or deadline on a {@code DONE} or {@code DECLINED} task sends it back to {@code OPEN} and clears the assignee's
 * last action and comment; a message-only edit keeps the status.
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
