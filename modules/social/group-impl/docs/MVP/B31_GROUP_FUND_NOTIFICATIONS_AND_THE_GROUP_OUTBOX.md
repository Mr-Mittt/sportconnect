# B31 · Group fund: notifications and the group outbox

**Status:** `DONE` (2026-12-11, summary: [B31_GROUP_FUND_NOTIFICATIONS_AND_THE_GROUP_OUTBOX_SUMMARY.md](B31_GROUP_FUND_NOTIFICATIONS_AND_THE_GROUP_OUTBOX_SUMMARY.md))
**Type:** New Feature
**Depends on:** B30. Related: B21 (the notification outbox for join requests and invitations needs the same table: decide at pickup whether this ticket builds the group outbox and B21 reuses it, or the reverse). **Review gate:** stop and review with the owner after this ticket (the first async work in the group module).
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). The approved design is [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md).

## What it does

Every step of a fund task tells the other person (owner decision: all of them, no limit for now): assigned, done, declined, verified, rejected, cancelled, reminded. The group module has **no outbox yet**, so this adds `group_outbox_events` and a relay job (the Post outbox pattern, `common.outbox.OutboxRelay`), the routing keys `group.fund.task.{assigned,done,declined,verified,rejected,cancelled,reminded}`, written in the same transaction as the triggering write, and a consumer in `notification-impl` (the recipient is the other party of the task; a deactivated recipient is not notified, CLAUDE.md § Account lifecycle). `remind` is an event with no state change.

**Background job rows:** add the relay job to `documentation/md/BACKGROUND_JOBS.md` with its failure row (what a failure leaves behind, which tick retries it, whether there is a cap, what an operator sees); the shared scheduler thread rule applies. The use cases were logged in `documentation/md/NOTIFICATION_USE_CASES.md` at filing (§ Group fund); update that entry if the pickup changes a decision. The client text for the new types is CLIENT-GROUP-FUND-3 (filed): a client-mirrored notification type, never a backend-only change (CLIENT-NOTIF-4).

**Out of scope:** the client, B21's join-request events (unless the pickup merges them), email or push.

**Tests:** Spock for the writer and the consumer; an IT for the real outbox write in the transaction (a rolled-back task writes no event) and the consumer's recipient and deactivated rule; the relay against a failing broker (the row stays pending, the next tick retries). Not run: two real instances draining the table. Release notes: `SERVER.md` (a new RabbitMQ queue and binding).

## Scope change 2026-12-11 (owner, at pickup)

1. **`DECLINED` tasks move with the Treasurer change.** B29 moved only `OPEN` and `DONE` (`GroupFundServiceImpl.BLOCKING_STATUSES`). A declined InFlow stayed with the old Treasurer, who could still verify or cancel it and could leave the group (the leave guard ignores `DECLINED`). The move set becomes `OPEN`, `DONE`, `DECLINED` as its own constant; `BLOCKING_STATUSES` (leave and remove guard) is unchanged. A `DECLINED` to `VERIFIED` moves no money, so the balance is untouched. B29 design doc gets a Delta; test in `GroupFundIntegrationTest` that fails without it.
2. **A Treasurer change tells the new Treasurer.** One event `group.fund.task.transferred` (recipient: the new Treasurer, payload carries the number of tasks moved, written only when at least one moved, same transaction). The old Treasurer and the members get nothing: their tasks keep their meaning. Closes the open question in `NOTIFICATION_USE_CASES.md` § Group fund.

**Decisions taken at pickup (owner, 2026-12-11):** B31 builds `group_outbox_events` and B21 reuses it; the notification points at the group (`entityType` GROUP, `entityId` the group id).

3. **An author edit sends an event too** (owner, 2026-12-11, reversing the proposal to log it as open): `group.fund.task.edited`, to the assignee, written by `update` in the same transaction; the payload says whether the edit reset the task to `OPEN` (a new amount or deadline on `DONE`/`DECLINED`), so the text can tell the assignee their earlier answer was cleared. Eight keys in all (the seven in the first paragraph plus `transferred`) plus `edited`: nine.

4. **No edit notification; the edit rule changes instead** (owner, 2026-12-11, reversing item 3): `group.fund.task.edited` and the `reset` flag are removed, so there are **eight** keys. In their place, the amount and the message of a task change only while it is `OPEN` (`409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED`); the deadline changes in any non-final status with no reset. This also retires the B30 reset rule.
