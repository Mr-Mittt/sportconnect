-- SESSION-87 (owner, 2026-12-03): the head-to-head is kept in each member's own row, not in one document per group.
--
-- group_member_stats.h2h / season_member_stats.h2h   one member's view: who they faced (opp) and, with each partner, the opposing pairs (pairs),
--                                                    all games of one or two players a side, whatever the sport's grouping (MemberH2hDoc). Written by the
--                                                    statistics job on the rows it already locks for the member's counters.
-- group_stats, season_stats                          held only the group-wide and season-wide head-to-head document (h2h, version, updated_at), which nothing
--                                                    reads: dropped. Nothing is deployed yet, so nothing is converted: the head-to-head counted so far is not
--                                                    carried over (the SESSION-77 rebuild would fill the member rows for past games).

ALTER TABLE group_member_stats ADD COLUMN h2h JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE season_member_stats ADD COLUMN h2h JSONB NOT NULL DEFAULT '{}'::jsonb;

DROP TABLE group_stats;
DROP TABLE season_stats;
