package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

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
    private ReminderTimeMode timeMode;
    private String zoneId;
    private Instant fromAt;
    private Instant toAt;
    private Instant createdAt;
}
