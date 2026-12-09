# B31 · Group fund: notifications and the group outbox

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B30. Related: B21 (the notification outbox for join requests and invitations needs the same table: decide at pickup whether this ticket builds the group outbox and B21 reuses it, or the reverse). **Review gate:** stop and review with the owner after this ticket (the first async work in the group module).
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). The approved design is [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md).

## What it does

Every step of a fund task tells the other person (owner decision: all of them, no limit for now): assigned, done, declined, verified, rejected, cancelled, reminded. The group module has **no outbox yet**, so this adds `group_outbox_events` and a relay job (the Post outbox pattern, `common.outbox.OutboxRelay`), the routing keys `group.fund.task.{assigned,done,declined,verified,rejected,cancelled,reminded}`, written in the same transaction as the triggering write, and a consumer in `notification-impl` (the recipient is the other party of the task; a deactivated recipient is not notified, CLAUDE.md § Account lifecycle). `remind` is an event with no state change.

**Background job rows:** add the relay job to `documentation/md/BACKGROUND_JOBS.md` with its failure row (what a failure leaves behind, which tick retries it, whether there is a cap, what an operator sees); the shared scheduler thread rule applies. The use cases were logged in `documentation/md/NOTIFICATION_USE_CASES.md` at filing (§ Group fund); update that entry if the pickup changes a decision. The client text for the new types is CLIENT-GROUP-FUND-3 (filed): a client-mirrored notification type, never a backend-only change (CLIENT-NOTIF-4).

**Out of scope:** the client, B21's join-request events (unless the pickup merges them), email or push.

**Tests:** Spock for the writer and the consumer; an IT for the real outbox write in the transaction (a rolled-back task writes no event) and the consumer's recipient and deactivated rule; the relay against a failing broker (the row stays pending, the next tick retries). Not run: two real instances draining the table. Release notes: `SERVER.md` (a new RabbitMQ queue and binding).
