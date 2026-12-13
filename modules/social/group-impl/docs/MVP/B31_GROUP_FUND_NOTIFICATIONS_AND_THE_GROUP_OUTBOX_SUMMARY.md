# B31 · Group fund: notifications and the group outbox — implementation summary

Ticket: [B31](B31_GROUP_FUND_NOTIFICATIONS_AND_THE_GROUP_OUTBOX.md). Design: [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md). Done 2026-12-11, server only (client text: CLIENT-GROUP-FUND-3, which carries the real contract as a Delta).

## Approved design (restated)

- **Table:** V129 `group_outbox_events`, the shape of `post_outbox_events` (V124) plus a partial index on `PENDING`. Written by the fund services, read by the relay by status. `SENT` rows are never deleted (retention is C17, same as the other outboxes). B21 reuses the table.
- **Writer:** `GroupOutboxWriter.record` saves one row in the **caller's** transaction (never a new one), after the task's compare-and-set and balance move succeeded, so a refused or rolled-back step announces nothing.
- **Recipient** is fixed when the row is written: the other party of the actor (the assignee when the author acts, the author when the assignee acts). Nothing is written when that is the actor, or when there is no assignee (a self task, a direct expense).
- **Events (eight keys, one payload `GroupFundTaskEvent`):** `assigned` (an InFlow to its assignee; a member's request to the Treasurer), `done`, `declined`, `verified`, `rejected`, `cancelled`, `reminded`, `transferred` (to the new Treasurer, with the count of tasks moved, only when at least one moved and not when the actor made themself Treasurer).
- **Relay:** `GroupOutboxRelayJob` over `common.outbox.OutboxRelay`, every 10 s, 50 oldest pending rows, behind `app.outbox.relay.enabled` (off in tests). A failed publish leaves the row `PENDING`, bumps the attempt count, and the next tick retries; no cap (C14). Two instances may publish one row twice: the message id is `routingKey:rowId` and the consumer's `processed_messages` insert makes the second a no-op.
- **Consumer** (`notification-impl`): queue `notification.events.group` bound to `group.fund.task.*`; `GroupEventsConsumer` parses and drops what cannot be parsed, `GroupEventProcessor` inserts the dedup marker, drops an event whose recipient is its own actor, keeps the recipient only if active (one `getActiveUserIds`), records the notification typed by the routing key on `GROUP` + the group id (one row per group and type), and publishes the live-update event.
- **Treasurer change** (a B29 behaviour fixed here): moves `OPEN`, `DONE` **and `DECLINED`** (constant `MOVABLE_STATUSES`; the leave guard's `BLOCKING_STATUSES` stays `OPEN`, `DONE`).
- **Account lifecycle:** no new endpoint. The actors are already gated by the B30 endpoints; the consumer skips a deactivated recipient.

## Design review answers

- Table or column: a real table (a queue drained by status). Statuses: `PENDING` (retryable) and `SENT` (final) only, as in the shared outbox.
- Async: triggered by the writes, drained by the scheduler thread, bounded to 50 rows a tick, retry clock = the next 10-second tick.
- Two at once: duplicates are absorbed by the consumer's marker; the transfer is serialised by B29's member and fund row locks.
- Identity and time: an event carries the group, task and actor ids and the recipient at that moment; a later edit or transfer does not rewrite an old event.
- Failure and visibility: a warning with the attempt count in the log, `attempt_count` and `last_attempt_at` on the row; an unparseable message is logged and dropped.

## Decisions and divergences

- **Scope added at pickup (owner, 2026-12-11):** `DECLINED` tasks move with the Treasurer change; a Treasurer change tells the new Treasurer (`transferred`); an author edit first sent `edited`, then (the same day, owner) **no notification at all**, and the edit rule changed instead: the amount and the message only while `OPEN` (`409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED`), the deadline in any non-final status with no reset. The `edited` key and the payload `reset` flag were removed again.
- A member's request to the fund (`createOutflow`) also sends `assigned`, to the Treasurer: otherwise the Treasurer never hears of it.
- The recipient rule is "the other party of the actor" for every key, which also covers a member verifying their own request (the Treasurer is told). The `NOTIFICATION_USE_CASES.md` wording ("the author when a member verifies") was read as this rule.
- **Known limit:** the notification row carries no number, so the client text for `transferred` cannot say how many tasks moved. The count is in the outbox payload only; showing them needs a server change in the notification module (filed as a note on CLIENT-GROUP-FUND-3).
- New error code: `GROUP_FUND_TASK_EDIT_NOT_ALLOWED` (409, in `ERROR_CODES.md`; client copy on CLIENT-GROUP-FUND-2).

## Tests

- `GroupFundTaskOutboxIntegrationTest` (5, H2 through the real pipeline): the key, recipient and actor of each step of an InFlow lifecycle and of a member's request; a self task, a direct expense and every kind of edit write nothing; a refused action (wrong party, wrong status, a stranger, a disabled fund) writes nothing.
- `GroupEventsConsumerIntegrationTest` (2, real RabbitMQ): wiring of queue and binding, aggregation per group and type, a deactivated recipient, dedup by message id.
- `GroupFundIntegrationTest` (21, one added, one changed): the transfer moves `DECLINED` tasks and writes one `transferred` event with the count; a transfer that moves nothing, or the owner making themself Treasurer, writes none.
- Spock: `GroupEventProcessorSpec`, `GroupEventsConsumerSpec` (eight keys parse, unknown key, broken JSON, missing recipient dropped, processor failure propagates), `GroupOutboxRelayJobSpec` (a failing broker leaves the row `PENDING`, the next tick sends it), `GroupFundServiceImplSpec` updated.
- **Edit rule (`GroupFundTaskIntegrationTest`, 26; `GroupFundTaskPostgresRaceTest`, 6):** amount and message accepted on `OPEN`, refused on `DONE` and `DECLINED` with the coded 409, the deadline accepted on `DONE` with the assignee's answer kept, the verify of a `DONE` task racing a deadline edit (40 rounds on PostgreSQL).
- **Mutation checks (9 on the outbox and consumer, all killed, then 3 on the edit rule, see below):** declined task not moved; event to the wrong party; a self task writing an event; remind writing none; a transfer of nothing still writing an event; the consumer without the deactivated check; without the dedup marker; the queue bound to the wrong pattern; the relay reading the wrong status.
- **Not run:** two real instances draining the table; a real broker outage during a relay tick (the failure path is proven with a mocked `RabbitTemplate`); the old row of a task whose recipient changes before the consumer runs (the recipient is fixed at write time by design).
