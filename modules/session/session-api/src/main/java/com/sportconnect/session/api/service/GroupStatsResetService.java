package com.sportconnect.session.api.service;

import com.sportconnect.session.api.dto.GroupStatsResetResponse;

import java.time.LocalDate;
import java.util.UUID;

/**
 * SESSION-105 — a group's all-time leaderboard can restart from a chosen past date. The request only records the date and queues the recount;
 * the recount itself is a background job (a group can have thousands of games).
 */
public interface GroupStatsResetService {

    /**
     * Sets, changes or clears (a {@code null} date) the group's reset date.
     *
     * <p>Flow: the group is active (404 {@code GROUP_NOT_FOUND}), the caller is an active owner or admin (403), the group's sport has statistics on
     * and the group's own switch is on (409), the date is valid in the group's timezone (400 {@code SESSION_GROUP_RESET_DATE_INVALID}); then the
     * state flips to {@code PENDING} with a compare-and-set (409 {@code SESSION_GROUP_RESET_IN_PROGRESS} for the loser or while a reset runs),
     * a group post names who did it, and the recount is queued after the commit. Asking for the date the group already has changes nothing.
     */
    GroupStatsResetResponse requestReset(Long groupId, UUID callerId, LocalDate resetDate);

    /** The group's reset as the settings read reports it (a member's read; no gate here, the caller has passed the settings gate). */
    GroupStatsResetResponse getReset(Long groupId, UUID callerId);
}
