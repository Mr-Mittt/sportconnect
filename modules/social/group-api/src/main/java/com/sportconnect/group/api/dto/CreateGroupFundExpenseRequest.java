package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** B30: the Treasurer records a direct expense (verified on creation). A message is required (a blank one is the coded {@code GROUP_FUND_MESSAGE_REQUIRED}). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateGroupFundExpenseRequest {
    @NotNull
    @Min(1)
    @Max(1_000_000_000_000L)
    private Long amount;
    @Size(max = 500)
    private String message;
}
