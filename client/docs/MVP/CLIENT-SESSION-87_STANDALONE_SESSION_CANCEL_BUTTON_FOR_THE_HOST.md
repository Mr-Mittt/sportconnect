# CLIENT-SESSION-87 · The host of a standalone session sees "Cancel session" while nobody else has joined

**Status:** `DONE` (2026-12-29)
**Type:** Enhancement · **Depends on:** [SESSION-114](../../../modules/session/docs/MVP/SESSION-114_STANDALONE_SESSION_CANCEL_ONLY_WHILE_NO_ONE_ELSE_HAS_JOINED.md) (the server rule and the new error code; deploy it first)
**Filed:** 2026-12-29, owner: a standalone host sees no "Cancel session" button. CLIENT-GROUP-SESSION-1 limited the button to group sessions (`session.groupId !== null` in `SessionDetailModal`) and recorded "a standalone session keeps having no cancel button"; this reverses that for the case SESSION-114 allows.

## What it does

In the session detail, the host (`canManage`) of a **standalone** session (`groupId === null`) sees "Cancel session" while the status is `PREPARING` or `SCHEDULED` **and** no participant other than the host has the status `JOINED`. The button opens the existing `ConfirmCancelSessionDialog` (optional reason) and calls `useCancelSession`, which is still wired. A group session keeps its current rule (the host, or the group's owner or admin, in `PREPARING`, `SCHEDULED` or `ONGOING`).

The detail response already carries the participants, so the client can hide the button when someone else has joined; the server still refuses (SESSION-114), and the client shows the coded error if it races (a player joins between the page load and the click).

## i18n and error copy

- `errors:codes.SESSION_CANCEL_HAS_PARTICIPANTS` in en and vi (something like "Someone has joined this session, so it can't be cancelled."), shown in the cancel dialog's error line in place of the generic `detail.cancelSessionError`. Add its row to the I18N-4 census in `documentation/md/I18N_READINESS.md` if the cancel flow's row is missing.
- No new button copy: `detail.cancelSession` and the confirm dialog's strings exist (en and vi).
- Optional hint for a host who cannot cancel (players joined): not in this ticket.
- **Found building SESSION-114 (2026-12-29):** a standalone session that is `ONGOING` is refused with `SESSION_NOT_CANCELLABLE` (the existing code), whose copy reads "This session has already ended or been cancelled." That is wrong for a session that has only started. The button is hidden for `ONGOING`, so the copy shows only when a session starts between the page load and the click; **Scope change (2026-12-29, owner, at pickup): reword it.** `errors:codes.SESSION_NOT_CANCELLABLE` becomes a sentence that is true for `COMPLETED`, `CANCELLED` and a started session alike (en: "This session can't be cancelled now."; vi to match), in this ticket.

## Tests and impact (to confirm at pickup)

- Vitest: the button shows for a standalone host in `PREPARING` and `SCHEDULED` with no other `JOINED` row, is hidden with another `JOINED` row, for `ONGOING`, for a non-host, and for a read-only caller; a group session is unchanged; the coded error shows its copy.
- e2e: `matches-journey.spec.ts` encodes "no Cancel session button" for a standalone session; flip it and add the happy path (cancel, the session shows `CANCELLED`) and the refusal. MSW: the cancel handler refuses a session with another `JOINED` row with the new code. Update `client/docs/E2E_OVERVIEW.md`.
- Visual regression: derive at the end which `session-detail-*` baselines draw the host's footer for a standalone session (the button adds to that row) and record them in the open `BASELINE-UPDATE-<n>` ticket.

**Out of scope:** cancelling with joined players, removing a joined player, cancelling an `ONGOING` standalone session (all out of SESSION-114 too), notifying invited or requesting people, any change to the group-session cancel.

## Implementation summary (2026-12-29)

**Design (as approved).** In `SessionDetailModal` the "Cancel session" button now shows for `canManage` when the session is a group session in `PREPARING`, `SCHEDULED` or `ONGOING` (unchanged), or a standalone session in `PREPARING` or `SCHEDULED` while no participant other than the caller is in `participants` (the JOINED rows; the host's own row does not count). The button opens the existing `ConfirmCancelSessionDialog`. A refused cancel (409) shows its coded copy on the modal's cancel line: the data hook returns `cancelErrorText` (`getCodedErrorMessage` of the cancel error), the modal prints `cancelErrorText ?? detail.cancelSessionError`, and the six pages that render the modal pass it through.

**Built.** `SessionDetailModal.tsx` (rule, prop), `useSessionDetailModalData.ts` (`cancelErrorText`), the six call sites (`AppShell`, `MatchesPage`, `HomeFeedPage`, `GroupsPage`, `FriendsPage`, `ProfilePage`), `errors.json` en and vi: new `SESSION_CANCEL_HAS_PARTICIPANTS`, and `SESSION_NOT_CANCELLABLE` reworded to "This session can't be cancelled now." / "Không thể hủy buổi chơi này lúc này." (scope change, owner, 2026-12-29; it was wrong for a session that has started), the MSW cancel handler (refuses standalone `ONGOING` and another user's JOINED row), the I18N-4 census row, the E2E overview, the `CLIENT.md` release note, `BASELINE-UPDATE-10`.

**Diverged from the plan:** none in the design. The `participants` list is the first page of JOINED rows (20): enough, because any other player puts a second row on that page.

**Tests.** Vitest `SessionDetailModal.test.tsx` 152 passed: the old "no cancel for a standalone host" test is replaced by a block of 9 cases (shown in `PREPARING`/`SCHEDULED` alone or with an empty list; hidden with another player, in `ONGOING`/`COMPLETED`/`CANCELLED`, for a non-manager; the coded line). Touched folders (`src/features/session`, `src/shared/components`): 167 files, 2132 tests passed; `tsc -b` and `eslint` clean. **Mutation check (6 key requirements, control run first): 6 of 6 killed** (other players ignored, `ONGOING` allowed, the host counted as another player, a group session held to the standalone rule, coded copy not shown, no standalone cancel at all).

**E2E:** affected specs (`matches-journey` 4 passed with the new step 12, `group-session-shortcut` and `session-season-area` 6 passed): all passed; full e2e: CI. The MSW refusal paths (`SESSION_CANCEL_HAS_PARTICIPANTS`, `ONGOING`) are not driven by any spec; only the unit test covers the copy.

**Visual-regression expectation:** baselines `session-detail-discussion-{375,768,1280}.png`, `session-detail-preparing-{375,768,1280}.png` and `create-session-session-detail-ref-{375,768,1280}.png` are expected to change (the host's footer gains a "Cancel session" button), derived from the diff and not run, recorded in `BASELINE-UPDATE-10`; every other baseline must come back byte-identical. Visual regression was not run here.

**Not proven here:** the real server (SESSION-114 is on the same branch but not deployed; the client was built against its documented contract and the MSW mock, not `bootRun`), and the Vietnamese copy by a native reader.
