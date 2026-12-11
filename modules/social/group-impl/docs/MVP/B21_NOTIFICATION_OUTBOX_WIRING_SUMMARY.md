# B21 · Notification outbox wiring — summary

**Status:** `DONE` 2026-12-11 (group + notification, server only; client pair CLIENT-GROUP-NOTIF-1)
**Ticket:** [B21_NOTIFICATION_OUTBOX_WIRING.md](B21_NOTIFICATION_OUTBOX_WIRING.md). Built on B31's group outbox: no new table, no new job, no migration.

## What it does

The join request and invitation flow now tells the people involved, through the group outbox (`group_outbox_events`, V129) drained to `sportconnect.events` by `GroupOutboxRelayJob`, consumed by `notification-impl` on queue `notification.events.group`, recorded as a notification on `GROUP` + the group id.

| Key | To | Written by |
|---|---|---|
| `group.join_request.created` | owner and every admin | `createJoinRequest`, a new `pending` request |
| `group.join_request.approved` | the requester | `acceptJoinRequest`, and `acceptJoinRequestAsSideEffect` (all four auto-accept paths) |
| `group.join_request.rejected` | the requester | `declineJoinRequest` |
| `group.invitation.created` | the invitee | `createSelfApprovedInvitation`, `addMember`, `transitionInvitationTowardPendingUser` (an invitation becomes `pending_user`) |
| `group.invitation.pending_approval` | owner and every admin | `createInvitation` of a plain member (`pending_owner`) — **new key** |
| `group.invitation.accepted` | every inviter | `acceptInvitation`; and every path where a pending join request met the invitation |
| `group.invitation.declined` | every inviter | `rejectInvitation`; the invitee's reason is the notification message |
| `group.invitation.declined_by_owner` | every inviter | `declineInvitation` — **new key** |

Not notified: cancelling a request or an invitation, a second member inviting someone already invited, the actor's own action (always dropped from the audience), removal, leave, role change, ownership transfer.

## How

- **group-api:** `GroupMembershipEventTypes` (8 keys), `GroupMembershipEvent` (groupId, actorId, recipientUserId, joinRequestId, invitationId, message), `GroupService.getGroupNamesByIds(Collection<Long>)` (batch display lookup, inactive groups included).
- **group-impl:** `GroupMembershipEventPublisher` holds every recipient rule and writes one outbox row per recipient through `GroupOutboxWriter` **in the caller's transaction**, so a refused or rolled-back step announces nothing. `GroupServiceImpl` gained one constructor dependency and the calls. Three ids-only or projection queries: `GroupMemberRepository.findManagerUserIds` (owner + admins, one query), `GroupInvitationInviterRepository.findInviterIds` (original and co-inviters, B14), `GroupRepository.findNamesByIds` (`GroupNameRow`). No N+1.
- **notification-impl:** a second and third binding (`group.join_request.*`, `group.invitation.*`) on the same queue; `GroupEventsConsumer` parses both payload shapes into one `ParsedGroupEvent`; `GroupEventProcessor` is unchanged in behaviour (dedup marker, actor == recipient dropped, deactivated recipient dropped) and passes the message to `recordEvent`; `NotificationServiceImpl.getNotifications` names every `GROUP` row with the group's name via one batch `getGroupNamesByIds` call per page, which also titles the B31 fund rows.

## Design review answers

- **Table or column:** no new table; the B31 table is reused. **Status:** no new status.
- **Async:** same relay, same thread, same 50-row batches, no retry cap (C14).
- **Two at once:** recipients are fixed at write time; a race between an approve and a decline of the same item is settled by the existing status checks (the loser fails and rolls back its own row). Two relay instances may publish a row twice; the consumer drops the second by message id.
- **Failure and visibility:** a publish failure leaves the row `PENDING` with a bumped `attemptCount` (as B31); a malformed or unknown message is dropped with a warning.
- **Account lifecycle:** a deactivated recipient is skipped by the consumer (`getActiveUserIds`); the actors are already authenticated active users.

## Client

CLIENT-GROUP-NOTIF-1 (`client/docs/BACKLOG_MVP.md`, row 37): en/vi text and click targets for the eight types, and the group name from `entityTitle` (also for the fund types). Until it ships the client shows the generic fallback text for these eight types.

## Tests

- Spock: `GroupMembershipEventPublisherSpec` (new: audience, actor dropped, one row per recipient), `GroupEventsConsumerSpec` and `GroupEventProcessorSpec` (updated: both payload shapes, the message), `NotificationServiceImplSpec` (group titles in one call, none when the page has no group row), `GroupServiceImplSpec` (constructor).
- IT changes:
  - **Added** `GroupMembershipOutboxIntegrationTest` (H2, real pipeline, 15 tests): a new request tells owner and admin and the decision tells the requester; decline; cancel writes nothing; a refused accept writes nothing; a member's invitation waits for approval, then reaches the invitee, and the answer goes back to the inviter; reject carries the reason; a co-inviter hears the answer too; owner decline; an owner's invitation goes straight to the invitee; a repeated co-invite writes nothing; cancelling an invitation writes nothing; the auto-accept paths (an admin invites someone who asked to join, a member's invitation approved after the invitee asked, a join request made while an invitation waits); an admin adding a member directly.
  - **Updated** `GroupEventsConsumerIntegrationTest` (real RabbitMQ, 4 added): all eight keys are bound and become a row on the group; the reason rides as the message; a `GROUP` notification is titled with the group name, fund types too; an actor-is-recipient or deactivated-recipient event is dropped.
- **Mutation checks, 11 of 11 killed:** owner-only audience; only the original inviter told; the auto-accept side effect silent; `pending_owner` and `pending_user` swapped; the reason dropped; the actor not removed from the audience; the title not resolved; a wrong invitation binding; the owner decline not announced; the consumer dropping the message; a new request announcing nothing. One mutation (only the original inviter) first survived, which showed the co-inviter case was untested; `aCoInviterHearsTheAnswerToo` was added and kills it.

## Not run

Two real server instances draining the outbox, a real broker outage, and a rendered client (the client text is CLIENT-GROUP-NOTIF-1).
