# CLIENT-PWA-2 · Web-push subscription and notification click

**Status:** `TODO`
**Type:** New Feature
**Depends on:** CLIENT-PWA-1 (the service worker), NTF-10 (the server stores and sends)
**Filed:** 2026-12-26, split out of CLIENT-PWA-1 so the installable app ships without waiting for the server.

## What it does

The service worker handles `push` (shows the notification) and `notificationclick` (opens the route the message names). The client asks for permission and sends the browser's push subscription to the server, and removes it on sign-out and when the user switches it off. Asking is never automatic: only from an explicit switch in settings, and a refused permission leaves the app unchanged.

Edge cases: a browser without Push support (hide the switch), permission denied (say how to change it), iPhone Safari (push only for an installed app), a deactivated account (the server refuses the subscription call), an expired subscription (register again on the next load). en and vi strings for every label; the I18N-4 census row if a server error can show.

## The server contract (from NTF-10, built 2026-12-27)

- `GET /api/notifications/push/public-key` returns `{ publicKey }` (base64url, the `applicationServerKey`); 503 `PUSH_NOT_CONFIGURED` when push is off on this server: hide the switch.
- `PUT /api/notifications/push-subscriptions` with `{ endpoint, keys: { p256dh, auth }, locale }` (the shape of `PushSubscription.toJSON()` plus `locale`, `en` or `vi`, the UI language at the time); idempotent by endpoint; 400 `PUSH_ENDPOINT_NOT_ALLOWED` for a push service host the server does not accept. A user keeps at most 10 subscriptions. Register again whenever the UI language changes, and when the public key differs from the one a subscription was made with (changing the key invalidates every subscription).
- `DELETE /api/notifications/push-subscriptions?endpoint=<url-encoded endpoint>` removes the caller's own subscription (call it on sign-out and when the user switches the push off); harmless for an unknown one.
- The push message is JSON **data**, not text: `{ v: 1, notificationId, type, entityType, entityId, actorName?, actorCount, entityTitle?, message?, lang?, unreadCount }`. The service worker writes the sentence itself in `lang` (en or vi) the way the bell does (`getNotificationText`), builds the route like the bell's click, and ignores a `v` it does not know. No push is sent while the user has an open socket (the app is open), and a like on an already unread notification does not push again.
- The two new codes need `errors:codes` entries in en and vi, and the I18N-4 census row for the switch: `PUSH_NOT_CONFIGURED`, `PUSH_ENDPOINT_NOT_ALLOWED` (filed here by NTF-10, because this is the only client that calls the endpoints).
- Every push must show a notification (browsers, and iOS in particular, drop a subscription that pushes without one).

**Out of scope:** which events push (decided: all of them, NOTIF-20), per-type preferences, app-store packaging.

**Tests:** component tests for the switch (supported, unsupported, denied, subscribed; en and vi), a unit test for the push and click handlers, the affected e2e specs, baseline impact derived at pickup.
