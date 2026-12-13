package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupFundTaskKind;

import java.time.Instant;
import java.util.UUID;

/** B30: the columns of one verified entry the history shows (a projection: no comments, no status, nothing the list does not use). */
public record GroupFundHistoryRow(Long id, GroupFundTaskKind kind, long amount, String message, UUID authorId, UUID assigneeId,
                                  String authorAction, boolean direct, Instant verifiedAt) {
}
