-- C13 slice 6: the user times are instants (timestamptz), not zone-less local times.
--
-- Same rule as V117 to V120: these columns held UTC wall-clock time (the server's JVM and its JDBC session run in UTC), so each value is
-- read as UTC: `col AT TIME ZONE 'UTC'`, independent of the session's TimeZone setting. Rows written on a developer machine whose JVM was
-- not UTC before the 2026-09-23 JDBC time zone fix may stay hours off; production's are UTC (owner's decision, 2026-12-03, C13 ticket).
-- user_outbox_events was converted with the session outbox in V119 (one shared base class).
--
-- social_accounts, user_sessions and user_blocks have no entity any more (the pre-Keycloak auth tables and the block list); they are
-- converted so that no zone-less application table is left behind. users.updated_at is kept current by the update_users_updated_at trigger
-- (it assigns CURRENT_TIMESTAMP, which is a timestamptz). One transaction; one ALTER TABLE per table; the defaults survive.

ALTER TABLE users
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN google_avatar_checked_at TYPE timestamptz USING google_avatar_checked_at AT TIME ZONE 'UTC',
    ALTER COLUMN last_login_at TYPE timestamptz USING last_login_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE friend_requests
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE friendships
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE user_blocks
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE user_preferences
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE social_accounts
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN expires_at TYPE timestamptz USING expires_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE user_sessions
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN expires_at TYPE timestamptz USING expires_at AT TIME ZONE 'UTC',
    ALTER COLUMN last_activity_at TYPE timestamptz USING last_activity_at AT TIME ZONE 'UTC';
