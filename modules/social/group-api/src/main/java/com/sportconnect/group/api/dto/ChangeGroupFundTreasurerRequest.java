package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/** B29: the new Treasurer of a group fund (an active member of the group). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ChangeGroupFundTreasurerRequest {
    @NotNull
    private UUID treasurerId;
}
