# CLIENT-PWA-2 · Web-push subscription and notification click

**Status:** `DONE` (2026-12-27)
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

## Scope locked at pickup (owner, 2026-12-27: "as your suggestion")

- The switch lives in a **Notifications** section of the Account Settings modal (not the avatar menu, not the bell).
- On iPhone Safari (a tab, not the installed app) the section shows a hint to add the app to the Home Screen first, instead of a switch.
- The registration is renewed **silently** on app load and on a language change, when the browser still has the subscription. No scope was added or removed.

## What was built (implementation summary)

The approved design, restated, and what shipped. It shipped as designed; the two places the build changed the design are named under "Differences from the plan".

**The worker (`src/sw.ts`, logic in `src/features/notifications/push/`)**
- `pushPayload.ts` `parsePushPayload`: a version-1 payload with the fields a tap needs, else `null`.
- `pushContent.ts` `buildPushNotification`: title `YourSport`, body the bell's own sentence (`getNotificationText` + `notificationTextToString`, so the wording is not copied), tag `notification-<id>` (a re-push replaces the first), icon, and `data` = the four routing fields. A push carries only the first actor's name, so a non-like row names one person; a like row counts the rest with `actorCount`. An unknown type gets the generic sentence. The rejected-request reason (`message`) is appended on a second line.
- `pushWorker.ts` `handlePush` / `handleNotificationClick`, written against small interfaces and unit-tested with fakes. An unreadable push (no body, not JSON, another version) **still shows a generic notification**, because a push that shows nothing gets the subscription dropped. A tap closes the notification, focuses an open window and `postMessage`s it the target, or opens `/?pushOpen=…` when none is open.
- `pushI18n.ts`: the worker's own i18next with the `enums` namespace only (en, vi); the language is switched per push from the payload's `lang`.
- `tsconfig.sw.json` gained `types: ["vite/client"]`, because the worker now imports `notificationText.ts` and `brand.ts`, which read `import.meta.env`.

**Opening the target** (`usePushOpen`, mounted in `AppShell` with the same handlers as the bell)
- `routeNotificationTarget` was **extracted** from `useNotificationBellData.onSelect` (same behaviour, now shared). The bell still marks read and closes its popover, then calls it; `usePushOpen` marks read, then calls it. The bell's existing tests still prove the routing.
- Two ways in: the URL parameters of a window the worker opened (read once, then removed with `replace`), and a `push-open` message to a window that was already open. A session cannot be opened through a URL (it is a shell modal), which is why the open window is messaged and not navigated.
- Signed out, the sign-in redirect drops the parameters: the tap opens the app and nothing more (accepted, no redirect plumbing).

**Subscription** (`usePushSubscription`, mounted once in `AppShell`)
- `status` is recomputed on every render, never stored: `loading | unsupported | unavailable | ios-install | denied | off | on`. `unsupported` also covers "no service worker registered" (the dev server and the e2e runs register none, so the section is hidden there). `unavailable` is the server's 503 `PUSH_NOT_CONFIGURED` (or a failed key read).
- `enable()` asks for permission only from the switch, subscribes with the server's key, PUTs `{endpoint, keys, locale}`; if the server refuses, the browser subscription is removed again and the section shows `errors:codes.<code>` or a generic line.
- `disable()` DELETEs (best effort), unsubscribes the browser, forgets the opt-in.
- **Silent re-register** on load and on a language change; a subscription made with another public key is swapped once per endpoint.
- **Opt-in per account** (`pushOptIn.ts`, one `localStorage` key holding a user id): the silent re-register runs only for the account that turned push on in this browser, so a second person signing in on a shared device is not registered. Not in the original plan; it closes the paths that sign out without `release` (a deactivation, an expired session).
- **Sign-out** calls `release()` first (DELETE + unsubscribe, bounded to 3 s so it can never keep a user from signing out), then `logout()`. Cost: someone who signs out turns push on again after signing back in.

**UI**: `PushNotificationsSection` (presentational, `src/shared/components/`, story per state, test), rendered by `AccountSettingsModal` through the optional `pushNotifications` prop (existing callers unaffected). It acts at once and is not part of Save. `loading`/`unsupported`/`unavailable` render nothing; `ios-install` and `denied` show a hint and no switch; `on`/`off` show the switch (disabled while busy) and a `role="alert"` line after a failed attempt.

**i18n**: `accountSettings.json` (`section.notifications`, `push.*`) and `errors.json` (`PUSH_NOT_CONFIGURED`, `PUSH_ENDPOINT_NOT_ALLOWED`), en and vi; I18N-4 census row added in `documentation/md/I18N_READINESS.md`.

**Design checks (answered at plan time)**: two taps at once are blocked by `isBusy` and the server PUT is idempotent; a failed silent re-register is invisible and the next load retries; a failed sign-out DELETE leaves a server row that the server drops on its first 404/410, the browser subscription being already gone; each status means one thing.

