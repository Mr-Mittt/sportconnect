# CLIENT-SESSION-82 · Group leaderboard reset date picker

**Status:** `DONE` (2026-12-18)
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

## Scope changes and pickup decisions (2026-12-18, owner, `/workon`)

- **Picker position:** the existing group statistics settings section (owner/admin only), a date field from the group's creation day to today in the group's timezone, a "Clear" button (sends `resetDate: null`, returns the group to all-time) and a confirm dialog. Disabled while `resetState` is `PENDING` or `FAILED`.
- **No auto polling** (supersedes "the client re-checks until `READY`" above): the user refreshes. The pending notice says so.
- **No separate `FAILED` UI:** `FAILED` is shown exactly as `PENDING` ("rebuilding, try again later"), because the server retries on its own.
- **Labels:** "Counting from {date}" on the Leaderboard and on the member statistics screens (list and detail) only while a reset is applied; nothing on the head-to-head.


## Implementation summary (2026-12-18)

**Design as approved.** The row sits in the group Settings tab's collapsed "Statistics and leaderboard" section, right after the statistics switch (`GroupStatsResetSection`, data from `useGroupStatsResetSetting`: the reset from the settings answer's `statsReset`, `minDate` = the group's creation day and `maxDate` = today, both in the group's timezone through `dateInZone`). `useUpdateGroupStatsReset` sends `PUT .../stats-reset {resetDate | null}`, puts the answer into the settings cache and invalidates the group statistics, the group leaderboard and the group feed. The reads carry only `resetState`; the date for the label comes from the settings. PENDING and FAILED are one state on the client (`isRecounting`). New shared pieces: `ResetPendingNotice` (role `status`, Refresh button, no timer) and `CountingFromLabel`; `formatCalendarDate` renders the label and the `GROUP_STATS_RESET` post (a cleared reset has its own key, because an empty `date` param would take the English fallback).

**What was built.** The picker (apply and clear, each after a confirmation; field, apply and clear all off while recounting or saving; a coded refusal under the row from `errors:codes`); the notice on the member list, member detail and Leaderboard (Build now is off during a recount); "Counting from {date}" on the Leaderboard, member list and member detail (not on season views, not on head-to-head); the system post text; en/vi for every string; the I18N-4 census row; MSW: the reset state per test session (`groupStatsResetState.ts`), `PUT stats-reset` with the server's refusals, settings and leaderboard reads, and the admin route `finish-stats-reset`.

**Changed after review (owner, 2026-12-18).** The Refresh on the notice also re-reads the group settings, otherwise the label's date stayed one step behind (`useRefreshGroupSettings`). The owner also asked that the board is rebuilt after the recount by itself: done on the server (SESSION-105's recount now builds the group board as its last step); the client needed nothing for it.

**Divergence from the plan.** None in the design. The e2e first used a mock that finished the recount after one read; a flaky ordering showed that the test has to decide when it ends, hence `finish-stats-reset`.

**E2E.** New `group-stats-reset.spec.ts`: 2 passed. Full-project result: see the section below if run.

**Visual-regression expectation.** No baselined surface changes: the reset row is inside the collapsed section (hidden in `groups-settings-tab*`) and the mocks' default group has no reset, so neither the notice nor the label draws in `group-statistics` or `group-leaderboard`. Row added to BASELINE-UPDATE-9 ("none expected"). Visual regression was not run here.
