# B21 · Notification outbox wiring

**Status:** `DONE` 2026-12-11 (summary: [B21_NOTIFICATION_OUTBOX_WIRING_SUMMARY.md](B21_NOTIFICATION_OUTBOX_WIRING_SUMMARY.md))
**Type:** New Feature
**Depends on:** `modules/common`'s C3 (generic transactional-outbox mechanism)

**Filed:** 2026-08-16, from the notification-module vision session —
`documentation/md/vision/NOTIFICATION_MODULE_VISION.md`.

**Delta from B31 (2026-12-11):** `group_outbox_events` (V129), `GroupOutboxWriter` and `GroupOutboxRelayJob` already exist (B31 built them for the group fund); this ticket only adds its routing keys, the writes at its trigger sites and the notification consumer's binding (`notification.events.group` is bound to `group.fund.task.*` today; widen the pattern or add a binding). Do not create a second table.

New `group_outbox_events` table (this module's own, built on C3's `OutboxEvent` shape). An outbox
row is written, in the same transaction as the triggering write, for: a join request is received
(recipient: owner/admins), a join request is approved or rejected (recipient: the requester), a
group invitation is sent (recipient: the invitee), an invitation is accepted or declined (recipient:
the inviter). Routing keys: `group.join_request.created`, `group.join_request.approved`,
`group.join_request.rejected`, `group.invitation.created`, `group.invitation.accepted`,
`group.invitation.declined` (feeding `modules/notification`'s `sportconnect.events` consumer,
NTF-2).

**Scope change (2026-12-11, owner, at pickup):** two keys added, `group.invitation.pending_approval` (a member's invitation waits at `pending_owner`: to the owner and every admin) and `group.invitation.declined_by_owner` (an owner or admin declined it before the invitee saw it: to every inviter), because the original six leave those two events with nobody told. The recipient of an invitation's answer is **every inviter on it** (the original and the co-inviters, B14), not only the first. The invitee's reason for declining rides as the notification `message`. A notification row on a `GROUP` now carries the group's name as `entityTitle` (new `GroupService.getGroupNamesByIds`), which also names the B31 fund rows. The client side is filed as CLIENT-GROUP-NOTIF-1.

**Out of scope:** the notification consumer/aggregation logic itself (`modules/notification`'s
NTF-2); any UI change (a client ticket, once this and NTF-2/3 exist).

---
