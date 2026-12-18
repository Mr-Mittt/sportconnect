-- SESSION-105: a group's leaderboard reset from a past date.
-- group_member_stats.stats stays the all-time counters; current_stats holds the games of sessions that ended on or after the reset date
-- (null = no reset, or nothing counted since). reset_token stamps the member rows a recount has already handled, so a retried batch skips them.
ALTER TABLE group_member_stats ADD COLUMN current_stats JSONB;
ALTER TABLE group_member_stats ADD COLUMN reset_token BIGINT;

-- One row per group: the reset's applied date, the date being applied, and the recount's state machine. Made by the statistics engine the first
-- time it counts a session of the group (it is the row the engine share-locks and the reset request flips), so a group with no reset has a
-- READY row with applied_at null. No history: the group's system post is the audit trail.
CREATE TABLE group_stats_reset (
    group_id BIGINT PRIMARY KEY,
    applied_at TIMESTAMPTZ,
    target_at TIMESTAMPTZ,
    clearing BOOLEAN NOT NULL DEFAULT FALSE,
    rebuild BOOLEAN NOT NULL DEFAULT FALSE,
    state VARCHAR(10) NOT NULL DEFAULT 'READY',
    token BIGINT NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ,
    cursor_user UUID,
    last_error VARCHAR(500),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_group_stats_reset_due ON group_stats_reset (next_attempt_at) WHERE state <> 'READY';
-- state: READY (current_stats reflects applied_at), PENDING (a recount is queued or running), FAILED (it gave up for now; the tick still retries it
-- slowly). rebuild: recount every member's current from the job results instead of applying a delta (a re-pick after a failed run, whose base
-- is unknown). next_attempt_at doubles as the lease of the instance that runs the recount.
