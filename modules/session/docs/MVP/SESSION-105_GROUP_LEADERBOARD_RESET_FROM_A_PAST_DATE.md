# SESSION-105 · Group leaderboard reset from a past date

**Status:** `DONE` (2026-12-18, built on branch `feature/session-105-group-leaderboard-reset`, uncommitted)
**Type:** Enhancement
**Depends on:** SESSION-54 (group boards), SESSION-53 (statistics engine, done); coordinate with SESSION-77 (rebuild) and SESSION-94
**Filed:** 2026-12-18, owner request via `/ticket`: a group owner or admin wants to restart the group's all-time leaderboard from a chosen past date, without losing the all-time statistics and without touching seasons.

## What it does

A group owner or admin picks a reset date (today or earlier, never before the group was created). From then on the group's **all-time leaderboard** ranks members on the games of sessions that ended on or after that date only. Seasons keep their own boards and `initRank` untouched; region and country boards, personal statistics and every game and record are untouched. Nothing is deleted.

To make the board and the all-time numbers both possible, each group member's stats row (`group_member_stats`) is split into two nodes: **`previous`** (games of sessions ended before the reset date) and **`current`** (from the reset date on). The all-time statistics and head-to-head the client shows stay all-time (previous + current); the leaderboard builder ranks on `current` only. With no reset set there is no split to show: everything is `current`, the board is the true all-time board.

The date can be changed (re-pick) or cleared (back to true all-time). Confirming the action does not recount in the request: it records the new date, sets the group's member statistics and leaderboard to **`PENDING`** (a reset in progress), and queues the recount (from the job results and records, in the order the sessions ended, the same source SESSION-77 uses; a job rather than the request because a group can have thousands of games). A group system post names who did it and the date. When the recount finishes the state returns to `READY`, the board is marked dirty and rebuilt, and the post's text is not repeated. Exact storage (a `statsResetAt` on `group_session_settings`, a state column, the node layout and migration), how the recount avoids racing the statistics tick, whether the head-to-head is split too, and the retry and failure behavior of the recount (a failed recount stays `PENDING` or goes `FAILED`, and what retries it; a row in `BACKGROUND_JOBS.md`) are settled at pickup.

**Pending contract:** every read of the group's member statistics (list and one member's detail, SESSION-73) and of the group leaderboard (SESSION-54) carries a `resetState` field (`READY` | `PENDING`, plus `FAILED` if the recount can fail terminally). While `PENDING`, the read still answers (it returns the last consistent data, or an empty list, decided at pickup) so the client can show an "updating" notice instead of wrong numbers. A second reset, the manual board refresh and a re-pick are refused with a coded 409 `SESSION_GROUP_RESET_IN_PROGRESS` while `PENDING`.

**Who / entry point:** group owner or admin, on the group's session settings (`GET/PUT /api/sessions/group/{groupId}/settings` or a sibling call; decided at pickup). Members read the date with the settings and the board.

**Edge cases:**
- A deactivated caller is refused by the existing request gate, and the service checks the caller's active state itself.
- A non-owner/admin gets 403.
- A future date, or a date before the group's creation, gets a coded 400 (en/vi copy by the paired client ticket).
- A group whose sport has statistics off, or whose `statisticsEnabled` is off, refuses the reset (409, like SESSION-78).
- A request while `PENDING` gets `resetState: PENDING`, never a half-split row; a reset while the statistics tick or SESSION-54's job runs must not leave one either.
- A session counted later with an end before the date lands in `previous`, after it in `current`.
- A re-opened session (SESSION-99) subtracts from the node it was counted into.

**Consumer census at pickup:** the `group_member_stats` blob shape (SESSION-53, 73, 81, 87), the group member statistics read API (SESSION-73, gains `resetState`; additive), the board builder (SESSION-54, gains `resetState`; additive), the season `initRank` read of the group board (SESSION-55), SESSION-77's rebuild, and the client mirror (CLIENT-SESSION-82); each marked compatible / updated / deferred.

**Out of scope:** seasons; region and country boards; personal statistics; deleting games; the client picker, pending notice, label and copy (CLIENT-SESSION-82); notifying members (`documentation/md/NOTIFICATION_USE_CASES.md`, SESSION-105 entry).

