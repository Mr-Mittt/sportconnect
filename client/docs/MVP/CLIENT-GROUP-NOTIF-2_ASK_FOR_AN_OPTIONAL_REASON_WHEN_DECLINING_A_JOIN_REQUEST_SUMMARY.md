# CLIENT-GROUP-NOTIF-2 · Ask for an optional reason when declining a join request: summary

**Status:** `DONE` (2026-12-17). Ticket: [CLIENT-GROUP-NOTIF-2](CLIENT-GROUP-NOTIF-2_ASK_FOR_AN_OPTIONAL_REASON_WHEN_DECLINING_A_JOIN_REQUEST.md). Server: group B36. The requester reads the reason through CLIENT-GROUP-NOTIF-1.

## Design (approved plan, as built)

- **Dialog** (`DeclineJoinRequestDialog`, groups/components): title "Decline {name}'s request?", an optional "Reason (optional)" textarea (500 characters, the server limit), the hint "They will see this in their notification.", Cancel and Decline. Decline is enabled with the reason empty. The typed text is reset for each request by the page passing the request id as `key`.
- **Data** (`useDeclineJoinRequest`): the mutation takes `{ requestId, reason? }` and sends `{ reason }` trimmed; a missing or blank reason sends no body, as before. `useGroupMembersTabData.declineApprovalQueueItem(item, reason?)` passes it to a join request only.
- **Page** (`GroupsPage`): Decline on a `join_request` row opens the dialog (`decliningJoinRequest` state); an invitation waiting for owner approval declines at once, because its endpoint takes no reason. A failure still goes to `GroupActionErrorDialog`.
- **i18n:** `groups:declineRequest.*` (title, reason, reasonPlaceholder, hint, cancel, submitting, submit) in en and vi. No new server error, so no I18N-4 census row; no mirrored enum.

## Tests

- **Vitest** (groups, feed hooks, locales: 126 files, 1143 tests passed before the last test was added): dialog (title with the name, typed reason, empty reason, Cancel, 500 cap, submitting, en/vi key parity), hook (trimmed reason in the body, no body for undefined / empty / blank), tab data (reason for a join request, none for an invitation).
- **Mutation check, 11 of 11 killed** (script run once and alone, files restored): reason never sent, blank sent as a body, not trimmed, tab data drops the reason, Decline disabled when empty, cap removed, Cancel confirms, an invitation also opening the dialog, a join request declining at once, closing the dialog declining anyway. The vi title key missing survived the first time (no test compared the two bundles); the parity test was added and kills it.
- **E2E** (`group-members.spec.ts`, `group-errors.spec.ts`: 20 passed): declining with a typed reason sends `{ reason }` trimmed; with no reason no body, and Cancel declines nothing; an invitation row declines with no dialog; the forced 404 test now confirms in the dialog. Full e2e: CI.
- `tsc -b` and ESLint on the touched folders are clean.

## Visual-regression expectation

No baseline change expected: the dialog opens only after a click, the approval-queue rows are unchanged, and no visual spec clicks Decline on a join request. No row added to `BASELINE-UPDATE-7`. Visual regression was not run here.

## Not proven

The real server's handling of the body (B36's integration tests cover it; not re-checked against a running backend). The dialog's look was reviewed only in Storybook terms, not in a browser.
