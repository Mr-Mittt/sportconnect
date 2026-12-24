package com.sportconnect.session.api.dto;

/**
 * SESSION-110 — how a session reminder reads the time of day on its date: {@code WINDOW} (start between {@code timeFrom} and
 * {@code timeTo}), {@code BEFORE} (start at or before {@code timeTo}) or {@code AFTER} (start at or after {@code timeFrom}).
 */
public enum ReminderTimeMode {
    WINDOW,
    BEFORE,
    AFTER
}
