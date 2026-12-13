package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * B30: the Treasurer asks one or several members for the same amount: one task per assignee. The Treasurer may be one of the
 * assignees (a task of their own, verified by hand). {@code deadline} defaults to the last instant of the current month in
 * {@code Asia/Ho_Chi_Minh}; a deadline already past is refused.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateGroupFundInflowRequest {
    @NotEmpty
    @Size(max = 500)
    private List<@NotNull UUID> assigneeIds;
    @NotNull
    @Min(1)
    @Max(1_000_000_000_000L)
    private Long amount;
    @Size(max = 500)
    private String message;
    private Instant deadline;
}
