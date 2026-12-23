# CLIENT-SESSION-85 · Session reminders dialog

**Status:** `TODO`
**Type:** New Feature · **Depends on:** SESSION-110 (the endpoints; SESSION-111 only makes them notify)
**Filed:** 2026-12-23, from the `/feature` session for session reminders; client side of SESSION-110.

A player manages their reminders from a dialog on the session discover page (confirm the exact entry point and the reusable location picker at pickup; the page has not been read yet). New feature folder `src/features/sessionReminders/`: `types.ts` mirroring the server DTOs (`areaType`, `timeMode`), hooks `useSessionReminders`, `useCreateSessionReminder`, `useDeleteSessionReminder` on TanStack Query against `/api/session-reminders`, and the dialog: the list (sport, place or "my region", date, time rule, delete) and an add form: sport (the player's sport profiles), place (a venue through the existing location picker, or "my region"; the region option is disabled with a hint when the profile has no region), date, and a time rule (window from and to, before a time, after a time). The form sends the viewer's zone. At 10 reminders the add form is replaced by the limit hint. Empty list uses `EmptyHint`. 32 px controls, centered dialog title, keyboard and `aria-label` rules as everywhere.

**i18n:** en and vi for every string; the six `SESSION_REMINDER_*` error codes from SESSION-110 (`TIME_INVALID`, `DATE_PAST`, `NO_SPORT_PROFILE`, `NO_REGION`, `LIMIT_REACHED`, `NOT_FOUND`) plus the existing `SESSION_LOCATION_SPORT_MISMATCH` in `errors:codes`; add the form's row to the I18N-4 consumer-census table in `documentation/md/I18N_READINESS.md`. Storybook story per state (empty, list, form with errors, limit reached); MSW handlers in `e2e/mocks/handlers` and an e2e flow for create, list and delete.

**Out of scope:** the notification text (CLIENT-SESSION-84); editing a reminder (delete and re-create); recurring reminders; a history of fired reminders; any server change.

**Tests:** Vitest for the form validation (window needs from before to, before and after need one time, region disabled without a profile region) and the hooks; mutation-check each rule; the e2e flow.
