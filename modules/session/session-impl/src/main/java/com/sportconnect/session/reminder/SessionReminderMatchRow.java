package com.sportconnect.session.reminder;

import java.util.UUID;

/**
 * SESSION-111 — one player with at least one reminder that fits a session's sport, time and place: how many of those reminders
 * name this venue ({@code venueHits}) and how many name the player's profile region ({@code regionHits}). One row per player, so a
 * player with several matching reminders is notified once.
 */
public record SessionReminderMatchRow(UUID userId, Long venueHits, Long regionHits) {

    boolean matchesVenue() {
        return venueHits != null && venueHits > 0;
    }

    boolean matchesRegion() {
        return regionHits != null && regionHits > 0;
    }
}
