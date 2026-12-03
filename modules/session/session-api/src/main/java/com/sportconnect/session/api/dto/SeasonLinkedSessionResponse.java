package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * SESSION-55: a session linked to a MANUAL season. SESSION-91: also a session an AUTO season does not count (the owner unlinked it): the list of a
 * season answers the sessions of its own kind, {@code LINKED} for MANUAL and {@code UNLINKED} for AUTO.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SeasonLinkedSessionResponse {

    private Long sessionId;
    private String title;
    private Instant scheduledStart;
    /** The end time the season's window is read against: {@code scheduledEndAt}, or the start for a session that has none. */
    private Instant scheduledEndAt;
    private SessionStatus status;
    /** Whether the season has counted this session (it is in the season's ledger); a linked session that was cancelled, or is not completed yet, is not counted. */
    private boolean counted;
}
