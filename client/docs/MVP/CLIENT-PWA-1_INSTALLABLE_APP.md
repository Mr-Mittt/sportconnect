# CLIENT-PWA-1 · Installable app (PWA): manifest, icons, app-shell service worker

**Status:** `DONE` (2026-12-26)
**Type:** New Feature
**Depends on:** none
**Filed:** 2026-12-26, owner request "build PWA app version": YourSport should install to the home screen. **Scope change 2026-12-26 (chain split):** the web-push half moved to CLIENT-PWA-2, so this ticket ships on its own and needs no server work.

## What it does

Makes the client an installable web app: a web app manifest (name YourSport, icons 192/512 and a maskable one, theme and background colours from the design tokens, `display: standalone`, start URL `/`), the manifest and icon links in `index.html`, and a service worker built with the Vite PWA tooling that precaches only the offline page (the app cannot work offline, so its shell is not cached). The browser then offers "Install" and the app opens full screen. An in-app install button (a download icon) sits in the top bar right next to the notification bell and uses the `beforeinstallprompt` event; it is hidden when the browser does not offer installing or the app is already installed. The service worker never caches `/api` responses, the auth refresh cookie path or any authenticated data, and a new version replaces the old one on the next load.

Who: any user on a phone or desktop browser. Edge cases: a browser without service worker support (no install entry, nothing breaks), an already installed app (entry hidden), the dev server and the e2e mock server must not register the worker, the Caddy and Vite response headers must let the worker file be served uncached, and sign-out leaves no cached private data. en and vi strings for every new label.

**Scope changes 2026-12-26 (owner, at pickup):** (1) the install entry is a download button next to the bell in the top bar, not a settings row; (2) a basic offline page is in scope (a branded static page, en and vi, with a Retry button, shown when a page load fails because the device is offline).

**Out of scope:** web push and the notification click handler (CLIENT-PWA-2), app-store packaging (TWA, Capacitor), offline API data and offline writes, an in-app "new version available" banner, an iPhone "Add to Home Screen" hint (Safari fires no install event), running the app offline.

**Tests:** component test for the install entry (supported, unsupported, installed; en and vi), a unit test that the service worker's cache rule skips `/api`, the affected e2e specs, a build check that the manifest, icons, `sw.js` and `offline.html` are in the output, a manual run of the production build on localhost (worker registered, offline page shown with the network off), and the baseline impact derived at pickup.

## What was built (2026-12-26)

Approved plan, as built; nothing diverged except that the worker precaches the offline page and its icon only, not an app shell (the app has no offline mode, so a cached shell would only show a broken screen).

- **Manifest and icons:** hand-written `public/manifest.webmanifest` (YourSport, `display: standalone`, `theme_color` `#185fa5`, `background_color` `#f7f7f4`), linked from `index.html` with an `apple-touch-icon` and a `theme-color` meta. Icons `public/icons/icon-192.png`, `icon-512.png` and `icon-maskable-512.png` are rendered from `favicon.svg` by `scripts/generate-pwa-icons.mjs` (the Chromium Playwright already installs, no image library added); the maskable one has the earth at 60 % on `#f7f7f4` so a launcher can crop it. The hex values in the manifest and `offline.html` are the theme tokens' values: those two files are static and cannot use Tailwind.
- **Service worker:** `src/sw.ts` built by `vite-plugin-pwa` (`injectManifest`, `manifest: false`, `injectRegister: false`) into `/sw.js`. Precache: `offline.html` and `icons/icon-192.png` (12 KiB). A page load of the app's own pages (`isAppNavigation`, `src/shared/lib/serviceWorkerRules.ts`) goes to the network; if `fetch` fails the offline page is returned. `/api`, `/ws`, `/images`, `/internal` and `/dev-storage` and any other origin are never touched, so no API, picture or user data is ever cached. `skipWaiting` and `clients.claim`: a new version takes over on the next load, no banner. A separate `tsconfig.sw.json` (WebWorker lib) type-checks it; `tsconfig.app.json` excludes it.
- **Registration:** `registerServiceWorker()` in `main.tsx`, production build only (`import.meta.env.PROD`), once after `load`. The dev server and every e2e run never register it.
- **Offline page:** `public/offline.html`, static and self-contained (icon, title, text, "Try again" button that reloads), en or vi by `navigator.language`.
- **Install button:** `startInstallPromptCapture()` (main.tsx) keeps the browser's `beforeinstallprompt` event (it can fire before React mounts); `useInstallPrompt` reads it with `useSyncExternalStore`; `InstallAppButton` (a download icon, 32 px like the other controls, label "Install the app" / "Cài đặt ứng dụng") is the new `TopBar` slot `installButton`, drawn just before the bell. `AppShell` renders it only while the browser offers installing; `appinstalled` or a used prompt hides it. Safari and Firefox never fire the event, so they never show it (no iPhone hint: out of scope).

