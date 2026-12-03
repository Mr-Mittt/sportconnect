-- C13 slice 4: the session times and the two outbox tables are instants (timestamptz), not zone-less local times.
--
-- Same rule as V117 and V118: these columns held UTC wall-clock time (the server's JVM and its JDBC session run in UTC), so each value is
-- read as UTC: `col AT TIME ZONE 'UTC'`, independent of the session's TimeZone setting. Rows written on a developer machine whose JVM was
-- not UTC before the 2026-09-23 JDBC time zone fix may stay hours off; production's are UTC (owner's decision, 2026-12-03, C13 ticket).
--
-- user_outbox_events is converted here, not with the users in a later slice: session_outbox_events and user_outbox_events both map the one
-- `common` base class OutboxEvent (and its OutboxRelay), whose three fields became Instants in this slice, so the two tables cannot differ.
-- The scheduled_start / scheduled_end_at and every other session time were already timestamptz.
--
-- One transaction (Postgres DDL is transactional); one ALTER TABLE per table. The CURRENT_TIMESTAMP defaults survive; the two partial
-- indexes idx_*_outbox_events_pending_created are rebuilt by the ALTER. No trigger and no check constraint touches these columns.

ALTER TABLE sessions
    ALTER COLUMN cancelled_at TYPE timestamptz USING cancelled_at AT TIME ZONE 'UTC',
    ALTER COLUMN created_at   TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at   TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE session_participants
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_session_generation_queue
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_session_recurrences
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_session_settings
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE session_outbox_events
    ALTER COLUMN created_at      TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN last_attempt_at TYPE timestamptz USING last_attempt_at AT TIME ZONE 'UTC',
    ALTER COLUMN sent_at         TYPE timestamptz USING sent_at AT TIME ZONE 'UTC';

ALTER TABLE user_outbox_events
    ALTER COLUMN created_at      TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN last_attempt_at TYPE timestamptz USING last_attempt_at AT TIME ZONE 'UTC',
    ALTER COLUMN sent_at         TYPE timestamptz USING sent_at AT TIME ZONE 'UTC';
