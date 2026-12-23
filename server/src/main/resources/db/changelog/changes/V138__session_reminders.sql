-- SESSION-110: a player's reminders for a future session: one sport, one place (a saved venue, or the player's profile region read at
-- match time) and a time range stored as two instants, the same kind of value as a session's start and end, plus the IANA zone it was
-- set in (the venue's, or the player's). time_mode says which side of a session the range bounds (SESSION-111): WINDOW is two
-- instants from the player, BEFORE runs from the creation time to the player's instant, AFTER from the player's instant to the start
-- of the next local day in zone_id (the server fills the open end). A reminder is active while to_at is in the future; the daily prune
-- job deletes the lapsed ones of the app zone only (zone_id, to_at). Written by the player (create, delete), read by the owner's list
-- and by the matcher by sport and to_at. No status. user_id, sport_id and location_id are plain ids, no foreign keys (other domains).
CREATE TABLE session_reminders (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    area_type VARCHAR(20) NOT NULL,
    location_id BIGINT,
    time_mode VARCHAR(10) NOT NULL,
    zone_id VARCHAR(64) NOT NULL,
    from_at TIMESTAMP WITH TIME ZONE NOT NULL,
    to_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_session_reminders_area CHECK (
        (area_type = 'LOCATION' AND location_id IS NOT NULL)
        OR (area_type = 'PROFILE_REGION' AND location_id IS NULL)),
    CONSTRAINT chk_session_reminders_mode CHECK (time_mode IN ('WINDOW', 'BEFORE', 'AFTER')),
    CONSTRAINT chk_session_reminders_range CHECK (from_at < to_at)
);

CREATE INDEX idx_session_reminders_match ON session_reminders (sport_id, to_at);
CREATE INDEX idx_session_reminders_user ON session_reminders (user_id, to_at);
CREATE INDEX idx_session_reminders_prune ON session_reminders (zone_id, to_at);
