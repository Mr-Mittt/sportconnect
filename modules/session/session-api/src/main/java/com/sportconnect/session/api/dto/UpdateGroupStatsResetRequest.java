package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;

/**
 * SESSION-105 — {@code PUT /api/sessions/group/{groupId}/stats-reset}. {@code resetDate} is a calendar date in the group's timezone: today at
 * the latest, not before the day the group was created. {@code null} clears the reset (the board is the all-time board again).
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateGroupStatsResetRequest {
    private LocalDate resetDate;
}
