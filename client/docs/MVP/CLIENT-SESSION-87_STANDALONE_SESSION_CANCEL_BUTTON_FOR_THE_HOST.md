# CLIENT-SESSION-87 · The host of a standalone session sees "Cancel session" while nobody else has joined

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** [SESSION-114](../../../modules/session/docs/MVP/SESSION-114_STANDALONE_SESSION_CANCEL_ONLY_WHILE_NO_ONE_ELSE_HAS_JOINED.md) (the server rule and the new error code; deploy it first)
**Filed:** 2026-12-29, owner: a standalone host sees no "Cancel session" button. CLIENT-GROUP-SESSION-1 limited the button to group sessions (`session.groupId !== null` in `SessionDetailModal`) and recorded "a standalone session keeps having no cancel button"; this reverses that for the case SESSION-114 allows.

## What it does

In the session detail, the host (`canManage`) of a **standalone** session (`groupId === null`) sees "Cancel session" while the status is `PREPARING` or `SCHEDULED` **and** no participant other than the host has the status `JOINED`. The button opens the existing `ConfirmCancelSessionDialog` (optional reason) and calls `useCancelSession`, which is still wired. A group session keeps its current rule (the host, or the group's owner or admin, in `PREPARING`, `SCHEDULED` or `ONGOING`).

The detail response already carries the participants, so the client can hide the button when someone else has joined; the server still refuses (SESSION-114), and the client shows the coded error if it races (a player joins between the page load and the click).

## i18n and error copy

- `errors:codes.SESSION_CANCEL_HAS_PARTICIPANTS` in en and vi (something like "Someone has joined this session, so it can't be cancelled."), shown in the cancel dialog's error line in place of the generic `detail.cancelSessionError`. Add its row to the I18N-4 census in `documentation/md/I18N_READINESS.md` if the cancel flow's row is missing.
- No new button copy: `detail.cancelSession` and the confirm dialog's strings exist (en and vi).
- Optional hint for a host who cannot cancel (players joined): not in this ticket.
- **Found building SESSION-114 (2026-12-29):** a standalone session that is `ONGOING` is refused with `SESSION_NOT_CANCELLABLE` (the existing code), whose copy reads "This session has already ended or been cancelled." That is wrong for a session that has only started. The button is hidden for `ONGOING`, so the copy shows only when a session starts between the page load and the click; decide at pickup whether to reword that copy (en and vi) or to refresh the session and drop the button instead.

## Tests and impact (to confirm at pickup)

- Vitest: the button shows for a standalone host in `PREPARING` and `SCHEDULED` with no other `JOINED` row, is hidden with another `JOINED` row, for `ONGOING`, for a non-host, and for a read-only caller; a group session is unchanged; the coded error shows its copy.
- e2e: `matches-journey.spec.ts` encodes "no Cancel session button" for a standalone session; flip it and add the happy path (cancel, the session shows `CANCELLED`) and the refusal. MSW: the cancel handler refuses a session with another `JOINED` row with the new code. Update `client/docs/E2E_OVERVIEW.md`.
- Visual regression: derive at the end which `session-detail-*` baselines draw the host's footer for a standalone session (the button adds to that row) and record them in the open `BASELINE-UPDATE-<n>` ticket.

**Out of scope:** cancelling with joined players, removing a joined player, cancelling an `ONGOING` standalone session (all out of SESSION-114 too), notifying invited or requesting people, any change to the group-session cancel.
