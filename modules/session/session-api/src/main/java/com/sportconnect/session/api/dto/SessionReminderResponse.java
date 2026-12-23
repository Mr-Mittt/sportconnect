package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;

/** SESSION-110 — one of the caller's session reminders. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionReminderResponse {

    private Long id;
    private Long sportId;
    private ReminderAreaType areaType;
    private Long locationId;
    private LocalDate date;
    private ReminderTimeMode timeMode;
    private LocalTime timeFrom;
    private LocalTime timeTo;
    private Instant createdAt;
}
