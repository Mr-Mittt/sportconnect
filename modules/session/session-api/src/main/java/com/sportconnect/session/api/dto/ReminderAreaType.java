package com.sportconnect.session.api.dto;

/**
 * SESSION-110 — where a session reminder looks: one saved venue, or the player's own profile region (read from the profile at
 * match time, so it follows the player if the profile changes).
 */
public enum ReminderAreaType {
    LOCATION,
    PROFILE_REGION
}
