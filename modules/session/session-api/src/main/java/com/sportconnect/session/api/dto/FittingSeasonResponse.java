package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;

/**
 * SESSION-91: a season a session can be added to or taken out of right now, answered by {@code GET /api/sessions/{sessionId}/seasons/fitting}.
 * "Fitting" means the group's season whose window holds the session's end time and that can be edited (it is {@code ONGOING} or
 * {@code COMPLETED}); seasons of a group do not overlap, so there is at most one.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FittingSeasonResponse {

    private Long seasonId;
    private String name;
    private SeasonStatus status;
    private SeasonCollectionMode collectionMode;
    /** The season's first and last day, read in the group's timezone; {@code null} when the group has none. */
    private LocalDate startDate;
    private LocalDate endDate;
    private String timezone;
    /**
     * Whether the session counts for this season by the owner's decision: a MANUAL season has it linked, an AUTO season has not unlinked it. (It
     * still has to pass the counting gate, completed and ending in the window, to be counted.)
     */
    private boolean inSeason;
}
