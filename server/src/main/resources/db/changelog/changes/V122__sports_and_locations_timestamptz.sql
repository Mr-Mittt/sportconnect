-- C13 slice 7: the last zone-less application times are instants (timestamptz): sports, facility types, sport profiles and locations.
--
-- Same rule as V117 to V121: these columns held UTC wall-clock time (the server's JVM and its JDBC session run in UTC), so each value is
-- read as UTC: `col AT TIME ZONE 'UTC'`, independent of the session's TimeZone setting. Rows written on a developer machine whose JVM was
-- not UTC before the 2026-09-23 JDBC time zone fix may stay hours off; production's are UTC (owner's decision, 2026-12-03, C13 ticket).
--
-- With this migration no application table has a `timestamp without time zone` column left (only Liquibase's own `databasechangelog*`).
-- One transaction; one ALTER TABLE per table; the CURRENT_TIMESTAMP defaults survive. The update_sports_updated_at and
-- update_user_sport_profiles_updated_at triggers assign CURRENT_TIMESTAMP, which is a timestamptz.

ALTER TABLE sports
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE facility_types
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';

ALTER TABLE user_sport_profiles
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE locations
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC',
    ALTER COLUMN updated_at TYPE timestamptz USING updated_at AT TIME ZONE 'UTC';

ALTER TABLE user_favorite_locations
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE 'UTC';