## Differences from the plan

1. **A loop found by a test:** when a fresh subscription still does not match the server key (a browser that reports no key), the re-register effect swapped it again for ever (424 `subscribe` calls in the test). It now swaps at most once per endpoint (`swappedRef`).
2. **Opt-in per account** (above) and **a sign-out e2e test** were added after the plan: writing the mutation list showed that nothing proved "sign-out releases the device".
3. The routing was extracted as a pure `routeNotificationTarget` (exported from `useNotificationBellData.ts`) and `usePushOpen` takes the handlers, instead of `useNotificationBellData` returning an `onOpenTarget`, which would have leaked an extra prop into `<NotificationBell {...bell} />`.
4. **Stale bell badge after a tap (found on the phone, 2026-12-28):** the mark-read mutation only decrements the badge when the row is in the cached list, and a tap usually opens a cold or resumed app that has not loaded it. `usePushOpen` now invalidates the unread-count and list queries when the mark-read request settles (success or failure); two tests in `usePushOpen.test.tsx` fail without it.
5. **First real-phone run (owner's word, 2026-12-28):** a push arrived on an iPhone Home Screen app after the switch was turned on. Re-adding the icon is a new install (permission and subscription gone, switch off), documented in `DEV_PHONE_TESTING_TAILSCALE.md`. Safari tab, Android and the notification tap itself were not run.

## Verification (what was actually run, 2026-12-27)

- `tsc -b` (app, node and service-worker projects) and ESLint on every touched folder and file: clean.
- Vitest, the touched folders (`src/features/notifications`, `PushNotificationsSection`, `AccountSettingsModal`): 21 files, 361 tests passed, and `AccountSettingsModal.test.tsx` 52 passed after its two new tests. New: payload, target, content (every one of the 40 notification types has its own sentence in en and vi), worker, support, subscription (13), `usePushOpen`, the extracted routing, the section.
- **Mutation check, 11 of 11 killed** (`mutate_pwa2.py`, run once and alone, each mutated line compared with its original and every file restored): the payload version gate; the generic notification for an unreadable push; the tap telling an open window what to open; the tap opening the target URL when no window exists; one tag per notification; the opt-in guard of the silent re-register; the key-change swap; re-registering on a language change; removing the browser subscription when the server refuses; stripping the target from the URL; sign-out releasing the device (this one through Playwright).
- **The real worker:** `vite build` bundled the worker (81 kB, i18next + en/vi `enums`); against `vite preview` of that build, Chromium's DevTools protocol (`ServiceWorker.deliverPushMessage`) delivered four pushes to the real `/sw.js` and a recorder on `showNotification` read what it asked the browser to show: the Vietnamese sentence for a comment with its tag and four-field `data`; the English "Bob and 3 others liked your post" for a like aggregate; and the generic "You have a new notification" (no `data`) for a non-JSON body and for `v: 2`. Headless Chromium does not list notifications back (`getNotifications()` stayed empty), so this proves what the worker asks for, not what the OS draws.
- **E2E:** affected specs (`account-push-notifications` new with 6, `a11y`, `account-change-email`, `account-change-password`, `account-deactivate`, `account-settings-unsaved`, `profile-journey`, `user-errors`, `notification-bell`, `auth-journey`, `auth-logout-failed`, `locale`, `pwa-install`), `--workers=1`: **106 passed**; the full `e2e` project runs in CI (the diff touches `src/shared/**` and `e2e/mocks/**`, which would call for a full local run; not run here, by the owner's no-full-suite rule). `client/docs/E2E_OVERVIEW.md` updated.
- **Final re-run after formatting and the mutation runs:** Vitest over `src/features/notifications`, `PushNotificationsSection`, `AccountSettingsModal`, `TopBar`: 22 files, 378 tests passed; `tsc -b` and ESLint clean. Storybook was not opened (each state has a story and the stories typecheck).
- **Visual-regression expectation:** no baselined surface touched, no baseline change expected. The new section renders nothing where no service worker is registered, which is every visual spec (dev server), so `account-settings` and the shell baselines draw the same pixels; the new MSW routes are only reached by the switch; the locale files only gain keys no baselined screen reads. No row added to `BASELINE-UPDATE-10`. Visual regression was not run.

**Not proven here:** a real push from FCM, Mozilla or Apple with real VAPID keys, a real tap on a notification (it cannot be simulated; the click logic is unit-tested with fakes), an installed iPhone app, a real Android device, the box. The first device test is the phone steps in `infra/documentation/DEV_PHONE_TESTING_TAILSCALE.md` § Testing web push on the phone.

**Open follow-ups (none filed as tickets, none needed by this ticket):** the install hint for iOS in the install-button slot (the owner has not decided; this ticket only adds the hint next to the switch); a redirect that remembers the push target across sign-in (named out of scope).
