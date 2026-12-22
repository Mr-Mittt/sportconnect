# SESSION-108 · Elo rating for the region and country leaderboards, configurable per sport

**Status:** `TODO` (on hold: the owner wants to reconsider the idea before any planning continues)
**Type:** New feature (a new stat computed by a daily pass; touches the stats blobs, the ranking rules and the board builder)
**Depends on:** SESSION-53 (the stats engine), SESSION-54 (the boards). Touches SESSION-77 (rebuild) and SESSION-99 (re-open), both `TODO`.
**Filed:** 2026-12-22, from a `/feature` session that stopped in Phase 1 (clarify requirements). No codebase exploration beyond the notes below, no design, no plan.

## Owner's definition (verbatim, 2026-12-22)

> Support Elo system. For region and country leaderboard. Configurable per sport (enable, K, E, constant (usually is 400)). Yesterday point will be used to calculate for all today games, so today's game order doesn't matter.

## What we know today (read in the code, 2026-12-22)

- Region and country boards are rebuilt nightly by `LeaderboardRanker` from each player's `user_sport_stats.scopes` blob (a `REGION` entry and a `COUNTRY` entry per place). A board is `SINGLE` (one player; every ranking game counts, doubles included) or `PARTNER` (a pair). The order and the "must be listed" conditions come from `sport_ranking_rules` (`SortList`, `RequireList`, most specific of group, country, sport).
- Everything stored in a scope entry is a counter (sums and counts, one string by stat id, `StatsCounters`), so game order never matters today. **An Elo rating is not a sum: it depends on each game's opponents and their ratings on that day.** Nothing stored holds that: only `history` (the 500 newest pointers per player), `pairGames` (SESSION-107: 10 record ids per pair and region) and the record ids in each job row's `result.counted`.
- The engine counts a session 24 hours after it ends, so a game reaches the statistics later than the day it was played.
- A `REGION` or `COUNTRY` entry is written only for a ranking game (every named player confirmed) at a venue with that region or country.

## The owner's rule, as understood

Ratings are computed **per day**: every game of day D uses each player's rating as it stood at the end of day D-1 (the "yesterday point"). The changes from all of D's games are summed and applied together, so the order of games inside a day does not matter (and the result does not depend on the order the engine counted them).

## Questions put to the owner, answered by none yet (each with the recommended default)

1. **What "E" means.** Read as the **initial rating** (for example 1000); the expected score is computed from the two ratings and the constant 400. Is that right?
2. **Where the rating lives.** One Elo per player per region and one per player per country (the country computed from all the country's games, not an average of region ratings); a pair on the `PARTNER` board gets its own pair rating the same way. Recommended: yes.
3. **Doubles.** A team's rating is the average of its players' ratings and each player gets K x (S - E) against that team average. Alternative: a pair-only rating for doubles, and a `SINGLE` Elo that counts 1 v 1 games only.
4. **Which games count.** Only ranking games (`VERIFIED`) at a venue with that region or country, as the counters do; a win is 1, a draw 0.5, a loss 0; the score margin is ignored. Recommended: yes.
5. **Which day a game belongs to.** The local date (in the venue's timezone) of the session's end; a day is processed once it is closed and every one of its sessions is counted (a one to two day delay for Elo). Alternative, not recommended: a late-counted game joins the day it was counted, which makes the result depend on the engine's timing.
6. **Changing the config.** Changing K, E or the constant changes every past result (Elo depends on the whole history). Recommended: a change queues a full replay of that sport's games, day by day. Alternative: a change applies only from the next day.
7. **Where it shows.** Elo is a new stat usable as a sort key and in the `require` list (for example "Elo first, then wins"), shown on `SINGLE` and `PARTNER` boards. Config per sport only, set by an admin beside the ranking rules (no per-country or per-group override). Recommended: yes.
8. **Group, season and personal boards.** Out of scope: region and country leaderboards only.
9. **Old games.** The first run when Elo is switched on for a sport replays all existing ranking games from the job results' counted record ids (SESSION-77's rebuild is not built). Alternative: Elo starts from the day it is switched on.
10. **Deactivated players.** Their rating stays in use for their opponents' calculations; they are hidden on the board as today; no new interaction is possible for them.
11. **Proposed out of scope:** Elo for group, season and head-to-head views, a rating history chart, notifications, any client screen beyond showing the rating on the existing boards, a K that varies with games played.

## Design pointers to remember at pickup (not decisions)

- The design review of `/feature` Phase 3 applies in full: table or column (a rating per player and place is written by a daily pass and read by the board builder; a column or a blob key beside `counters` is the first thought, a separate table only if something queries it by id), what each status of a daily run means, the daily job's trigger, thread and retry clock (see `BACKGROUND_JOBS.md`), two runs at once (the nightly ranking pass and a replay), time identity (the day is a local date in the venue's timezone, so it survives DST), and what an operator sees when a day fails.
- A rating is path-dependent: a late game, a re-open (SESSION-99), a rebuild (SESSION-77) or a rule change all force a replay from the affected day. Whatever is built must say how a replay is triggered and bounded.
- The `RankingRules.requireCollected` check and the catalog's append-only stat ids (`StatsCatalog`, mirrored by the client's `record-ui-v1.json`) apply to a new stat; the client mirror and its en/vi labels are a client ticket to file when this is picked up.
- Consumer census still to do at pickup: `PlayerStatsDoc`, `PlayerEntries`, `BoardScanner`, `CountryMerge`, `SessionStatsProcessor`, `SportRankingRule` and its admin controller, `STATISTICS_JSONB_REFERENCE.md` and `StatsDocsSpec`, the client's stat catalog mirror.
- Notification use case: none identified.

## Next step

Owner to reconsider. Then resume `/feature` at Phase 1 with the answers above, and do Phase 2 (explore) before any design.
