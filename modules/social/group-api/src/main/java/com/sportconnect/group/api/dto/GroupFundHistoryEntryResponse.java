package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

/**
 * B30: one verified entry of the fund's history, visible to every member. {@code kind} {@code IN} adds {@code amount} to the balance,
 * {@code OUT} subtracts it; {@code counted = false} marks a declined task the author verified with no money moved. {@code assigneeId}
 * is null for a direct expense.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupFundHistoryEntryResponse {
    private Long id;
    private String kind;
    private long amount;
    private String message;
    private UUID authorId;
    private String authorName;
    private UUID assigneeId;
    private String assigneeName;
    private boolean direct;
    private boolean counted;
    private Instant verifiedAt;
}
