# CLIENT-GROUP-NOTIF-1 · Group join request and invitation notifications

**Status:** `DONE` (2026-12-17)
**Type:** New Feature
**Depends on:** group-impl B21 and, for the decline reason, B36 (the server writes the events and resolves `entityTitle` for `GROUP` rows). Related: CLIENT-GROUP-FUND-3 (the fund types; this ticket's `entityTitle` also names the group there).
**Filed:** 2026-12-11, from the `/workon` pickup of group B21 (CLIENT-NOTIF-4: a new notification type must never fall back to "You have a new notification").

Render the eight types the server writes for the join and invitation flow, in the notification list, with a text that names the person and the group and a click that opens the right place:

| Type | Recipient | Meaning | Click opens |
|---|---|---|---|
| `group.join_request.created` | owner and admins | someone asked to join | the group's join requests |
| `group.join_request.approved` | the requester | their request was accepted (also when an invitation or approval auto-accepted it) | the group |
| `group.join_request.rejected` | the requester | their request was declined | the group (the card, they are not a member) |
| `group.invitation.created` | the invitee | they were invited (the invitation is waiting for their answer) | their invitations |
| `group.invitation.pending_approval` | owner and admins | a member's invitation needs approval | the group's invitations |
| `group.invitation.accepted` | every inviter | the invitee joined | the group |
| `group.invitation.declined` | every inviter | the invitee said no; `message` is the invitee's reason when given | the group's invitations |
| `group.invitation.declined_by_owner` | every inviter | an owner or admin declined the invitation before it reached the invitee | the group's invitations |

Every row has `entityType` `GROUP` and `entityId` the group id, and the server resolves `entityTitle` to the group's name (no title only when the group is gone). One row per recipient, type and group aggregates ("A and 2 others..."). The client adds the eight members to the `NotificationType` union and `getNotificationText`, en and vi (never English-only), and the same `entityTitle` now also arrives on the `group.fund.task.*` rows.

**Out of scope:** the server, email or push, the group screens themselves.

**Tests:** Vitest for each type's text in both languages and the click targets; a mutation check; scoped e2e with MSW; update `client/docs/E2E_OVERVIEW.md`; visual baselines derived at pickup.

## Scope change (2026-12-17, owner, at pickup)

A declined requester can get an optional reason, like an invitee's reason on `group.invitation.declined`. This ticket therefore also shows the `message` line under `group.join_request.rejected` (blank is no text; no other type shows one except `group.invitation.declined`). The server half is filed as **group-impl B36** (optional `reason` on `PUT /join-requests/{id}/decline`, sent as the notification `message`; **built first**, owner decision) and the Decline dialog that asks for the reason as **CLIENT-GROUP-NOTIF-2**. Today `group.join_request.rejected` carries no message, which is why this ticket waited for B36.
