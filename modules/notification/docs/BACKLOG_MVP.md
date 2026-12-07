# Notification Module — Feature Backlog

**Version:** MVP v1
**Module:** `modules/notification` (new — `notification-api` + `notification-impl`)
**Last updated:** 2026-11-17 (NTF-8 done)

---

## How to use this file

- Pick the first `TODO` ticket in the implementation order
- Mark it `IN PROGRESS` at the start of the session
- Mark it `DONE` when implementation + tests are complete
- Use `/feature <ticket-id>` to plan, `/implement` to execute

Design record: `documentation/md/vision/NOTIFICATION_MODULE_VISION.md`. Ticket IDs use the `NTF-`
prefix, distinct from the `NOTIF-<n>` numbering used in `documentation/md/NOTIFICATION_USE_CASES.md`
(that file tracks candidate "should this notify" questions across the whole app; `NTF-` tracks this
module's own implementation work).

---

## Open (TODO / IN PROGRESS)

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [NTF-6](MVP/NTF-6_DISCONNECT_OPEN_SOCKETS_ON_DEACTIVATION.md) | Low priority: close a user's already-open STOMP sockets when their account is deactivated (A28 added the CONNECT-time active check; an open socket stays until the client reconnects) | `TODO` |
| 2 | [NTF-7](MVP/NTF-7_FLAKY_SESSION_EVENTS_CONSUMER_IT.md) | Find and fix the flaky `SessionEventsConsumerIntegrationTest` (failed in CI on the A29 PR, green on re-run; second occurrence) | `TODO` |

---

## Done

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [NTF-9](MVP/NTF-9_POST_EVENTS_CONSUMER_AND_LIKE_AGGREGATION.md) | `post.*` events consumer and like aggregation: queue and binding, recipients (thread audience at consume time, inactive skipped), like rows reopen when read, unlike decrements without moving the timestamp, unique index for like types. Delivered with post B7 | `DONE` |
| 2 | [NTF-8](MVP/NTF-8_SHOW_THE_REJECT_REASON_IN_THE_NOTIFICATION.md) | A notification can carry a short `message`; the join-request rejection puts the host's reason in it; `DELETE /api/notifications/read` hard-deletes the caller's read notifications (**standalone chain**; client CLIENT-NOTIF-7) | `DONE` (2026-11-17) |
| 3 | [NTF-5](MVP/NTF-5_ERROR_CODE_AUDIT.md) | **[Error handling · Phase B]** Error code audit for the notification module | `DONE` |
| 4 | [NTF-4](MVP/NTF-4_NOTIFICATION_RESPONSE_ENRICHMENT.md) | `NotificationResponse` enrichment — actor names + entity title | `DONE` |
| 5 | [NTF-1](MVP/NTF-1_MODULE_SCAFFOLDING.md) | Module scaffolding — entity, aggregation logic, read REST endpoints | `DONE` |
| 6 | [NTF-2](MVP/NTF-2_RABBITMQ_CONSUMER.md) | RabbitMQ consumer — `sportconnect.events` exchange, recipient resolution | `DONE` |
| 7 | [NTF-3](MVP/NTF-3_STOMP_LIVE_DELIVERY.md) | STOMP-over-RabbitMQ live delivery to the client | `DONE` |
