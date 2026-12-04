-- C13 slice 3: the notification times are instants (timestamptz), not zone-less local times.
--
-- Same rule as V117: the three columns held UTC wall-clock time (the server's JVM and its JDBC session run in UTC), so each value is read
-- as UTC: `col AT TIME ZONE 'UTC'`, independent of the session's TimeZone setting. Rows written on a developer machine whose JVM was not
-- UTC before the 2026-09-23 JDBC time zone fix may stay hours off; production's are UTC (owner's decision, 2026-12-03, in the C13 ticket).
-- One transaction (Postgres DDL is transactional); the CURRENT_TIMESTAMP default and idx_notifications_recipient_updated survive
-- (the index is rebuilt by the ALTER). notifications.updated_at has no default and no trigger: the entity sets it.

ALTER TABLE notifications
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE processed_messages
    ALTER COLUMN processed_at TYPE timestamptz USING processed_at AT TIME ZONE 'UTC';
