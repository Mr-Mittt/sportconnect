package com.sportconnect.session.api.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * SESSION-110 (reworked 2026-12-23) — a new session reminder: a sport, a place and a time range of instants, the same kind of
 * value as a session's start and end, plus the IANA {@code zoneId} the player set it in (the venue's zone for a venue reminder,
 * the player's own for a region one). What the player gives depends on {@code timeMode}, and the server fills the open end:
 * {@code WINDOW} sends {@code fromAt} and {@code toAt} (from before to, at most 25 hours); {@code BEFORE} sends only {@code toAt}
 * (the range runs from the moment of creation, at most 90 days ahead); {@code AFTER} sends only {@code fromAt} (the range runs
 * to the start of the next local day in {@code zoneId}). {@code locationId} is required for {@code LOCATION} and must be absent
 * for {@code PROFILE_REGION}. The range must not have ended already.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateSessionReminderRequest {

    @NotNull(message = "sportId is required")
    private Long sportId;

    @NotNull(message = "areaType is required")
    private ReminderAreaType areaType;

    private Long locationId;

    @NotNull(message = "timeMode is required")
    private ReminderTimeMode timeMode;

    @NotNull(message = "zoneId is required")
    private String zoneId;

    /** Required for WINDOW and AFTER, must be absent for BEFORE. */
    private Instant fromAt;

    /** Required for WINDOW and BEFORE, must be absent for AFTER. */
    private Instant toAt;
}
