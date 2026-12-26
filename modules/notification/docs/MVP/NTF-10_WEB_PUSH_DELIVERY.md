# NTF-10 · Web push delivery: subscriptions, VAPID, sending

**Status:** `TODO`
**Type:** New Feature
**Depends on:** none (CLIENT-PWA-1 in the client backlog is the browser side and depends on this)
**Filed:** 2026-12-26, split out of the "build PWA app version" request: a push message needs a server that stores browser subscriptions and sends to them, and nothing does yet.

## What it does

Lets a signed-in user register and remove the browser's push subscription (endpoint and keys) through the notification module, and sends a Web Push message with VAPID keys to a user's subscriptions when a notification is created for them. A subscription the push service reports as gone (404 or 410) is deleted. Several subscriptions per user (phone, laptop) are normal; the same endpoint is stored once.

Edge cases to settle at pickup: a deactivated caller is refused on register, and a deactivated user gets no push; the push body is short and never carries private text beyond what the in-app notification shows; delivery is best effort, after commit, never retried, and a failure never fails the event that caused it; the VAPID keys are production configuration (environment variables, the deployment guide and the release notes change when this is built); which notification types push at all is decided in NOTIF-20.

**Out of scope:** the client side (CLIENT-PWA-1), email or SMS delivery, per-type user preferences, a push for events that do not notify in-app today.

**Tests:** an integration test for register, repeat, remove and a foreign user's endpoint (real MockMvc and database), a unit test that a gone subscription is deleted, a test that a deactivated user gets no push, and the real concurrency of two registers of the same endpoint.
