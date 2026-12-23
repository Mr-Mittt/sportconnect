package com.sportconnect.session.api.service;

import com.sportconnect.session.api.dto.CreateSessionReminderRequest;
import com.sportconnect.session.api.dto.SessionReminderResponse;

import java.util.List;
import java.util.UUID;

/**
 * SESSION-110 — a player's reminders for a future session (a sport, a place, a local date and a time rule). Matching a newly
 * scheduled session against them, and the notification, are SESSION-111.
 */
public interface SessionReminderService {

    /**
     * Creates a reminder for {@code userId}. Refused with a coded 400 when the time rule is malformed
     * ({@code SESSION_REMINDER_TIME_INVALID}), the date is already past for the caller
     * ({@code SESSION_REMINDER_DATE_PAST}), the caller has no active profile for the sport
     * ({@code SESSION_REMINDER_NO_SPORT_PROFILE}), a venue belongs to another sport ({@code SESSION_LOCATION_SPORT_MISMATCH}),
     * or a region reminder is asked for while the profile has no region ({@code SESSION_REMINDER_NO_REGION}); with a 409
     * {@code SESSION_REMINDER_LIMIT_REACHED} when the caller already has 10 active reminders. The limit is soft: two creates
     * at the same moment can reach 11.
     */
    SessionReminderResponse create(UUID userId, CreateSessionReminderRequest request);

    /** The caller's active reminders (date today or later, in the app's zone), soonest date first. */
    List<SessionReminderResponse> list(UUID userId);

    /** Deletes one of the caller's reminders. Another player's id, or an unknown one, is a 404 {@code SESSION_REMINDER_NOT_FOUND}. */
    void delete(UUID userId, Long reminderId);
}
