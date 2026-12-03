# CLIENT-SESSION-60 · The group's statistics and leaderboard switch

**Status:** `DONE` (2026-11-29)
**Type:** New Feature · **Depends on:** SESSION-78 (session backlog)
**Filed:** 2026-11-25, `/ticket`: the client half of SESSION-78 (a group owner or admin switches the group's statistics and leaderboard on or off; default off).

In the group's **Settings** tab, a switch "Statistics and leaderboard" next to the Sessions section: owners and admins can change it, other members see its state read-only (the group's existing `GET/PUT /api/sessions/group/{groupId}/settings`, which now also carry `statisticsEnabled`; shapes in the SESSION-78 ticket; a `PUT` that sends only `statisticsEnabled` changes nothing else). **The setting is only shown while the group's sport has statistics switched on**: the settings answer carries `statisticsEnabled: null` otherwise (owner, 2026-11-25: the server ignores the group setting then and the client does not render it, no explanation needed), and a `PUT` of it is refused with 409 `SESSION_GROUP_STATISTICS_NOT_AVAILABLE` (a user does not normally meet it; it still needs its en/vi `errors:codes` entry in this ticket, and the I18N-4 row).

While it is off, the group's Statistics and Leaderboard screens (CLIENT-SESSION-41 and 42) show an empty state "Statistics are off for this group" (with the switch for an owner or admin) when nothing was counted; what was already counted stays shown. The two new group system posts (`GROUP_STATISTICS_ON`, `GROUP_STATISTICS_OFF`) need their en/vi sentences in the group feed, and the I18N-4 census gets a row for the setting form's errors.

