package com.sportconnect.session.api.dto;

import java.time.LocalDate;

/**
 * SESSION-105 — a group's leaderboard reset after a change request, or as the settings read reports it.
 *
 * @param resetDate  the reset date the board and statistics currently reflect (in the group's timezone), {@code null} when there is none
 * @param targetDate the date being applied while {@code resetState} is {@code PENDING} or {@code FAILED}; {@code null} when none, or when
 *                   the reset is being cleared
 * @param resetState {@code READY}, {@code PENDING} (a recount is running: the group's member statistics and leaderboard answer with no
 *                   data) or {@code FAILED} (the recount gave up; it is retried by the next request)
 */
public record GroupStatsResetResponse(Long groupId, LocalDate resetDate, LocalDate targetDate, String resetState) {
}
