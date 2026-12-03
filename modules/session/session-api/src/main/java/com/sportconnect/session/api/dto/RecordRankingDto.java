package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.UUID;

/**
 * SESSION-72: who asked for a record to be ranked and who has confirmed it, on {@link SessionRecordDto#getRanking()}. The status
 * itself is {@link SessionRecordDto#getStatus()} (SESSION-88 moved it out of this block).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RecordRankingDto {

    /** Who prepared or proposed it; {@code null} for a normal game that was never proposed. */
    private UUID requestedBy;

    /** The players who have confirmed the record's current content, in confirmation order; empty for a normal game. */
    private List<UUID> confirmedBy;
}
