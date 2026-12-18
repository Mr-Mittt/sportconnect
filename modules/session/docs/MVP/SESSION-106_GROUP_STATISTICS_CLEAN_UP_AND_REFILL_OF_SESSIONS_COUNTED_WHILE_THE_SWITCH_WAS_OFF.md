# SESSION-106 · Group statistics clean up and refill of sessions counted while the group's statistics switch was off

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** SESSION-105 (group leaderboard reset), SESSION-77 (rebuild the counters from the history)
**Filed:** 2026-12-18, owner decision during the SESSION-105 `/workon` design: the reset recount assumes every session counted before SESSION-105 was counted into the group's member rows. The engine counts a group session into `group_member_stats` only while the group's `statistics_enabled` switch is on at counting time, and the job result (`session_stats_jobs.result`) did not record whether the group rows received it, so for older sessions the recount cannot tell. SESSION-105 adds the marker (`g`, and the `sessions` players `p`) for sessions counted from then on.

## What it does (detail TBD at pickup)

Find the groups and sessions that were counted while the group's switch was off, refill the group member rows for those sessions (and `current_stats` when the group has a reset set), and clean up any numbers the SESSION-105 assumption left wrong (a game subtracted from `current` that all-time never held). Likely an ADMIN-only operation next to the SESSION-77 rebuild, safe to repeat, with a count of what changed. How to detect "switch was off at counting time" for sessions with no marker (the switch has no history today) is the first thing to decide.

**Out of scope:** the reset itself (SESSION-105); personal, region and country statistics (counted either way); seasons (counted whether or not the switch is on).

**Tests:** to be written at pickup.
