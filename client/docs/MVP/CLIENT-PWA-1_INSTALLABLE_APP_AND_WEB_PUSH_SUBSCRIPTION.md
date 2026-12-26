# CLIENT-PWA-1 · Installable app (PWA) with a service worker and web-push subscription

**Status:** `TODO`
**Type:** New Feature
**Depends on:** NTF-10 (notification backlog), for the push part only; the installable part has no dependency
**Filed:** 2026-12-26, owner request "build PWA app version": YourSport should install to the home screen and, later, receive push messages.

## What it does

Makes the client an installable web app: a web app manifest (name YourSport, icons 192/512 and a maskable one, theme and background colours from the design tokens, `display: standalone`, start URL `/`), the manifest and icon links in `index.html`, and a service worker built with the Vite PWA tooling that precaches the app shell only. The browser then offers "Install" and the app opens full screen. An optional in-app "Install app" entry uses the `beforeinstallprompt` event where the browser supports it. The service worker never caches `/api` responses, the auth refresh cookie path or any authenticated data, and a new version replaces the old one on the next load.

Web push: the service worker handles `push` and `notificationclick` (opens the right route), and the client can ask permission and send the browser's push subscription to the server. Asking is never automatic: only from an explicit user action (a switch in settings), and a refused permission leaves the app unchanged. Sending push is NTF-10's job, so this part ships behind that ticket.

Who: any signed-in user on a phone or desktop browser. Edge cases: a browser without service worker or Push support (hide the controls), permission denied, signing out (the subscription is removed), a deactivated account (the server refuses the subscription call), Safari on iPhone (push only for an installed app), and the dev server and the e2e mock server must not register the worker. en and vi strings for every new label.

**Out of scope:** app-store packaging (TWA, Capacitor), offline API data and offline writes, an in-app "new version available" banner, the content of the push messages (the notification feature decides which events notify; see NOTIF-20).

**Tests:** component tests for the install and push controls (supported, unsupported, denied; en and vi), a unit test that the service worker's cache rule skips `/api`, the affected e2e specs, a build check that the manifest and icons are in the output, and the baseline impact derived at pickup.
