# SPORT-19 · Admin: switch statistics and ranking on or off for a sport

**Status:** `DONE` (2026-11-29)
**Type:** Feature · **Depends on:** SESSION-53 (the sport's `statisticsEnabled` field, added by its 2026-11-25 rework)
**Filed:** 2026-11-25, from the SESSION-53 rework (owner decision): a sport has one switch for statistics and ranking, off by default; the statistics runner and the ranking proposal check it. The server side is built in SESSION-53; this is the admin screen.

The server's `SportResponse` (and `CreateSportRequest`, `UpdateSportRequest`) gain an optional boolean `statisticsEnabled`; `PUT /api/sports/{sportId}` with `{ "statisticsEnabled": true }` switches it on, a request that does not mention it leaves it as it is, a sport created without it is off.

- Add `statisticsEnabled` to the sport type in `shared/types/sport.ts` and to the MSW sport mocks and handlers (`client/e2e/mocks`), so the field is read and sent as the server shapes it.
- In the admin sport detail (`/admin/sports/:sportId`), next to the "Record schema" section (SPORT-18): a switch "Statistics and ranking" that sends the update and shows the saved state; the change takes effect on the server at once (the sport cache is evicted by the write). A short hint says what it does: the server counts finished sessions and allows ranking games only for a sport that has it on, and it counts only what the sport's `record.scoreboard.columns` list.
- A non-blocking note when the switch is on but the sport's record schema has no `record.scoreboard.columns` (the server then collects nothing: `STATISTICS_NOT_CONFIGURED`), the same kind of note the schema editor already shows when it cannot read the document.
- en and vi copy for the label, the hint and the note, in the same ticket (`client/CLAUDE.md` § i18n). No new error code (the update's existing errors apply).
- The sport catalog table may show the state as a badge (optional, same ticket if it is small).

**Out of scope:** the statistics and board screens (CLIENT-SESSION-41, 42), hiding the propose action for a sport that has the switch off (CLIENT-SESSION-54 carries that), a per-group or per-season switch.

**Tests:** Vitest for the switch (on, off, failure keeps the old state), the note, and the type; a scoped e2e with MSW; mutation check. Visual baselines: the admin sport detail is baselined if it is covered, otherwise none; list the expected change in the open baseline ticket.

## Chain update 2026-11-28 (UI chain CLIENT-SESSION-63)
**Chain position 2.** First build ticket of the chain (after the design, CLIENT-SESSION-64); nothing shows statistics for a sport until an admin switches it on here. Next: CLIENT-SESSION-60.

## Scope change (owner, 2026-11-29, at the pickup)
- **Position:** the switch goes **inside the "Record schema" section** of the admin sport detail, at the top above the JSON editor (not next to the section). It saves on its own, immediately; the schema editor keeps its own Save and unsaved-changes guard; the hint says it is saved as soon as it is switched.
- **Confirm on switching off:** turning it **off opens a confirmation dialog**; turning it on saves at once.
- **Hint:** one added sentence: a group's own statistics switch only works while the sport's is on.
- **No catalog column** (the optional badge on the `/admin/sports` table is dropped).
- **i18n (owner, 2026-11-29, Option A):** the admin pages are English-only by the accepted decision of CLIENT-I18N-6, so this ticket's copy is **English-only in the component** (no locale keys, no vi); the ticket's "en and vi copy" line is withdrawn. No I18N-4 census row (admin has none).

## Summary (closed 2026-11-29)

**The approved plan, restated.** The admin sport detail (`/admin/sports/:sportId`) gets a **Statistics and ranking** switch at the top of its **Record schema** section, above the JSON editor. It saves on its own and at once (`PUT /api/sports/{id}` with `{statisticsEnabled}` only); the schema editor keeps its own Save and unsaved-changes guard. Turning it **off asks for confirmation** first; turning it on does not. A hint says what it does (the server counts finished sessions and allows ranking games, only for the stats in `record.scoreboard.columns`; a group's own switch only works while this one is on; saved as soon as it is switched). A non-blocking note shows when it is on but the record schema lists no `record.scoreboard.columns` (the server then collects nothing, `STATISTICS_NOT_CONFIGURED`). English-only like every admin screen (CLIENT-I18N-6, owner Option A); no catalog column (owner).

**What was built** (`client/`):
- `shared/types/sport.ts`: `SportResponse.statisticsEnabled?: boolean` (absent reads as off); `useUpdateSport.ts`: the same optional field on `UpdateSportPayload`.
- `features/admin/resultSchemaColumns.ts`: `hasScoreboardColumns(document)`, a defensive check of `record.scoreboard.columns` (non-empty array) on the `Record<string, unknown>` schema document.
- `features/admin/components/SportStatisticsSwitch.tsx` (presentational: the switch, the hint, the note, the error line) and `StatisticsOffConfirmDialog.tsx` (shared Dialog, "Switch off statistics and ranking?", names the sport, Cancel and Switch off), each with a story and a test.
- `AdminSportsPage.tsx`: a **second `useUpdateSport` instance** for the switch (its pending and error state never reaches the fields form), the dialog's open state, `requestStatisticsChange` (on: saves; off: opens the dialog), `confirmStatisticsOff` (the dialog closes on **settle**, so a failure shows under the switch, which keeps the saved state), the note's condition (on, schema loaded without error, no columns). The page shows the **saved** value from the refetched sport, never an optimistic one.
- Mocks: `defaultAdminSportCatalog` seeds Badminton on, Pickleball off, Tennis on (no record schema); the existing `PUT /api/sports/:sportId` mock already merges the body.
- Docs: `E2E_OVERVIEW.md` (a section and the directory line for the new spec), `documentation/release-notes/CLIENT.md` (`## Unreleased`: the change and "Depends on SERVER SESSION-53").

**Key decisions and non-obvious constraints.** The switch has **no live "Saved" status**: the existing admin specs assert `getByRole('status')` has text "Saved" once per form, and a second `status` would break their strict mode. The switch is controlled by the server data and is disabled while saving. Turning on is saved at once because it is harmless; off asks because it hides the sport's statistics and boards and stops counting new sessions.

**Divergences from the plan.** (1) Page tests are in a new file, `AdminSportsStatisticsSwitch.test.tsx`, not appended to `AdminSportsPage.test.tsx` (a large append failed in the shell; a self-contained file reads better). (2) The plan said the Record schema section "starts collapsed"; it starts **expanded** (`CollapsibleSection` defaults open), so the switch is visible on arrival and the optional "Statistics: On" tag in a closed header was not built. (3) The e2e is a new spec file, `admin-sports-statistics.spec.ts`, not an extension of `admin-sports.spec.ts`. (4) "en and vi" in the ticket's i18n line is withdrawn (English-only, Delta above).

**Tests and verification.**
- **Vitest (scoped, `src/features/admin`):** 13 files, 132 tests passed after the fix of one test premise (an open dialog hides the page from the accessibility tree, so the switch is read with `hidden: true` while it is open); the new files pass on their own (27 tests: the helper 4, the switch 6, the dialog 4, the page flow 13). `tsc -b` and `eslint` on the changed files are clean.
- **Mutation check (8 mutants, each killed by a named test, file restored after each):** no dialog on off (3 tests), wrong payload key, note ignoring the columns check, note ignoring a load error, an absent field read as on, the dialog closing only on success, the switch not disabled while saving, the switch sharing the fields form's update instance (2 tests). The helper's branches are pinned by its own table of cases; not mutation-checked separately.
- **E2E:** scoped to the admin specs, as the standing rule says (the full suite only when asked): **`admin-sports-statistics`, `admin-sports` and `admin-route-guard` = 15 passed with `--workers=1`**. With 4 workers on freshly started servers, 8 tests of those files fail at teardown with `page.unroute: Target page, context or browser has been closed` (the existing `admin-sports` spec fails the same way on its own; each file passes alone and serially), which is the cold-Vite-start race, not this change. A week-old leftover mock server (pid started 2026-11-22) was serving stale mocks to the first run and was stopped. The rest of the e2e suite was not run.
- **Real backend:** not exercised live. The dev backend answered on :8080, but a real call needs an admin Keycloak sign-in. The contract was confirmed by reading `SportServiceImpl.updateSport` (applies `statisticsEnabled` only when not null) and `SportStatisticsFlagSpec`; MSW passing is not proof the real contract matches.
- **Not run:** `pnpm test` (full Vitest), `pnpm build`, Storybook, a screen-reader pass.

**Consumer census.** A new optional field, no existing contract changed. `SportResponse` importers (catalog, switcher, admin, mocks) are compatible as-is (an optional field breaks none); the admin fixtures were updated here. No other follow-up ticket needed: the switch's reader on the member side is CLIENT-SESSION-60 and 54, already filed.

**IT changes:** none (no backend or `server/` file).

**Visual-regression expectation:** no baselined surface touched. No `e2e/visual` spec renders an admin page, the admin catalog mock feeds only `GET /api/sports/all`, and no token, locale file or shared component changed. So no baseline change is expected and no `BASELINE-UPDATE-1` row was added. Visual regression was not run.
