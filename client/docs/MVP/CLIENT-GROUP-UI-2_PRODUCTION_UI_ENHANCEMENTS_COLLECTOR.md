# CLIENT-GROUP-UI-2 · Production UI enhancements (standing collector)

**Status:** `DONE` (2026-12-22)
**Type:** Enhancement (a **standing collector**, like CLIENT-GROUP-UI-1 and CLIENT-MOBILE-SUPPORT-1: points are added as the owner raises them, and the ticket is picked up once, later, for the whole list)
**Depends on:** none (every point is about screens that already exist; no server change)
**Filed:** 2026-12-22, the owner asked to collect UI polish points spotted while using production. Points 1 and 2 raised the same day, after reading how the group Sessions tab's History and Today's sections behave. Follows CLIENT-GROUP-UI-1 (`DONE`, 2026-11-22), whose point 4 built the month filter that point 1 changes.

## Points

1. **Group Sessions tab, History: the month shows only the dates that have a session.** Today `useGroupSessionsTabData` builds a row for every day of the chosen month up to yesterday (`historyMonthWindow().daysNewestFirst`), although `GET /api/sessions/group/{groupId}/history/dates` already returns only the days that hold a finished session. The History lists only those dates (newest first), each with its count and its sessions on expand, as the server answers; no row for a day with nothing. A month with no finished session still shows the one "empty month" hint (owner, 2026-12-22). The lower bound (the group's creation month) stays as it is (owner, 2026-12-22: "okay for now"; a group with imported sessions older than its creation month cannot reach them, noted, not part of this ticket). This reverses a design choice of CLIENT-GROUP-UI-1 point 4 ("a row for every day of the month").
2. **Group Sessions tab, Today's: the default status filter includes Completed.** `GROUP_SESSION_STATUS_DEFAULTS.today` in `groupSessionStatuses.ts` goes from `ONGOING, SCHEDULED, PREPARING` to also `COMPLETED` (CANCELLED stays off). The dropdown already offers it. The selection is kept in the browser session's storage, so the new default shows on a new browser session; a selection a user already made in the current one is not overwritten. The Posts-tab shortcut (`SHORTCUT_STATUSES`) keeps asking for the sessions still to be played and does not change.

## Out of scope

Anything that is not a polish of an existing screen (new features belong in their own tickets); a server change; moving the History's lower bound (group creation month); the "Others" and "History" filters' defaults.

## Tests (at pickup)

Point 1: the hook builds rows only from the server's dates (a month with sessions on some days shows only those, a month with none shows the empty hint, the request's `before` and `days` unchanged); point 2: the Today's default includes COMPLETED, an already stored selection is kept, the shortcut's statuses unchanged. Mutation check per requirement. No new text, so no en/vi change and no I18N-4 row. Visual-regression: list the Sessions tab rows expected to change in the open baseline ticket (`BASELINE-UPDATE-9`), no regeneration.

## Implementation summary (DONE 2026-12-22)

**Scope as approved.** The two points above, nothing added at pickup (owner: "nothing"). The collector was picked up once with the two points; a later point opens a successor ticket (`CLIENT-GROUP-UI-3`), as CLIENT-GROUP-UI-2 follows CLIENT-GROUP-UI-1.

**Built.**
1. **History, only dates with a session.** `useGroupSessionsTabData` no longer builds a row for every day of the month: `history.dates` is the server's `/history/dates` answer for the month, with a count of at least 1, sorted newest first (the sort does not rely on the server's order). `historyMonthWindow` lost its `daysNewestFirst` list (no other consumer; the request's `before` and `days` are unchanged). `GroupSessionsTabView`: `isHistoryEmpty` is `dates.length === 0` (the one "No finished session in <month>" hint stays) and the "(0)" branch with its "No session on this day." line is gone, with its dead key `groups:sessionsTab.history.emptyDate` in en and vi. Yesterday still opens by default; when yesterday has no finished session it has no row and nothing opens by itself.
2. **Today's default includes Completed.** `GROUP_SESSION_STATUS_DEFAULTS.today` is ONGOING, SCHEDULED, PREPARING, COMPLETED. The store seeds from it and is persisted to `sessionStorage`, so a selection already made in the browser session is kept and a new browser session gets the new default. `SHORTCUT_STATUSES` (the Posts-tab shortcut) is unchanged.

**Divergence from the plan.** None. Two existing assertions of `GroupSessionsTab.test.tsx` (the Cancelled tick and the every-day row count) read the old behaviour and were updated.

**Tests.** Vitest (touched folders: `features/session`, `features/groups/components`, `app`, plus `locales`): 1,434 tests, all passing after the two stale assertions above were fixed. New or changed: the rows come only from the server, a zero-count date is left out, newest first whatever the server's order, an empty month lists nothing, nothing opens when yesterday has no session, the Today's default and a stored selection, the view's rows and its empty hint, the stories. **Mutation:** 9 of 9 killed (keep zero rows, no sort, hint never shown, hint always shown, yesterday not opened, Completed not in the default, Cancelled in the default, stored selection overwritten, shortcut also asking for Completed). **E2E:** affected specs (`group-sessions-tab`, `group-session-shortcut`, `session-share`, `session-season-area`): 16 passed with one worker; full e2e: CI. The spec's steps 2, 3, 5 and 6 were rewritten and `E2E_OVERVIEW.md` updated. `tsc -b` and eslint clean.

**Visual-regression expectation.** No baselined surface touched, no baseline change expected: no visual spec draws the group Sessions tab (`app-groups` switches the group session lists off). Recorded as a `_none expected_` row in `BASELINE-UPDATE-9`; visual regression was not run here.

**Not changed.** The server, the lower bound at the group's creation month (a group with imported sessions older than that month still cannot reach them), the Others and History filter defaults.
