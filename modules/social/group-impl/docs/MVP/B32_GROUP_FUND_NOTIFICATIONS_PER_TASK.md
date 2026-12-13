# B32 · Group fund notifications per task: each `group.fund.task.*` row names its task

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** B31, B30, CLIENT-GROUP-FUND-3 (client text and the Fund-tab click shipped first)
**Filed:** 2026-12-12, from the CLIENT-GROUP-FUND-3 pickup: a notification is recorded on GROUP + the group id and merges every event of one type in a group into one row, so a click can only open the Fund tab, never the task that triggered it. The owner chose to ship the Fund-tab click for this version and file this follow-up.

Today `GroupEventProcessor` records every fund event on entityType GROUP and the group id, one row per recipient, group and type. This ticket makes the task events (`assigned, done, declined, verified, rejected, cancelled, reminded`) carry the task: one notification per task, so the row can point at it, and the recipient's click opens the group's Fund tab on that task. `transferred` and `treasurer.assigned` stay group-level (they have no single task).

Design to settle at pickup, not now: how the row holds both ids (the notification's entityId is a String of 100 characters, so a group id and a task id can fit one value, or a new entityType GROUP_FUND_TASK with the group id carried elsewhere); the aggregation consequence (rows no longer merge across tasks, so "A and 2 others" disappears for these types, and the unread-row uniqueness on recipient + type + entityType + entityId changes meaning); a `GET /fund/tasks/{taskId}` for one task (visible to author and assignee only), so a task hidden by the status filter or on a later page can still be opened; whether the amount can travel in the event.

**Consumer census at pickup (do it again, not from this note):** the outbox payload `GroupFundTaskEvent`, `GroupEventProcessor`, `NotificationService.recordEvent` and its aggregation key, every client reader of notification rows (`client/src` notification types, MSW mocks), and the group-impl and notification-impl tests that assert the GROUP entity.

**Edge cases:** a deactivated recipient is still skipped by the consumer (`getActiveUserIds`); the new single-task read must refuse a caller who is neither author nor assignee, and a deactivated caller; a task that has since been verified or cancelled must still open.

**Client:** CLIENT-GROUP-FUND-5 (filed with this one) renders the new shape and opens the task; this ticket must not ship before it, or the click breaks.

**Out of scope:** push or email, notifications for edits, the join request and invitation keys (B21).

**Tests:** Spock for the consumer and the single-task read; real-pipeline ITs for the visibility of the new endpoint and for outbox -> consumer -> notification row; the real-RabbitMQ `GroupEventsConsumerIntegrationTest` updated; a mutation check.