**Out of scope:** the manual board refresh (SESSION-54's client pair), a reset, per-member visibility (CLIENT-SESSION-55).

**Tests:** component tests for the switch (owner and admin can toggle, a member cannot), the empty state, and the system-post copy in en and vi; MSW handlers for both endpoints. i18n: en and vi for every string, in this ticket.

## Chain update 2026-11-28 (UI chain CLIENT-SESSION-63)
**Chain position 3.** No dependency inside the chain. The Statistics tab built by CLIENT-SESSION-65 reads this switch's state for its empty state. Next: CLIENT-SESSION-61.

## Scope change (owner, 2026-11-29, at the pickup)
- **Placement:** a new **collapsible section titled "Statistics and leaderboard"** in the group Settings tab, after Sessions. **The whole section is not rendered while `statisticsEnabled` is `null`** (the group's sport has statistics off, or the group has no sport).
- **Switching off asks for confirmation** (a dialog), and **a hint is shown** (what it does, that counting starts from now when switched on, that the group sees a post). Owner or admin can change it; other members see the state read-only.
- **Localization:** the assistant **suggests** the en and vi copy (labels, hint, dialog, the two system-post sentences, the 409 error), **the owner decides and updates it** before the ticket closes.
- **Empty states** of the Statistics and Leaderboard screens stay out of this ticket (those screens are CLIENT-SESSION-65 and 42: a Delta line is added to both). `GROUP_STATS_CONFIG_CHANGED` stays in CLIENT-SESSION-62.

## Summary (closed 2026-11-29)

**The approved plan, restated.** In the group Settings tab, a new collapsible section **"Statistics and leaderboard"** after Sessions, built like the Sessions section (the same On/Off pill row and the same `ChoiceDialog`). It is **not rendered** while the settings answer carries `statisticsEnabled: null` (the group's sport has statistics off, or the group has no sport), nor while the settings are loading or failed. An owner or admin changes it; a member sees On or Off read-only. **Both directions ask first** (owner: "confirmation and hint"), each change saves at once (`PUT .../settings` with `{statisticsEnabled}` only) and apart from the tab's Permission draft. A hint says what it does, that turning it on counts sessions from now on, that turning it off keeps what was counted, and that the group sees a post each time.

**What was built** (`client/`):
- `sessionConfig/types.ts`: `GroupSessionSettings.statisticsEnabled: boolean | null`, `UpdateGroupSessionSettingsPayload.statisticsEnabled?: boolean`.
- `sessionConfig/useGroupStatisticsSetting.ts`: reads the same settings query as the Sessions section (one request) and has **its own** `useUpdateGroupSessionSettings` instance, so a failed save never shows in the Sessions section; the error line comes from `getCodedErrorMessage`.
- `sessionConfig/components/GroupStatisticsSection.tsx` (+ story and test) and the section wiring in `GroupSettingsTab.tsx` / `GroupsPage.tsx` (`statisticsSetting` prop; the section shows only for a boolean).
- Copy: `groups:settings.statistics.*`, `errors:codes.SESSION_GROUP_STATISTICS_NOT_AVAILABLE`, `enums:systemEntries.GROUP_STATISTICS_ON` / `_OFF`, in en and vi. **All of it is the assistant's suggestion; the owner decides and updates the wording** (owner, at the pickup). The Vitest cases pin the suggested strings, so a rewording means updating `GroupStatisticsSection.test.tsx`, `useGroupStatisticsSetting.test.tsx` (the 409 line) and `systemEntryText.test.ts`.
- Mocks: `mockGroupSessionSettings` carries `statisticsEnabled: false`, `mockGroup` (member) starts it on, a group with no stored settings answers `null`; the mock `PUT` stores the field and answers a coded 409 for a `null` group.
- Docs: I18N-4 census row, `E2E_OVERVIEW.md` (the directory line and a section), `documentation/release-notes/CLIENT.md` (Changes, Depends on SERVER SESSION-78), `BASELINE-UPDATE-1` row; a Delta on CLIENT-SESSION-65 and 42 (the empty states are theirs).

**Divergences from the plan.** (1) The e2e is a new spec file, `group-statistics-setting.spec.ts`, not an extension of `group-settings.spec.ts`. (2) The `null` case (section hidden) is covered by Vitest, not by an e2e test: no mock group is both a member group and seeded `null`. (3) The plan's component-test list also became one test file for the tab's section order and hiding (`GroupSettingsTab.test.tsx`).

**Key non-obvious points.** The section decides on `typeof statisticsEnabled === 'boolean'`, so an older server that omits the field also hides it. The row's `canEdit` is not disabled while saving (the Sessions section does not either); a second click only reopens the confirmation. The server writes the group post; the client only refreshes the group feed (the shared update hook already invalidates it) and has the two sentences.

**Verification.**
- **Vitest (scoped):** `src/features/groups` and `src/shared/lib`: 72 files, 898 tests passed. `tsc -b` and `eslint` on the changed files are clean. The new files: the section test (8), the hook test (6), 3 new cases in `GroupSettingsTab.test.tsx`, 2 in `systemEntryText.test.ts` (each is checked in en and vi).
- **Mutation check (7 mutants, each killed, files restored):** the section rendered for `null`; the confirmation always sending true; no confirmation; the wrong payload key; a member able to edit; `null` rendering the row; no static error fallback. **Not mutation-checked:** that the hook has its own update instance (no test reads the Sessions section's error alongside), and the system-post sentences (they are pinned by exact strings only).
- **E2E (scoped, `--workers=1`, as the standing rule says; the full suite only when asked):** `group-statistics-setting` + `group-settings` = 15 passed; `group-errors`, `group-recurrence-form`, `group-sessions-tab`, `a11y` = 42 passed; `feed-groups-journey`, `profile-journey`, `sport-errors` = 15 passed. Everything else in the suite was not run.
- **Real backend:** not exercised live; the contract is SESSION-78's summary (the settings answer, the 409, the posts); MSW passing is not proof the real contract matches.
- **Not run:** the full Vitest suite, `pnpm build`, Storybook, a screen-reader pass.

**Consumer census.** A new field on `GroupSessionSettings`: its readers (the Sessions section and its data hook, the settings mocks, fixtures and stories) were updated here; no other consumer. The new section is the only reader of the new field; the Statistics tab (CLIENT-SESSION-65) and the boards (42) will read it for their empty state (Delta added to both).

**IT changes:** none (no backend or `server/` file).

**Visual-regression expectation:** baselines `groups-settings-tab-{375,768,1280}.png` and `groups-settings-tab-open-{375,768,1280}.png` change (the Settings tab of `mockOwnedGroup` gains a fourth collapsed section title "Statistics and leaderboard"); every other baseline must come back byte-identical. The row is added to `BASELINE-UPDATE-1`. Visual regression was not run.
