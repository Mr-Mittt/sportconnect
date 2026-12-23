package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/**
 * B29: a group fund's state for the caller. A group that never switched the fund on answers {@code enabled = false} with no
 * Treasurer and a balance of 0; the caller's own flags are always filled.
 *
 * <p>While the fund is disabled, a plain member gets only {@code enabled = false} and their flags: the Treasurer, the balances and
 * the currency are shown to the owner and admins only (a member never sees a disabled fund).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupFundStateResponse {
    /** The fund has been switched on at least once (a row exists), whatever its current switch. The first enable (owner or admin) needs a Treasurer. */
    private boolean setUp;
    private boolean enabled;
    private UUID treasurerId;
    private String treasurerName;
    private String currency;
    private Long openingBalance;
    private Long balance;
    /** The caller is the group's owner or an admin. */
    private boolean ownerOrAdmin;
    /** The caller is the fund's Treasurer. */
    private boolean treasurer;
    /**
     * B37: the Treasurer's payment details. Null when none are set, and for a plain member while the fund is disabled; the Treasurer
     * always gets them (so they can set them before the fund goes on), nothing else of a disabled fund.
     */
    private GroupFundPaymentInfoResponse paymentInfo;
}
