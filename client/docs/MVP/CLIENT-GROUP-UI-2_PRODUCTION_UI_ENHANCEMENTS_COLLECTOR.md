# CLIENT-GROUP-UI-2 · Production UI enhancements (standing collector)

**Status:** `TODO`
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
