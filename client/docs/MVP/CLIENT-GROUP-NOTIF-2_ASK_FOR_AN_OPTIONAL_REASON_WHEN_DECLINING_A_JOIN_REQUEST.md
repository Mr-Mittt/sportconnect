# CLIENT-GROUP-NOTIF-2 · Ask for an optional reason when declining a join request

**Status:** `DONE` (2026-12-17)
**Type:** New Feature
**Depends on:** group-impl B36 (the decline endpoint accepts `reason`), CLIENT-GROUP-NOTIF-1 (the notification shows it)
**Filed:** 2026-12-17, from the `/workon client CLIENT-GROUP-NOTIF-1` scoping (owner: the requester gets an optional reason when declined).

On the Members tab, Decline on a join request opens a small dialog with an optional reason (500 characters, Decline enabled with it empty), like `RejectInvitationConfirmDialog` does for an invitation; confirming sends `PUT /api/groups/join-requests/{id}/decline` with `{ reason }` (omitted when blank). `useDeclineJoinRequest` and the MSW decline handler take the reason; en and vi text; a story and Vitest for the dialog; E2E_OVERVIEW updated.

**Out of scope:** the server (B36), the notification text (CLIENT-GROUP-NOTIF-1), a reason when approving.

**Tests:** Vitest for the dialog and the hook payload, a mutation check, a scoped e2e with MSW; baselines derived at pickup (the dialog is new).
