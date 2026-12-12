package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * CLIENT-GROUP-FUND-2: a member says they paid money into the fund. The task is created {@code DONE}, the Treasurer is the assignee and
 * verifies or declines it, so there is no assignee and no deadline in the request.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateGroupFundContributionRequest {
    @NotNull
    @Min(1)
    @Max(1_000_000_000_000L)
    private Long amount;
    @Size(max = 500)
    private String message;
}
