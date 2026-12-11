package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/** B30: a member asks the fund for money. The assignee is always the Treasurer, so it is not part of the request. Same deadline rule as an InFlow. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateGroupFundOutflowRequest {
    @NotNull
    @Min(1)
    @Max(1_000_000_000_000L)
    private Long amount;
    @Size(max = 500)
    private String message;
    private Instant deadline;
}
