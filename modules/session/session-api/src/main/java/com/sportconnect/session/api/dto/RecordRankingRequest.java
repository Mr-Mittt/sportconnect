package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * SESSION-88: the body of {@code POST /api/sessions/{id}/records/{recordId}/ranking-request}: the game as the proposer
 * sees it in the confirmation dialog (the players read-only, the score editable). The server checks it names the same players
 * on the same sides as the stored game and that its score is valid, then saves it and proposes it.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RecordRankingRequest {

    /** Every user named in {@link #data}; each must be a {@code JOINED} participant, as for a change set. */
    private List<UUID> playerIds;

    /** The record's payload as the proposer submits it. */
    private Map<String, Object> data;
}
