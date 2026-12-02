-- SESSION-91: a session of an AUTO season can be unlinked, and linked again.
--
-- An AUTO season counts by range (every COMPLETED session of the group whose end time lies in [start_at, end_at)) and writes no row for a
-- session that counts. A session the owner takes out gets an UNLINKED row here (the owner's decision, with who and when in linked_by and
-- linked_at); linking it again deletes that row. A MANUAL season keeps its links as before: a row is a link, an unlink deletes it.
--
--   state  LINKED    a session of a MANUAL season counts (the only state a MANUAL season holds, and what every row written before this
--                    migration is: they are all MANUAL links, so the default is exactly right).
--          UNLINKED  a session of an AUTO season that does not count (the only state an AUTO season holds).
--
-- The state follows the season's mode; it stays a column so that a row says what it is and every reader has to look at it, instead of
-- a row meaning one thing in one mode and another in the other.
ALTER TABLE group_season_sessions ADD COLUMN state VARCHAR(10) NOT NULL DEFAULT 'LINKED';
ALTER TABLE group_season_sessions ADD CONSTRAINT chk_group_season_sessions_state CHECK (state IN ('LINKED', 'UNLINKED'));
