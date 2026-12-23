package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * B37: the Treasurer's text payment details; the request <b>replaces</b> all four (a missing or blank value empties that field). The
 * limits are checked by the service, not by annotations, so a too-long value answers the coded
 * {@code GROUP_FUND_PAYMENT_FIELD_TOO_LONG} with the field name and the limit. The QR picture has its own endpoint.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateGroupFundPaymentInfoRequest {
    /** At most 100 characters; line breaks become one space. */
    private String bankName;
    /** At most 50 characters; line breaks become one space. */
    private String accountNumber;
    /** At most 100 characters; line breaks become one space. */
    private String accountHolder;
    /** At most 500 characters; line breaks are kept. */
    private String note;
}