**Tests:** Spock for the split, the recount and the pending state; an IT in `server/src/test/java/com/sportconnect/integration/` for the owner/admin gate, the date limits, the 409 while pending and the board ranking on `current` through the real pipeline; mutation check of each rule.

## Scope changes and pickup decisions (2026-12-18, owner, `/workon`)

- **Delta, storage:** `group_member_stats.stats` stays the all-time counters, untouched. A new `current` jsonb node holds the games of sessions ended on or after the reset date (empty when no reset). `previous` is not stored (all-time minus `current`, derived on read if ever needed). The engine adds every counted session to all-time and, when its end is on or after the reset date, to `current`. Replaces the ticket's "split into `previous` and `current`".
- **Delta, what the screens show:** with a reset set, the group's **statistics** (member list and detail, SESSION-73) and the **leaderboard** read `current`; the **head-to-head stays all-time**. With no reset, nothing changes.
- **While `PENDING`:** member statistics and leaderboard reads return `resetState: PENDING` and **no data**; the client (CLIENT-SESSION-82) shows "rebuilding, try again later". Replaces "last consistent data or empty, decided at pickup".
- **Recount = delta over the date range** between the old and the new effective date, counted on the cheaper side (sessions ended in the range, from the job results' counted record ids, no membership re-check, like SESSION-55), added to or subtracted from `current`. Idempotent per member through a stamp of the reset token written in the same transaction.
- **Concurrency:** no row locks on the member rows. The request flips the state with a compare-and-set (loser gets the 409); the statistics tick takes a short shared lock on the group's settings row and skips `PENDING` groups; a final check confirms no job was counted for the group during the recount, else it reruns the delta.
- **Status storage:** a small table `group_stats_reset` (one row per group: applied date, target date, state `PENDING`/`READY`/`FAILED`, attempts, `next_attempt_at`, cursor, last error), automatic retry with a capped backoff, a row in `BACKGROUND_JOBS.md`.
- **Entry point:** a sibling call to the settings, `PUT /api/sessions/group/{groupId}/stats-reset` (`{resetDate | null}`); settings `GET` returns the date. The date is a calendar date in the group's timezone.
- **No board rebuild in the request:** the recount marks the board dirty at the end and SESSION-54's job rebuilds it.
- **Season `initRank`:** unchanged (a season keeps the rank it already snapshotted).

## Implementation summary (2026-12-18)

**Built as decided in the pickup section above.** V134 adds `group_member_stats.current_stats` and `reset_token` and the table `group_stats_reset` (state machine and lock). `PUT /api/sessions/group/{groupId}/stats-reset` records the date under `FOR UPDATE`; `GroupStatsResetRecount` (own thread, 60-second tick) counts the date range again and adds or takes it out of `current_stats` on the cheaper side, in batches of 100 members, idempotent by a per-member token; the engine takes the reset row `FOR SHARE` per counted session and defers a group that is not `READY`. Reads (member statistics, leaderboard) answer `resetState` and read `current_stats` once a reset is applied; the nightly ranker skips a pending group; the manual refresh is 409. Head-to-head, players' rows, seasons and region/country boards unchanged. Job results now carry `g` and `p`.

**Tests.** Spock: `GroupStatsResetDocSpec` (4), `GroupStatsResetServiceImplSpec` (9), plus the updated `GroupSessionConfigServiceImplSpec`, `SessionStatisticsServiceSpec`. IT: `GroupStatsResetIntegrationTest` (12 cases: authorization boundary, date limits, switch off, the reset reading `current` with all-time and h2h whole, a late count by end time, re-pick both ways, clear, no-op, engine deferral while pending, a switch-off session not subtracted, resume without double counting, cheaper-side delta, rebuild after failure, two simultaneous requests, a request waiting for a count in flight). 10 mutations killed (engine ignores pending, member stamp, reset date, switch-off marker, board on all-time, pending read, in-progress refusal, side choice, request row lock, count share lock).

**Not run:** the full `:server:test`; PostgreSQL's own `FOR SHARE`; two real instances racing for the lease.

**Follow-ups:** SESSION-106 (sessions counted while the switch was off, before the marker existed), notes in SESSION-77 and SESSION-99, client CLIENT-SESSION-82 (updated with the contract).

**Design doc with every reset-date case:** `modules/session/docs/GROUP_LEADERBOARD_RESET_DESIGN.md`.
