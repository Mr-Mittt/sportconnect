-- C13 slice 2: the post and comment times are instants (timestamptz), not zone-less local times.
--
-- Every column below was `timestamp without time zone` and held UTC wall-clock time (the server's JVM and its JDBC session run in UTC),
-- so the conversion reads each value as UTC: `col AT TIME ZONE 'UTC'`. It does not depend on the session's TimeZone setting.
-- Rows written on a developer machine whose JVM was not UTC before the 2026-09-23 JDBC time zone fix may stay hours off; production has
-- run on a UTC JVM since go-live, so its rows are exact (owner's decision, 2026-12-03, in the C13 ticket).
--
-- One ALTER TABLE per table so each table is rewritten once. The CURRENT_TIMESTAMP / now() defaults and the update_*_updated_at triggers
-- already produce a timestamptz, so they keep working; the indexes on these columns are rebuilt by the ALTER itself.
-- A plain .sql file is one Liquibase changeset in one transaction (Postgres DDL is transactional): all tables convert or none does.

ALTER TABLE posts
    ALTER COLUMN created_at          TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at          TYPE timestamptz USING updated_at AT TIME ZONE 'UTC',
    ALTER COLUMN last_interaction_at TYPE timestamptz USING last_interaction_at AT TIME ZONE 'UTC',
    ALTER COLUMN broadcast_end_time  TYPE timestamptz USING broadcast_end_time AT TIME ZONE 'UTC';

ALTER TABLE comments
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE comment_likes
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE post_likes
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE post_media
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE post_hashtags
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE hashtags
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE post_reports
    ALTER COLUMN created_at  TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN reviewed_at TYPE timestamptz USING reviewed_at AT TIME ZONE 'UTC';

ALTER TABLE post_shares
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';
