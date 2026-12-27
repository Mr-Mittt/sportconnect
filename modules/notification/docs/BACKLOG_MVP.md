# Notification Module — Feature Backlog

**Version:** MVP v1
**Module:** `modules/notification` (new — `notification-api` + `notification-impl`)
**Last updated:** 2026-12-27 (NTF-10 done)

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

---

## Done

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [NTF-10](MVP/NTF-10_WEB_PUSH_DELIVERY.md) | Web push delivery: browser push subscriptions (`V142`, register, remove, public key), a best-effort after-commit sender with VAPID keys on its own bounded pool, only for a notification that became unread, none while the user has a live socket, dead subscriptions (404, 410) deleted, off unless the VAPID settings are set. **PWA chain 2/3** (client side: CLIENT-PWA-2) | `DONE` (2026-12-27) |
| 2 | [NTF-7](MVP/NTF-7_FLAKY_SESSION_EVENTS_CONSUMER_IT.md) | The like-order assertion of `SessionEventsConsumerIntegrationTest` no longer depends on broker delivery order (occurrence 3, 2026-12-10: the second like is published after the first one is stored); 5 runs green; dedup-race and timeout hypotheses not reproduced | `DONE` (2026-12-10) |
| 3 | [NTF-9](MVP/NTF-9_POST_EVENTS_CONSUMER_AND_LIKE_AGGREGATION.md) | `post.*` events consumer and like aggregation: queue and binding, recipients (thread audience at consume time, inactive skipped), like rows reopen when read, unlike decrements without moving the timestamp, unique index for like types. Delivered with post B7 | `DONE` |
| 4 | [NTF-8](MVP/NTF-8_SHOW_THE_REJECT_REASON_IN_THE_NOTIFICATION.md) | A notification can carry a short `message`; the join-request rejection puts the host's reason in it; `DELETE /api/notifications/read` hard-deletes the caller's read notifications (**standalone chain**; client CLIENT-NOTIF-7) | `DONE` (2026-11-17) |
| 5 | [NTF-5](MVP/NTF-5_ERROR_CODE_AUDIT.md) | **[Error handling · Phase B]** Error code audit for the notification module | `DONE` |
| 6 | [NTF-4](MVP/NTF-4_NOTIFICATION_RESPONSE_ENRICHMENT.md) | `NotificationResponse` enrichment — actor names + entity title | `DONE` |
| 7 | [NTF-1](MVP/NTF-1_MODULE_SCAFFOLDING.md) | Module scaffolding — entity, aggregation logic, read REST endpoints | `DONE` |
| 8 | [NTF-2](MVP/NTF-2_RABBITMQ_CONSUMER.md) | RabbitMQ consumer — `sportconnect.events` exchange, recipient resolution | `DONE` |
| 9 | [NTF-3](MVP/NTF-3_STOMP_LIVE_DELIVERY.md) | STOMP-over-RabbitMQ live delivery to the client | `DONE` |
