# SESSION-105 · Group leaderboard reset from a past date

**Status:** `TODO`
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
