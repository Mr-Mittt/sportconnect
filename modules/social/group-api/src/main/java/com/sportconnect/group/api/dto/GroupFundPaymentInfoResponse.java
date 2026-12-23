package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

/**
 * B37: the group fund's payment details as a member reads them. Absent from the state (null) when no text and no picture is set.
 * {@code qrUrl} is a signed URL of the private picture and <b>expires</b> (the same text for an hour); every read resolves a fresh one.
 * {@code updatedById} / {@code updatedByName} say who set the details last: the client warns when that person is no longer the
 * Treasurer (the details stay when the Treasurer changes).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupFundPaymentInfoResponse {
    private String bankName;
    private String accountNumber;
    private String accountHolder;
    private String note;
    private String qrUrl;
    private UUID updatedById;
    private String updatedByName;
    private Instant updatedAt;
}
