-- C13 slice 5: the group times are instants (timestamptz), not zone-less local times.
--
-- Same rule as V117 to V119: these columns held UTC wall-clock time (the server's JVM and its JDBC session run in UTC), so each value is
-- read as UTC: `col AT TIME ZONE 'UTC'`, independent of the session's TimeZone setting. Rows written on a developer machine whose JVM was
-- not UTC before the 2026-09-23 JDBC time zone fix may stay hours off; production's are UTC (owner's decision, 2026-12-03, C13 ticket).
-- The group-session tables (recurrences, queue, settings) were converted with the sessions in V119.
--
-- One transaction (Postgres DDL is transactional); one ALTER TABLE per table. The CURRENT_TIMESTAMP / now() defaults survive, and the one
-- index that mentions these columns (idx_group_pinned_posts_group_id) is rebuilt by the ALTER. No trigger and no check constraint touches them.

ALTER TABLE groups
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_members
    ALTER COLUMN joined_at TYPE timestamptz USING joined_at AT TIME ZONE 'UTC';

ALTER TABLE group_roles
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE group_settings
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_invitations
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN reviewed_at TYPE timestamptz USING reviewed_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_invitation_inviters
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE group_join_requests
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN reviewed_at TYPE timestamptz USING reviewed_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE group_pinned_posts
    ALTER COLUMN pinned_at TYPE timestamptz USING pinned_at AT TIME ZONE 'UTC';
