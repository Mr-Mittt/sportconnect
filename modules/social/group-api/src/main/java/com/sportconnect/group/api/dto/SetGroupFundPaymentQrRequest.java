package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/** B37: a picture the Treasurer uploaded and confirmed with purpose {@code GROUP_FUND_QR}. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SetGroupFundPaymentQrRequest {
    @NotNull
    private UUID mediaId;
}
