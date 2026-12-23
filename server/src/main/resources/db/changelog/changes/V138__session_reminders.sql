-- SESSION-110: a player's reminders for a future session: one sport, one place (a saved venue, or the player's profile region read at
-- match time), one local date and a time rule (a window, before a time, or after a time). Written by the player (create, delete), read by
-- the owner's list and, from SESSION-111, by the matcher by sport and date. No status: a row that exists is active; it lapses by date and
-- the daily prune job deletes it. user_id, sport_id and location_id are plain ids, no foreign keys (other domains).
CREATE TABLE session_reminders (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    area_type VARCHAR(20) NOT NULL,
    location_id BIGINT,
    remind_date DATE NOT NULL,
    time_mode VARCHAR(10) NOT NULL,
    time_from TIME,
    time_to TIME,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_session_reminders_area CHECK (
        (area_type = 'LOCATION' AND location_id IS NOT NULL)
        OR (area_type = 'PROFILE_REGION' AND location_id IS NULL)),
    CONSTRAINT chk_session_reminders_time CHECK (
        (time_mode = 'WINDOW' AND time_from IS NOT NULL AND time_to IS NOT NULL AND time_from < time_to)
        OR (time_mode = 'BEFORE' AND time_from IS NULL AND time_to IS NOT NULL)
        OR (time_mode = 'AFTER' AND time_from IS NOT NULL AND time_to IS NULL))
);

CREATE INDEX idx_session_reminders_match ON session_reminders (sport_id, remind_date);
CREATE INDEX idx_session_reminders_user ON session_reminders (user_id, remind_date);
