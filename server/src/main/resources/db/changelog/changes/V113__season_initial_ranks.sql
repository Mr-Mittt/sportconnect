-- SESSION-55 slice 3: the ranks a season board starts from. When a season that inherits the group's leaderboard turns ONGOING, the rank of every player
-- and pair on the group's board at that moment is written here, once: {"SINGLE": {"<member number>": rank}, "PARTNER": {"<number>,<number>": rank}}.
-- The season board prints it as the third part of each leaf (subject~prevRank~initRank). NULL: the season does not inherit, or it has not started.
-- A column, not a table: written once, always read whole, never queried by a subject.
ALTER TABLE group_seasons ADD COLUMN init_ranks JSONB;