No server, no box and no Caddy change: browsers re-fetch `sw.js` on their own, the existing single-page-app fallback serves every new file.

## Verification

- **Unit and component (Vitest):** `serviceWorkerRules.test.ts` (12), `installPrompt.test.ts` (4), `registerServiceWorker.test.ts` (3), `InstallAppButton.test.tsx` (2, en and vi), `TopBar.test.tsx` (the slot sits before the bell), i18n parity suite; `tsc -b` and `eslint` clean. Storybook story `Shared/InstallAppButton` written, not opened in a browser.
- **Mutations (all killed, sources restored):** `/api` and `/internal` removed from the bypass list, the navigation-mode check, the same-origin check, `preventDefault`, `appinstalled` not clearing, the offer not dropped after use, registration outside production, the install slot after the bell: 9 of 9.
- **e2e:** new `e2e/flows/pwa-install.spec.ts` (1 test, 4 steps: no button; a synthetic `beforeinstallprompt` shows it just left of the bell; click prompts once and hides it; `appinstalled` keeps it hidden). Affected specs `pwa-install`, `notification-bell`, `mobile-support-3`, `locale`, `a11y` with `--workers=1`: 50 passed; the spec's DOM typing was then changed (`globalThis` instead of `window`, for the e2e tsconfig) and the new spec alone re-run: passed. Full e2e: CI. Vitest over `src/shared`, `src/app` and `src/features/notifications` (`--maxWorkers=2`): 187 files, 1830 tests passed; `pnpm install --frozen-lockfile` works with the new lockfile (the lockfile diff is large because the new plugin's peer dependencies change pnpm's peer suffixes; `package.json` adds only `vite-plugin-pwa` and three `workbox-*` dev dependencies).
- **Production build, by hand (not part of the suite):** `pnpm build` makes `dist/sw.js` (precache 2 entries), `manifest.webmanifest`, `offline.html`, `icons/`. `vite preview` on localhost with Playwright's Chromium: the manifest answers 200 "YourSport"; `/sw.js` registers and controls the page; with the network off, opening `/posts/1` shows "You're offline" with the button; with the network back, "Try again" loads the app; the only cache is `workbox-precache` holding `/offline.html` and `/icons/icon-192.png`. The preview server was stopped afterwards.
- **Not proven:** a real install on a phone or desktop, the Lighthouse installability audit, the manifest's content type on the box's Caddy (`.webmanifest`; browsers accept any type), iPhone behaviour, the offline page in Vietnamese in a real browser. Check them after the first deploy.

**Visual-regression expectation:** no baselined surface touched, no baseline change expected: the install button needs the browser's install offer, which the dev server and the e2e mock server never produce, and the offline page is outside the app. No `BASELINE-UPDATE-10` row.

**E2E:** affected specs (`pwa-install`, `notification-bell`, `mobile-support-3`, `locale`, `a11y`): 50 passed; full e2e: CI.
