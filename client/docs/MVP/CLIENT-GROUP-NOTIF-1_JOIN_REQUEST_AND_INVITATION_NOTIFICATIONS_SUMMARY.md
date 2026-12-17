# CLIENT-GROUP-NOTIF-1 · Join request and invitation notifications: summary

**Status:** `DONE` (2026-12-17). Ticket: [CLIENT-GROUP-NOTIF-1](CLIENT-GROUP-NOTIF-1_JOIN_REQUEST_AND_INVITATION_NOTIFICATIONS.md). Server pair: group B21 (the events), B36 (the decline reason, built first in this branch, owner decision).

## Design (approved plan, as built)

- **Types:** the eight `group.join_request.*` / `group.invitation.*` members join `NotificationType`; `Notification.message` is documented for the three types that carry a reason.
- **Text** (`notificationText.ts`, `enums:notifications.*`, en and vi): the group name (`entityTitle`, bold) and the person (bold, "and N others" by distinct actors) in a sentence per type; no title reads "a group". One divergence from the plan's table: `invitation.accepted` reads "{actor} accepted your invitation to {group}" (the plan said "joined"), clearer for an inviter who invited several people.
- **Reason line** (`NotificationRow`): `session.join_request.rejected`, `group.join_request.rejected` and `group.invitation.declined` show "Reason: ..." (two lines, trimmed, blank is none); no other type does, whatever `message` it carries.
- **Click** (`groupClick` in `useNotificationBellData`, `useOpenGroupFromNotification`): the Members tab for `join_request.created`, `invitation.pending_approval`, `declined`, `declined_by_owner`; the group's first tab for `approved` and `accepted`; the Groups page's "All" view (`onViewGroup(null, ...)`) for `invitation.created` (the user's own invitations live there) and `join_request.rejected` (the requester is not a member). Fund rules unchanged.
- **Behaviour change found on the way:** when the group is not in the user's list (left, deleted) the click used to leave whatever group was open before; it now clears the selection (`selectGroup(null)`), so "lands on /groups with nothing selected" is true.
- **Locale-mirrored enum census (CLIENT-NOTIF-4):** all eight types have their case; no server change; no new form, so no I18N-4 census row.

## Tests

- **Vitest** (notifications, locales, `AppShell`: 12 files, 192 pass): the sentence and bold parts of each type in en, the Vietnamese sentence of each, "A group" and "and N others", no dev warning for any new type, the reason line on the right three types only, the click target of each of the eight types and an unknown `group.*` type, the null group and the missing group in `useOpenGroupFromNotification`. Stories: one per type, plus the reasons and the missing group.
- **Mutation check, 10 of 10 killed** (script run once and alone; every restored file compared): `join_request.created` to posts, a declined request to a group, `invitation.created` to nowhere, the reason line off for `invitation.declined`, on for every group type, approved and rejected texts swapped, the Vietnamese `declined` text missing, the group name not bold, the null group not clearing the selection, the missing group keeping the old one.
- **E2E:** affected spec `notification-bell.spec.ts`: 10 passed, including the new `join request and invitation notifications read and open the right place` (all eight sentences, both reasons, three clicks: Members tab, Posts tab, the "All" view). New mock action `seed-group-membership-notifications` (`e2e/mocks/mockServer.ts`, `fixtures.ts`); `E2E_OVERVIEW.md` updated. Full e2e: CI. The edit to `e2e/mocks/**` is additive (one new action), so the local full run was not done (owner's rule: scoped runs while building).
- `tsc -b` and ESLint on the touched folders are clean.

## Visual-regression expectation

No baselined surface touched, no baseline change expected: the notification bell baselines render `buildPaginatedNotifications` (unchanged), the new rows exist only behind the new e2e seed action, and the locale change only adds keys. No row added to `BASELINE-UPDATE-7`. Visual regression was not run here.

## Not proven

The real server's rows (the contract is B21's and B36's, covered by their integration tests, not re-checked here against a running backend).
