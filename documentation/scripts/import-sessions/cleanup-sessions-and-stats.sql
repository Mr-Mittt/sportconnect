-- Cleans up ALL sessions and everything derived from them, so a full import can start from scratch.
--
-- WHAT IT DELETES (whole database, every group and sport)
--   sessions and their data : sessions, session_participants, session_records,
--                             session_record_verifications, session_stats_jobs, session_outbox_events, the DONE rows of group_session_generation_queue
--   session posts           : the SESSION_POST post of every session and every SESSION_ANNOUNCEMENT post, with their
--                             comments, likes, media, hashtags, shares and reports (those cascade) and any group pin
--   statistics              : user_sport_stats (user stats), group_member_stats (group member stats, head to head included),
--                             leaderboard_entry (leaderboards), stat_board_runs, stat_board_changes (the leaderboard work queue)
--   season numbers          : season_member_stats, group_season_sessions; group_seasons.counted_sessions is reset
--
-- WHAT IT KEEPS (configuration)
--   sport_ranking_rules, sports (result_schema, statistics_enabled, ...), group_seasons (the seasons themselves),
--   group_session_settings, group_session_recurrences and their not-done generation queue rows, group_stats_reset (the reset
--   date), groups, group_members, users, locations. Recurrences keep generating new sessions as before.
--
-- NOT TOUCHED (check by hand if you use them): notifications / in-app rows that mention a deleted session, the chat service
-- database, and the Redis caches (documentation/md/REDIS_KEYS.md): restart the server or flush the stats caches afterwards.
--
-- HOW TO RUN: it is one transaction that is left open at the end and shows the counts. Read them, then run ROLLBACK; or COMMIT;
-- on its own (select the line and run it; in psql type it). Back up first (pg_dump). Stop the server while it runs (the stats jobs write to these
-- tables). Run against the dev database:
--   psql -h localhost -U <user> -d sportconnect_dev -f cleanup-sessions-and-stats.sql

BEGIN;

-- 1. The posts that belong to sessions, remembered before the sessions go.
CREATE TEMP TABLE session_post_ids ON COMMIT DROP AS
SELECT post_id AS id FROM sessions
UNION
SELECT id FROM posts WHERE source_session_id IS NOT NULL OR post_type IN ('SESSION_POST', 'SESSION_ANNOUNCEMENT');

-- 2. Statistics and leaderboards (derived data, rebuilt from the records by the stats jobs).
DELETE FROM user_sport_stats;
DELETE FROM group_member_stats;
DELETE FROM leaderboard_entry;
DELETE FROM stat_board_changes;
DELETE FROM stat_board_runs;
DELETE FROM session_stats_jobs;

-- 3. Season numbers built from sessions (the seasons stay).
DELETE FROM season_member_stats;
DELETE FROM group_season_sessions;
UPDATE group_seasons SET counted_sessions = '{}'::jsonb WHERE counted_sessions <> '{}'::jsonb;

-- 4. Sessions and their children (verifications cascade from records, participants from sessions).
DELETE FROM session_record_verifications;
DELETE FROM session_records;
DELETE FROM session_participants;
DELETE FROM session_outbox_events;
-- A DONE slot of the generation queue means "this occurrence was generated": the planner skips it without looking for the session, so
-- the regular sessions of those dates would never come back. PENDING / FAILED / IGNORED rows stay (the planner revives them).
DELETE FROM group_session_generation_queue WHERE status = 'DONE';
DELETE FROM sessions;

-- 5. The session posts (comments, likes, media, hashtags, shares and reports cascade; pins have no foreign key).
DELETE FROM group_pinned_posts WHERE post_id IN (SELECT id FROM session_post_ids);
DELETE FROM posts WHERE id IN (SELECT id FROM session_post_ids);

-- 6. What is left: every count below must be 0 (the ones after the blank line are kept on purpose).
SELECT 'sessions' AS t, count(*) FROM sessions
UNION ALL SELECT 'session_participants', count(*) FROM session_participants
UNION ALL SELECT 'session_records', count(*) FROM session_records
UNION ALL SELECT 'session posts', count(*) FROM posts WHERE post_type IN ('SESSION_POST', 'SESSION_ANNOUNCEMENT')
UNION ALL SELECT 'user_sport_stats', count(*) FROM user_sport_stats
UNION ALL SELECT 'group_member_stats', count(*) FROM group_member_stats
UNION ALL SELECT 'leaderboard_entry', count(*) FROM leaderboard_entry
UNION ALL SELECT 'stat_board_runs', count(*) FROM stat_board_runs
UNION ALL SELECT 'season_member_stats', count(*) FROM season_member_stats
UNION ALL SELECT 'kept: group_seasons', count(*) FROM group_seasons
UNION ALL SELECT 'kept: sport_ranking_rules', count(*) FROM sport_ranking_rules
UNION ALL SELECT 'kept: group_session_recurrences', count(*) FROM group_session_recurrences
UNION ALL SELECT 'kept: group_members', count(*) FROM group_members;

-- The transaction stays OPEN here on purpose (pgAdmin shows only the last statement's result, so the counts above must be last).
-- Read them, then run ONE of these on its own (select the line, F5):
--   ROLLBACK;   -- undo everything (also what happens if you just close the window)
--   COMMIT;     -- keep the deletes
