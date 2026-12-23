package com.sportconnect.session.api.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalTime;

/**
 * SESSION-110 — a new session reminder. {@code date} and the times are local wall-clock values, read in the zone of the session's
 * location when a session is matched (SESSION-111). {@code locationId} is required for {@code LOCATION} and must be absent for
 * {@code PROFILE_REGION}. {@code WINDOW} needs both times with {@code timeFrom} before {@code timeTo}; {@code BEFORE} needs only
 * {@code timeTo}; {@code AFTER} only {@code timeFrom}.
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

    @NotNull(message = "date is required")
    private LocalDate date;

    @NotNull(message = "timeMode is required")
    private ReminderTimeMode timeMode;

    private LocalTime timeFrom;

    private LocalTime timeTo;

    /** IANA zone of the player, used only to refuse a date that is already past where they are; omitted means the app's zone. */
    private String viewerZoneId;
}
