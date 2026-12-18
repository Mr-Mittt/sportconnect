# CLIENT-SESSION-82 · Group leaderboard reset date picker

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** SESSION-105 (server, session backlog)
**Filed:** 2026-12-18, paired with SESSION-105 (owner request via `/ticket`).

A group owner or admin sets, changes or clears the group leaderboard's reset date from the group settings (date picker limited to today and earlier, from the group's creation date, in the group's timezone; a confirm dialog says the board will count only games from that date and the all-time statistics stay). The group Leaderboard shows a "Counting from {date}" label when a reset is set. Members see the label only.

While `resetState` is `PENDING` on the member statistics or the Leaderboard, the screen shows an "Updating after a reset" notice, the picker and the manual refresh are disabled (with the 409 `SESSION_GROUP_RESET_IN_PROGRESS` copy), and the client re-checks until `READY`.

The new group system-post code (reset set, changed, cleared) renders in the group feed, and the new coded errors (future date, before the group's creation, statistics off, reset in progress) have `errors:codes` entries, all in en and vi in the same change. The hand-mirrored types (`statsResetAt`, `resetState`, the new system codes) are added with it, along with the MSW handlers.

**Delta from SESSION-105 (2026-12-18, owner decisions at pickup):**
- **The group's statistics screens (member list and detail, SESSION-73) show the games from the reset date** (the server returns `current`), not all-time; the **head-to-head stays all-time**. Show the same "Counting from {date}" label there; with no reset nothing changes.
- **While `resetState` is `PENDING` (or `FAILED`) the reads return no data** (an empty list, blank totals): the screen shows "Rebuilding the numbers, try again later" instead of an empty state. `FAILED` is a third value (the recount gave up and is retried slowly; a new request restarts it), shown with the same notice.
- **Contract:** `PUT /api/sessions/group/{groupId}/stats-reset` with `{ resetDate: "YYYY-MM-DD" | null }` answers `{ groupId, resetDate, targetDate, resetState }`; `GET /api/sessions/group/{groupId}/settings` carries it as `statsReset` (null when the sport has no statistics); `resetState` is also on `GET .../stats`, `.../stats/members/{userId}` and `.../leaderboard`. Codes for `errors:codes`: `SESSION_GROUP_RESET_DATE_INVALID` (400, `errorParams.reason` `FUTURE` or `BEFORE_GROUP_CREATED`), `SESSION_GROUP_RESET_IN_PROGRESS` (409, also on the manual refresh), plus the existing `SESSION_GROUP_STATISTICS_OFF`, `SESSION_GROUP_STATISTICS_NOT_AVAILABLE`, `SESSION_SEASON_TIMEZONE_MISSING`, `SESSION_GROUP_ADMIN_REQUIRED`. System-post code `GROUP_STATS_RESET` (params `name`, `date`; `date` is `""` when the reset was cleared). A group's reset date is `statsReset.resetDate` while `targetDate` is the date being applied.

**Out of scope:** seasons, region and country boards.

**Tests:** Vitest for the picker limits, the label and the pending notice; an e2e flow with the MSW handlers for set, change, clear and pending.
