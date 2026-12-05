# CLIENT-SESSION-75 · Results for group members who did not join

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** SESSION-94 (server)
**Filed:** 2026-12-05, owner (`/feature` "group session: allow add game for all members, not only joined"). Plan approved the same day. The rule and its decisions are in `modules/session/docs/MVP/SESSION-94_GROUP_MEMBERS_WHO_DID_NOT_JOIN_CAN_BE_NAMED_IN_GAMES.md`.

## What it does

In a group session, a member who did not join can enter games, and any member can be picked as a player.

## Work

### Access (`resultAccess.ts`)

Today `canEdit` means `JOINED`. Split it:

- **Enter normal games** (Update button, `:add` / `:upd` / `:del`): in an `ONGOING` or `COMPLETED` session inside the window, a `JOINED` participant, or **anyone viewing a group session** (the records read is members only, a 403 hides the section).
- **Ranked controls** (the "ranked" checkbox, Propose): `JOINED` only, as today.
- **`SCHEDULED`:** the Update button stays `JOINED` only (only ranked games can be added then).
- **Confirm:** any player **named** in the game, inside the window, including before the start and whether or not they joined. Today it hangs on `canEdit`, so a non-joined named player would be asked to confirm and have no button (`rankedGame.ts` `canConfirmGame`).
- Standalone sessions: unchanged.

### Players (`GET /api/sessions/{id}/records/players`)

- A `useSessionRecordPlayers` hook, fetched while the Result section is visible; invalidated on join, leave, approve and reject. It replaces the participants-derived `names` / `playerIds` in `useSessionResultData` (which also carries only the first page of participants).
- **Keep two lists.** The scoreboard keeps **joined** ids (plus anyone named in a game, as `buildScoreboard` already does). The picker and the commands use the **selectable** ids. Using one list would give a 500-member group 500 empty scoreboard rows.
- Names come from every item, selectable or not. A player not in the list stays "Former player".

### Picker (`PlayerSelect`, `RecordEditor`)

- Joined players first (join order), then "Other members" (by name, locale compare).
- A name filter when there are more than 8 options, with the composer's `matchesName` rule, and a no-match hint (`EmptyHint`). Keyboard reachable.
- A selected player who is no longer selectable stays shown.

### Chat commands (`useRecordCommands`, `SessionCommentComposer`)

The `@` list in a command offers the selectable players, joined first, at most 20 after filtering. Commands add normal games, so they stay off before the start.

### Copy and mocks

en and vi for the "Other members" heading, the filter placeholder and the no-match hint. `SESSION_RECORD_PLAYER_NOT_MEMBER` copy lands with SESSION-94; check its row in the I18N-4 census table (`documentation/md/I18N_READINESS.md`). MSW: the new endpoint.

## Out of scope

Standalone sessions. Guests (CLIENT-SESSION-40, which touches the same picker). The Players section, share dialog and participant list.

## Tests

Vitest for the access split, the two lists, the picker's grouping and filter, the commands and confirm for a non-joined named player; Storybook states for the grouped picker; the affected Playwright specs only (`session-results`, `session-ranked-games`).

**Visual-regression expectation:** decide at implementation; add any changed baseline to `BASELINE-UPDATE-2`.

## Docs

`documentation/release-notes/CLIENT.md` (depends on the server release carrying SESSION-94), `PROGRESS.md`.
