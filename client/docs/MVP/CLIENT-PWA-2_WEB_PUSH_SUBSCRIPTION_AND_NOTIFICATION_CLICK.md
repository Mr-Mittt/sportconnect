# CLIENT-PWA-2 · Web-push subscription and notification click

**Status:** `TODO`
**Type:** New Feature
**Depends on:** CLIENT-PWA-1 (the service worker), NTF-10 (the server stores and sends)
**Filed:** 2026-12-26, split out of CLIENT-PWA-1 so the installable app ships without waiting for the server.

## What it does

The service worker handles `push` (shows the notification) and `notificationclick` (opens the route the message names). The client asks for permission and sends the browser's push subscription to the server, and removes it on sign-out and when the user switches it off. Asking is never automatic: only from an explicit switch in settings, and a refused permission leaves the app unchanged.

Edge cases: a browser without Push support (hide the switch), permission denied (say how to change it), iPhone Safari (push only for an installed app), a deactivated account (the server refuses the subscription call), an expired subscription (register again on the next load). en and vi strings for every label; the I18N-4 census row if a server error can show.

**Out of scope:** which events push (NOTIF-20), per-type preferences, app-store packaging.

**Tests:** component tests for the switch (supported, unsupported, denied, subscribed; en and vi), a unit test for the push and click handlers, the affected e2e specs, baseline impact derived at pickup.
