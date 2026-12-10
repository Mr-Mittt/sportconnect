package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/**
 * B29: switch the group fund on or off. {@code treasurerId} and {@code openingBalance} are read only on the <b>first</b> enable
 * (owner or admin); once the fund exists they are ignored, the Treasurer changes through {@link ChangeGroupFundTreasurerRequest}.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateGroupFundRequest {
    @NotNull
    private Boolean enabled;
    private UUID treasurerId;
    @Min(0)
    @Max(1_000_000_000_000L)
    private Long openingBalance;
}
