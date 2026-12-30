# E2E Overview

Reference doc for this client's Playwright test suite — how the mock backend starts/stops, what
fixtures exist, and a full catalog of every test case with anything non-obvious flagged. See
`client/CLAUDE.md`'s testing convention for how this fits with the other three test layers
(unit/component, Storybook, visual regression).

**Related docs:** `MSW-1_STANDALONE_MOCK_SERVER.md` (the mock server's design/build history — this doc
is the living reference, that one is the point-in-time implementation record), `AUTH-8_E2E_AUTH_JOURNEY.md`,
`FEED-10_E2E_FEED_GROUPS_JOURNEY.md`, `FEED-12_COMMENT_MODAL_DEEP_LINK.md` (the `/posts/:postId` route),
`HF-11_E2E_HOME_FEED_JOURNEY.md`, `HF-10a/b` (visual-regression harness), `GRP-3_MEMBERS_TAB.md`
(new `group-members.spec.ts` + the first Groups-page block in `a11y.spec.ts`), `GRP-4_INVITE_FRIEND_REAL.md`
(replaces `group-members.spec.ts`'s step 3 with a real search + invite), `GRP-7_INVITATION_APPROVE_ACCEPT_LIFECYCLE.md`
(new `group-invitations.spec.ts` — the merged approval queue + the Invitations section's accept/reject),
`GRP-8_INVITATION_LIFECYCLE_POLISH.md` (extends `group-invitations.spec.ts` with 2 new tests + a new
`seed-join-requests` admin route), `services/chat/docs/MVP/CHAT-10_E2E_MSW_HANDLERS.md` (new
`group-chat.spec.ts`/`direct-chat.spec.ts`, `mocks/handlers/chat.ts`, `mocks/fakeChatSocket.ts` — real,
MSW-backed e2e coverage for the two chat surfaces CHAT-8/CHAT-9 wired up, including the WebSocket-vs-MSW
resolution `friends-journey.spec.ts` had flagged as still open), `CLIENT-SESSION-1_SESSION_UI.md` (new
`matches-journey.spec.ts`, `mocks/handlers/{locations,sessions}.ts` — the real `/matches` page's
create/list/join/leave/cancel journey), `CLIENT-SESSION-4_INVITE_APPROVAL.md` (extends
`matches-journey.spec.ts` with invite/auto-approve create-form fields and a new approval-queue
step 7), `CLIENT-SESSION-5_FAVORITE_LOCATIONS.md` (extends `matches-journey.spec.ts` with a new
favorites round-trip step 8, `mocks/handlers/locations.ts`'s favorite/unfavorite/favorites-list
handlers), `CLIENT-SESSION-6_STANDALONE_DISCOVERY.md` (splits `/matches` into a Discover grid +
collapsible "My sessions" panel; extends `matches-journey.spec.ts` with steps 9-10, new
`mocks/handlers/sessions.ts` `GET /sessions/discover`/`GET /sessions/joined` handlers, and a new
`mockDiscoverableSession` fixture), `CLIENT-SESSION-8_SESSION_COMMENTS.md` (new inline "Discussion"
section + heart button in `SessionDetailModal`; extends `matches-journey.spec.ts` with steps
3b/3c, new `mocks/handlers/sessions.ts` comment + like endpoints, a `deleteSessionCommentIfPresent`
cross-store fallback for `mocks/handlers/feed.ts`'s shared `DELETE /api/posts/comments/:commentId`,
and a new cross-domain `PostService.getSessionPostLikeInfo` batch method backend-side),
`CLIENT-SESSION-9_PARTICIPATION_ACTION.md` (session cards get their own Join/Accept/Cancel/Leave
button, derived from `session.callerParticipation`; extends `matches-journey.spec.ts` with a new
step 5b and disambiguates several existing steps' card-click selectors, `mocks/handlers/sessions.ts`
now attaches `callerParticipation` to every session-returning response; same-day follow-up makes
the Upcoming rail's "View details" open `SessionDetailModal` in place instead of navigating to
`/matches`, rewriting `home-feed-journey.spec.ts` step 6), `CLIENT-SESSION-22_DISCOVER_SEARCH_FILTER_UI.md`
(wires Discover's Date/Location/Time filter pills to the real `GET /sessions/discover`/`GET
/sessions/discover/counts` contract, replacing the old client-side title/location substring filter
and the flat results grid with per-date collapsible sections; rewrites `matches-journey.spec.ts`
step 10 and adds step 10b, new `mocks/handlers/sessions.ts` `GET /sessions/discover/counts` handler
and `title`/`locationId` filtering on `GET /sessions/discover`), `CLIENT-SESSION-23_UPCOMING_HISTORY_SPLIT_AND_SESSION_CARD_POLISH.md`
(splits "My sessions" into "Upcoming sessions" + a collapsed-rows "History" section on the real, participant-scoped
`GET /sessions/upcoming`/`GET /sessions/history` endpoints — replaces the mock's `/sessions/mine` and
`/sessions/joined` handlers, seeds the fixture user's JOINED/INVITED participation rows, simulates a standalone
creator's auto-JOIN, adds the `historyVolume` override + `seedHistoryVolumeOnNextLoad`; rewrites
`matches-journey.spec.ts` steps 3/5/5b/11, adds step 5d and a separate History "Load more" test; adds a
`preparing` state to `app-session-detail-modal.spec.ts`), `CLIENT-SESSION-31_DISCOVER_VISUAL_REGRESSION_AND_BASELINE_REFRESH.md`
(adds `app-discover-panel.spec.ts` + `app-discover-modal.spec.ts` + the `discoverClip.ts` helper — the Discover surfaces'
first visual-regression coverage — and the `discoverVolume` override + `seedDiscoverVolumeOnNextLoad`, which makes
`GET /sessions/discover` page for real), `CLIENT-SESSION-27_ESCAPE_CLOSES_WHOLE_MODAL_INSTEAD_OF_JUST_THE_POPOVER.md`
(adds one `home-feed-journey.spec.ts` test — Escape closes only the open Discover filter popover, not the modal),
`CLIENT-SESSION-32_DISCOVER_MODAL_LOCATION_POPOVER_CLIPPED_AT_375PX.md` (adds one `home-feed-journey.spec.ts` test, run at
375px and 320px — every Discover-modal filter popover stays inside the dialog's box).

---

## 1. Two Playwright projects, one config

`playwright.config.ts` defines three projects sharing one install (AUTH-15 added `theme`; a fourth, real-Keycloak run has its own config, see below):

| Project | `testDir` | Purpose | Run with |
|---|---|---|---|
| `e2e` | `e2e/flows/` | Functional user journeys | `pnpm e2e` |
| `theme` | `e2e/theme/` | AUTH-15: axe / overflow / Tab-order gate for the Keycloak-hosted pages, against the static theme Storybook | `pnpm test:theme` (after `pnpm build-theme-storybook`) |
| `visual-regression` | `e2e/visual/` | Screenshot diffing against committed baselines (incl. the theme pages, `auth-theme.spec.ts`, which also needs the theme Storybook built) | `pnpm test:visual` |

**Real-Keycloak run (AUTH-15).** `playwright.keycloak.config.ts` (`pnpm e2e:keycloak`, specs in `e2e/keycloak/`) is deliberately not a project of the main config, because it needs a Keycloak container. `infra/scripts/run-keycloak-e2e.sh` builds the theme JAR, starts a throwaway Keycloak (:8082, committed realm import + JAR), runs it and tears the container down; the `keycloak-e2e` job in `client-ci.yml` runs the same script. The client runs on its own port (:5175) against the standalone mock server, started with `MOCK_AUTH_ACCEPT_ANY_CODE=1` so `/api/auth/callback` accepts the code Keycloak really issued.

Both run headed locally (visible browser) and headless in CI (`headless: !!process.env.CI`), both use
`fullyParallel: true` (default worker count ≈ half your CPU cores — this project has run with 8
workers locally), and both depend on the same mock backend described below.

---

## 2. The mock backend — how it starts and stops

Network mocking is **not** a browser Service Worker (that was the old MSW-0-era design; replaced by
MSW-1, see `MSW-1_STANDALONE_MOCK_SERVER.md` for why). It's a real, standalone Node HTTP server
(`e2e/mocks/mockServer.ts`) that Playwright starts once, before any test runs, and keeps alive for the
whole suite.

### Startup sequence

`playwright.config.ts`'s `webServer` is an array — Playwright spawns each entry as a child process and
polls its `url` until it responds, before running any test:

```ts
webServer: [
  { command: 'node e2e/mocks/mockServer.ts', url: `${MOCK_SERVER_URL}/__mock/health`, reuseExistingServer: false },
  { command: 'pnpm exec vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: !process.env.CI,
    env: { VITE_API_PROXY_TARGET: MOCK_SERVER_URL } },
],
```

(Calls `vite` directly rather than `pnpm dev -- --port ...` — on this setup pnpm doesn't strip the `--`
separator before forwarding to the `dev` script, so Vite received a literal `"--"` argument and
silently fell back to its default port 5173, ignoring `--port` entirely. `pnpm exec vite` sidesteps
the ambiguity; `package.json`'s `dev` script is just `vite` with no extra flags, so nothing is lost.)

1. **Mock server** (`e2e/mocks/mockServer.ts`) — plain `node:http` `createServer` + `.listen()`, no
   framework. Readiness probe: `GET /__mock/health` → `{"status":"ok"}`, answered the instant
   `.listen()`'s callback fires.
2. **Vite dev server** (`pnpm dev`) — same dev server a developer would run by hand, except on its own
   dedicated port (**5174**, not 5173 — deliberately distinct from plain `pnpm dev` so this
   Playwright-managed instance can never collide with a developer's own concurrent dev session), and
   Playwright passes it `VITE_API_PROXY_TARGET` pointing at the mock server. `vite.config.ts` reads
   that env var for its `/api` proxy target, falling back to `http://localhost:8080` (the real
   backend) when unset — so a bare `pnpm dev` run outside Playwright is completely unaffected by any
   of this. **CHAT-10:**
   also passes `VITE_CHAT_PROXY_TARGET`, the equivalent for the separate `/api/chat` proxy entry
   (chat is its own backend, `services/chat`, normally `:8090` — without this it silently targeted a
   real chat service that doesn't exist in CI/most local setups, and every `/api/chat/**` e2e request
   404'd or connection-refused). Both env vars point at the **same** mock server process — the chat
   MSW handlers (`handlers/chat.ts`) are matched against bare paths (`/conversations/...`), the same
   prefix-stripped shape `vite.config.ts`'s `/api/chat` rewrite already produces for the real service,
   so no separate mock-server instance or route-prefix special-casing is needed.

The **mock server** is never reused (`reuseExistingServer: false`, CLIENT-SESSION-68): a leftover one has the old handlers, so a new
handler answered 404 and the failure looked like an app bug. If the port is taken Playwright now stops at once; kill the straggler
(`netstat -ano | findstr :9876`) and run again. The **Vite server** keeps `reuseExistingServer: !process.env.CI` — locally, if something is
already answering on 5174, Playwright reuses it; in CI that is always `false`.

**Gotcha, hit for real repeatedly (MSW-1's own verification, CLIENT-SESSION-3, CLIENT-SESSION-9,
FEED-3, GRP-2, GRP-8):** if a previous `pnpm e2e`/`pnpm dev` run gets interrupted (Ctrl+C, crashed
shell, or — in a sandboxed/background tool environment — a command timeout that moves the process to
the background without letting Playwright's own teardown run) without its child processes dying,
`reuseExistingServer` will happily reuse the stale one on the next run, including a *stale Vite
instance still proxying to the old target*. Symptom: every request 500s with a generic Vite error
page, not a mock-server JSON error, or (pre-fix) a login that inexplicably fails with "Invalid email
or password" against a stale server that never got the current run's mock state. Fix: `netstat -ano |
findstr :5174` (or `:9876` for the mock server) and kill the stragglers before re-running.

**Distinct port (5174, not 5173) + `--strictPort`:** this Playwright-managed Vite instance runs on
its own dedicated port so it can never collide with a developer's own concurrent `pnpm dev` session,
and `--strictPort` makes it fail loudly if 5174 is already taken rather than Vite's default behavior
of silently trying 5175/5176/... next — which used to cause Playwright to poll the *wrong* server's
health check while a stale process sat on the port it actually wanted. This does **not** eliminate
the stale-process gotcha above (an orphaned process from a previous run still gets reused by
`reuseExistingServer` on the *same* dedicated port) — it only removes port drift and collision with a
real dev session as contributing factors.

### Request handling

The mock server reuses the **exact same** `handlers` array every consumer imports
(`e2e/mocks/handlers/index.ts`) via `msw`'s own exported `getResponse(handlers, request, { baseUrl })`
— the same matching/resolution engine `setupWorker`/`setupServer` use internally, just driven directly
against a real Node `Request` built from the incoming HTTP request. No new dependency (`getResponse`
ships in the `msw` package this project already depends on).

- `/__mock/**` paths are intercepted before `getResponse` — this is the **admin API** (below).
- Everything else is matched against `handlers`; an unmatched `/api/**` path 404s (there's no "real
  backend to bypass to" during e2e runs — Vite only proxies `/api` to the mock server for these two
  projects).
- `Response.headers.getSetCookie()` is used specifically for `Set-Cookie` — iterating `Headers`
  normally combines multiple `Set-Cookie` entries into one comma-joined string, which is invalid for
  cookies (commas are legal inside a single cookie's `Expires` attribute).

### Session isolation

One server process serves every test/worker concurrently. Without isolation, two tests running at the
same time would corrupt each other's state (`feed.ts`'s `postsState` etc.) — this was a real design gap
found during MSW-1, not something the original ticket anticipated.

**How it works:** `e2e/mocks/test.ts`'s custom `test` fixture generates a unique `mockSessionId` per
test (`testInfo.testId` + `testInfo.repeatEachIndex`) and attaches it via
`context.setExtraHTTPHeaders({ 'x-e2e-session-id': id })` **before** `page` is created — so even the
test's very first request carries it. Every stateful handler
(`e2e/mocks/handlers/{feed,groups,sport}.ts`) resolves its working data through
`e2e/mocks/sessionStore.ts`'s `createSessionStore()` (a lazily-initialized `Map<sessionId, T>`) keyed
by that header, instead of a bare module-level `let`.

The session is reset server-side (`POST /__mock/sessions/:id/reset`) after each test automatically —
bounds memory over a long run and guarantees no cross-test bleed even if two tests happen to reuse a
similar-looking id (they can't; ids are unique per test already, this is defense in depth).

**Import for any new stateful mock handler:** use `createSessionStore`, never a module-level `let` — a
bare `let` will work fine in isolation and then silently corrupt under parallel workers, exactly the
class of bug this section exists to prevent.

### Admin API (`/__mock/*`)

Test-side code (mostly `fixtures.ts`) drives the mock server directly via Playwright's `request`
fixture or a plain `fetch()` — no more browser-JS injection.

| Route | Method | Purpose |
|---|---|---|
| `/__mock/health` | GET | Playwright's readiness probe |
| `/__mock/sessions/:id/reset` | POST | Reset one session's state + overrides + request log to defaults |
| `/__mock/sessions/:id/requests` | GET | The session's request log (`{method, path, timestamp}[]`) — proves a request actually reached the mock server |
| `/__mock/sessions/:id/seed-paginated-feed` | POST | Replace the session's feed with the 21-post pagination fixture (`paginatedFeedFixture.ts`) |
| `/__mock/sessions/:id/seed-my-place` | POST | Give the test user a place (Vietnam, Hanoi: country 1, region 101, the one the leaderboard mocks serve boards for) — CLIENT-SESSION-71 |
| `/__mock/sessions/:id/override/:name` | POST | Flip one `SessionOverrides` flag on (see `overrides.ts`) |

Override names: `feedError`, `feedEmpty`, `broadcastsError`, `groupsError`,
`refreshExpired`, `sportProfilesEmpty`, `createPostFailOnce` (this last one self-consumes — only the
*next* `POST /posts` for that session fails, then reverts to normal).

### Shutdown

Playwright owns the child processes it spawned and terminates them when the run ends (finished, error,
or Ctrl+C). `mockServer.ts` has no custom signal handler — an unhandled `SIGTERM` just kills the
process, which is fine here: all state is in-memory `Map`s with nothing to drain (no DB connections, no
open files).

---

## 3. Directory structure

```
e2e/
  keycloak/                  # AUTH-15: real-Keycloak run (own config, playwright.keycloak.config.ts)
    redirect.spec.ts
    keycloakAdmin.ts         # admin REST helpers: test user, placeholder providers, client redirect origin
  theme/                     # AUTH-15: `theme` project (static theme Storybook)
    auth-theme-a11y.spec.ts
  flows/                     # `e2e` project specs
    smoke.spec.ts
    region-community-line.spec.ts
    home-feed-journey.spec.ts
    home-feed-session-announcement.spec.ts
    a11y.spec.ts
    auth-journey.spec.ts
    feed-groups-journey.spec.ts # FEED-10, CLIENT-MODAL-1
    group-settings.spec.ts
    group-statistics-setting.spec.ts # CLIENT-SESSION-60
    group-stats-reset.spec.ts        # CLIENT-SESSION-82
    group-fund.spec.ts # CLIENT-GROUP-FUND-1
    group-fund-tasks.spec.ts # CLIENT-GROUP-FUND-2
    group-recurrence-form.spec.ts # CLIENT-GROUP-SESSION-5
    group-members.spec.ts
    group-session-shortcut.spec.ts # CLIENT-GROUP-SESSION-1
    group-sessions-tab.spec.ts # CLIENT-GROUP-SESSION-2
    group-discovery.spec.ts   # CLIENT-GROUP-DISCOVERY-1
    join-group-dialog.spec.ts # CLIENT-GROUP-DISCOVERY-1
    group-invitations.spec.ts
    friends-journey.spec.ts
    msw-setup.spec.ts
    post-deep-link.spec.ts
    group-chat.spec.ts        # CHAT-10
    direct-chat.spec.ts       # CHAT-10
    matches-journey.spec.ts   # CLIENT-SESSION-1/CLIENT-SESSION-4/CLIENT-SESSION-5/CLIENT-SESSION-6/CLIENT-SESSION-8/CLIENT-SESSION-9/CLIENT-SESSION-17/CLIENT-SESSION-22/CLIENT-SESSION-23
    session-form-layout.spec.ts # CLIENT-SESSION-34
    session-results.spec.ts   # CLIENT-GL-38, CLIENT-GL-39
    session-ranked-games.spec.ts   # CLIENT-SESSION-54
    profile-statistics.spec.ts   # CLIENT-SESSION-41
    group-statistics.spec.ts     # CLIENT-SESSION-65, 42, 56
    leaderboard.spec.ts          # CLIENT-SESSION-42
    group-stats-config.spec.ts   # CLIENT-SESSION-62
    group-geo.spec.ts            # CLIENT-GROUP-GEO-1
    group-seasons.spec.ts        # CLIENT-SESSION-43, 67
    group-season-sessions.spec.ts # CLIENT-SESSION-67
    group-season-statistics.spec.ts # CLIENT-SESSION-68, 56
    session-season-area.spec.ts  # CLIENT-SESSION-67
    session-thread-tags.spec.ts # CLIENT-GL-50
    session-share.spec.ts     # CLIENT-SESSION-49
    session-visibility.spec.ts # CLIENT-SESSION-52
    post-tags.spec.ts           # CLIENT-GL-50 part 2
    post-pictures.spec.ts       # CLIENT-MEDIA-4
    pwa-install.spec.ts         # CLIENT-PWA-1
    account-push-notifications.spec.ts # CLIENT-PWA-2
    user-info-card.spec.ts      # FRIEND-4
    timestamps-time-zone.spec.ts # C13 slice 1 (browser in UTC+7)
    notification-bell.spec.ts # CLIENT-NOTIF-1, CLIENT-NOTIF-5, CLIENT-NOTIF-7, CLIENT-GROUP-NOTIF-1
    admin-route-guard.spec.ts # ADMIN-1, ADMIN-4
    admin-sports.spec.ts      # ADMIN-2, ADMIN-4
    admin-sports-statistics.spec.ts # SPORT-19
    admin-import.spec.ts      # CLIENT-ADMIN-IMPORT-1
    admin-feedback.spec.ts    # CLIENT-FEEDBACK-2
    profile-journey.spec.ts   # PROFILE-8
    locale.spec.ts            # CLIENT-I18N-1, CLIENT-I18N-7, CLIENT-I18N-8, CLIENT-I18N-9, CLIENT-I18N-10, CLIENT-I18N-11, CLIENT-I18N-12
    error-handling.spec.ts    # CLIENT-ERR-1
    auth-errors.spec.ts       # CLIENT-ERR-2
    auth-reactivate.spec.ts   # AUTH-10
    auth-logout-failed.spec.ts # AUTH-14
    account-change-password.spec.ts # ACCOUNT-3
    feedback.spec.ts          # CLIENT-FEEDBACK-1
    session-reminders.spec.ts # CLIENT-SESSION-85
    account-change-email.spec.ts # ACCOUNT-7
    account-deactivate.spec.ts # ACCOUNT-4
    account-settings-unsaved.spec.ts # ACCOUNT-5
    complete-profile.spec.ts  # AUTH-16
    user-errors.spec.ts       # CLIENT-ERR-3
    sport-errors.spec.ts      # CLIENT-ERR-4
    group-errors.spec.ts      # CLIENT-ERR-5
    post-errors.spec.ts       # CLIENT-ERR-6
    session-errors.spec.ts    # CLIENT-ERR-7
    chat-errors.spec.ts       # CLIENT-ERR-9
  visual/                    # `visual-regression` project specs
    app-home-feed.spec.ts
    app-groups.spec.ts        # GRP-10
    app-session-detail-modal.spec.ts  # CLIENT-SESSION-12/CLIENT-SESSION-23
    app-session-results.spec.ts       # CLIENT-GL-38
    app-profile-statistics.spec.ts    # CLIENT-SESSION-41
    app-group-statistics.spec.ts      # CLIENT-SESSION-65
    app-leaderboard.spec.ts           # CLIENT-SESSION-42
    app-discover-panel.spec.ts  # CLIENT-SESSION-31
    app-discover-modal.spec.ts  # CLIENT-SESSION-31
    discoverClip.ts           # CLIENT-SESSION-31 — shared helpers (clipAround, settle, pinDiscoverCountsToDate), not a spec
    app-create-session-modal.spec.ts  # CLIENT-SESSION-12
    app-notification-bell.spec.ts  # CLIENT-NOTIF-2
    app-profile.spec.ts       # PROFILE-7
    app-sport-reactivate.spec.ts  # SPORT-12
    account-settings.spec.ts  # AUTH-13
    __screenshots__/         # committed baselines (Linux-rendered, see §6)
  mocks/
    mockServer.ts            # the standalone Node HTTP server
    mockServerConfig.ts       # shared port/URL/header-name constants
    sessionStore.ts           # generic per-session state map
    keycloakStub.ts           # AUTH-14 — browser-level stand-in for Keycloak's hosted pages (signIn helper)
    overrides.ts              # per-session error/empty/expired/history-volume flags
    paginatedFeedFixture.ts   # the 21-post pagination fixture builder
    test.ts                   # custom `test` — session header wiring
    fixtures.ts                # shared mock data + spec-facing helper functions
    fakeChatSocket.ts          # CHAT-10: fake in-page WebSocket for chat's real-time push
    handlers/
      index.ts                 # combines all handler arrays
      adminImport.ts           # CLIENT-ADMIN-IMPORT-1 — POST /sessions/import/preview and /sessions/import (SESSION-70), group 46, location 7
      auth.ts
      feed.ts
      groups.ts
      sport.ts
      friends.ts
      chat.ts                   # CHAT-10 — a separate backend (services/chat), bare paths, no ApiResponse<T> envelope
      locations.ts               # CLIENT-SESSION-1
      sessions.ts                # CLIENT-SESSION-1
      notifications.ts           # CLIENT-NOTIF-1, CLIENT-NOTIF-5, CLIENT-NOTIF-7
      preferences.ts              # CLIENT-I18N-1 — GET /users/me/preferences, language: null
      reference.ts                # CLIENT-REF-1 — languages/countries/regions/resolve (missed in this listing at the time, added retroactively by CLIENT-REF-2)
```

---

## 4. Commands

| Command | What it does |
|---|---|
| `pnpm e2e` | Runs the `e2e` project (all specs in `e2e/flows/`) |
| `pnpm e2e <substring>` | Filters to spec files matching the substring, e.g. `pnpm e2e auth-journey` |
| `pnpm test:visual` | Runs the `visual-regression` project (build the theme Storybook first: `pnpm build-theme-storybook`) |
| `pnpm build-theme-storybook` | AUTH-15: builds `keycloak-theme/storybook-static` (served on :6007 by `e2e/mocks/staticServer.ts`) |
| `pnpm test:theme` | AUTH-15: runs the `theme` project |
| `pnpm e2e:keycloak` | AUTH-15: runs `playwright.keycloak.config.ts` against a Keycloak already up at `KEYCLOAK_URL`; normally via `infra/scripts/run-keycloak-e2e.sh` |
| `pnpm exec playwright test --project=e2e --repeat-each=N` | Repeats every test N times — the standard way to verify something flake-free (used to confirm MSW-1's reload-persistence fix at N=10) |
| `pnpm exec playwright test --project=e2e --grep "<pattern>"` | Filters by test title regex, combinable with `--repeat-each` |
| `pnpm exec playwright test --project=visual-regression --update-snapshots` | Regenerates baselines locally (don't commit Windows-rendered ones — see §6) |

---

## 5. Shared fixtures reference (`e2e/mocks/fixtures.ts`)

The single logged-in test user, unless a spec explicitly overrides via an admin-API helper:

| Fixture | Value | Notes |
|---|---|---|
| `mockUser` | Jordan Lee, `jordan@example.com` | `id: '11111111-...'` |
| `mockAdminUser` | Alex Admin, `admin@example.com` | **ADMIN-1:** `id: '22222222-...'`, `roles: ['USER', 'ADMIN']` — the only fixture holding ADMIN. Deliberately holds USER too, matching how a real admin is provisioned (registration grants USER, ADMIN is added on top) |
| `mockPassword` | `password123` | Shared by both accounts — they differ only by email and roles |
| `mockSportProfiles` | Badminton(1)/Pickleball(3) | **SPORT-3:** every sport the real MVP catalog serves (A6) — the old "3-sport cap" (Soccer/Basketball/Tennis) is no longer representable at all with only 2 real sports. **SPORT-5:** specs no longer assert `aria-disabled` for this state; they assert the dialog it now opens. The fixture still supplies the "every available sport already held" condition both depend on. **PROFILE-8:** Badminton is the only one with an attribute schema (see `defaultAttributeSchemas()` in `sport.ts`); `PUT /api/sports/profiles/:profileId` (new this ticket) merges a saved `attributes` object into the existing one rather than replacing it, mirroring the real service. **SPORT-7:** that schema is now v3 (nested `groups`) — a loose `gear/racketBrand` STRING plus a nested `gear/rackets/stringTension` NUMBER sub-group; attribute values are path-keyed. **CLIENT-SESSION-19:** the `gear` group also carries `ownedRackets`/"Rackets you own", a `DEFINITION_LIST` referencing a `Racket` definition (`model` STRING required + `weight` NUMBER) via the document's `definitions` registry — starts empty, exercised by `profile-journey.spec.ts` step 5b's add-via-modal flow. **CLIENT-SESSION-15 / CLIENT-SESSION-17:** Badminton also has a *session* attribute schema (`defaultSessionAttributeSchemas()` / `GET /api/sports/1/session-attribute-schema`) — post-A23 it carries **two `#ref` nodes** each with a `cardinality`: `racketModel` (`LIST`, `prefillKey: gear/racketModels`) and `racketBrand` (`SINGLE`, `prefillKey: gear/racketBrand`), plus one own node with a `defaultValue`; Pickleball has none. The Badminton profile fixture stocks `attributes.gear/racketModels` with two entries (choices for the `LIST` `#ref`) and leaves `gear/racketBrand` empty (so the `SINGLE` `#ref` shows the "Other… only" state) — neither key is in the *profile* attribute schema, so the profile Settings tab doesn't render them |

Posts (all owned by `mockUser` unless noted) — `sportId` 1 = Badminton, 3 = Pickleball
(SPORT-3 — was 5 = Soccer/6 = Basketball before the real catalog shrank to 2 sports, A6):

| Fixture | id | Type | Notes |
|---|---|---|---|
| `mockPost` | 1 | `USER_FEED` | "Great match today! #fridayrun" — `likeCount: 3`, `commentCount: 1` — Badminton |
| `mockGroupPost` | 2 | `GROUP_POST` | belongs to `mockGroup` — Badminton |
| `mockBroadcastPost` | 3 | `GROUP_BROADCAST` | belongs to `mockGroup`, `broadcastEndTime: hoursFromNow(24)` (always active) |
| `mockBasketballPost` | 4 | `USER_FEED` | owned by **Priya Shah** (a friend, not `mockUser`) — the "no delete menu on someone else's post" case — Pickleball (name unchanged since SPORT-3, only its sportId/sportName fields did) |
| `mockExpiredBroadcastPost` | 5 | `GROUP_BROADCAST` | belongs to `mockGroup`, `broadcastEndTime: hoursAgo(24)` — proves the expiry filter is real |

Groups:

| Fixture | id | sportId | `currentUserRole` | Notes |
|---|---|---|---|---|
| `mockGroup` | 1 | 1 (Badminton) | `group_member` | "Friday Night Football" (display name unrelated to real sportId, unchanged by SPORT-3) |
| `mockOwnedGroup` | 3 | 3 (Pickleball) | `group_owner` | "Weekend Tennis Ladder" — the owner/admin broadcast-toggle fixture, also GRP-2's Settings-tab fixture |
| `mockPublicGroup` | 2 | 3 (Pickleball) | n/a (not joined) | "Riverside Hoopers" — the "request to join" fixture. **SPORT-3:** now the same sport as `mockOwnedGroup` (only 2 real sports exist) — harmless, no test examines both groups' sports together |

`mockHashtag`: `fridayrun`, `usageCount: 12`. `mockComment`: one root comment on `mockPost` (matches its
`commentCount: 1`). `mockGroupSettings`: settings for `mockOwnedGroup` (`groupTypeName: 'DEFAULT'`,
all three toggles off except `allowMemberPosts`) — the only group with a `groupSettingsState` entry in
`groups.ts`'s handler session (any other groupId 404s `GET/PUT .../settings`). `mockGroupInfo`:
rules/schedule for `mockOwnedGroup` (both `null` by default — empty-state fixture), same
one-group-only keying as `mockGroupSettings` (`groupInfoState`, `GET .../info`) — written via
`PUT /api/groups/:groupId` (`groups.ts`'s handler also had no coverage for this endpoint at all
before GRP-2 added rules/schedule; it now updates both `userGroupsState` and `groupInfoState`).
`mockSentInvitation`: an in-flight invitation to "Robin Park" for `mockOwnedGroup`, `pending_owner`.
GRP-4 adds a stateful `POST /api/groups/:groupId/invitations` to `groups.ts` — appends to
`sentInvitationsState`, 400s "User is already a member of this group" for an existing member,
returns the existing invitation idempotently (201) for a re-invite; the not-friends/
`allowMemberInvites`-off 400s aren't simulated since the client already filters non-friend results
out before an invite is reachable.

GRP-7 adds two more invitation fixtures, kept deliberately separate from `mockSentInvitation`'s state:
`mockGroupInvitation` — a `pending_owner` invitation for `mockOwnedGroup`, sent by **Sam Ito** (the
group's admin, `mockGroupMembers[1]`), not the test user — post-B11, an owner/admin's own invite
skips `pending_owner` entirely, so the only invitation that can realistically sit in the
owner-approval queue is one a peer member sent. Backs `groupInvitationsState`/`GET
.../invitations` (the owner/admin's merged-queue source, distinct from `sentInvitationsState`/`GET
.../invitations/sent`). `mockReceivedInvitation` — a `pending_user` invitation addressed to the
test user for `mockPublicGroup` ("Riverside Hoopers", Pickleball, not yet joined), from **Priya
Shah**. Backs `userPendingInvitationsState`/`GET /invitations/user` — `GroupDiscoveryPanel`'s
"Invitations" section. Accepting it (`PUT .../accept`) synthesizes a full `Group` from the matching
`publicGroupsState` entry and prepends it to `userGroupsState`, same "mutate state so a refetch
reflects it" pattern as every other stateful handler here; approving/declining
`mockGroupInvitation` (`PUT .../approve` or `.../decline`) only removes it from the queue — it does
**not** add a member, matching real backend semantics (approving only moves `pending_owner` →
`pending_user`; membership needs the invitee's own accept). Real backend B11 short-circuits
(approve/accept jumping straight to `accepted` when the other flow already has a pending row for the
same person) aren't simulated here, same precedent as the not-friends/`allowMemberInvites` 400s
above.

**Timestamps are never hardcoded** — `hoursAgo`/`hoursFromNow` (`src/shared/lib/mockClock.ts`) compute
relative to load time. A hardcoded broadcast expiry date drifting into the past (and silently breaking
the "active" assumption) is a real bug this project has hit before — don't reintroduce it.

Friends (FRIEND-1) — `friends.ts`'s own small `KNOWN_USERS` directory resolves `GET /users/:userId`
and `GET /users/search` for every id these fixtures reference, plus the Add-mode-only stranger below.
**SPORT-11:** each `KNOWN_USERS` entry now carries `activeSportIds` (U15 — sport ids matching
`sport.ts`'s `mockSportCatalog`, Badminton=1/Pickleball=3), and `GET /users/:userId` returns it on
the `UserInfoResponse` body — that field, not the removed `GET /api/sports/profiles/user/:userId`,
is what `FriendProfilePanel`'s sport-pill row is sourced from now (`useUserInfo` runs for every
selection, known friends included). The caller's own sport reads moved to the caller-scoped
`GET /api/sports/profiles` (A22) — `sport.ts`'s handler dropped its `/user/:userId` path segment.

| Fixture | id | Notes |
|---|---|---|
| `mockFriend` | `priya-shah` | Same person as `mockComment`'s commenter — an accepted friend, renders under Friends (no Online/Offline split, no presence system exists). GRP-4 reuses it as `group-members.spec.ts`'s invitable-friend fixture — not a member/not already invited to `mockOwnedGroup` |
| `mockIncomingFriendRequest` | `req-incoming-1`, sender `hana-kim` | Sent TO the test user — Friend Requests row + the profile panel's Accept/Decline action bar |
| `mockSentFriendRequest` | `req-outgoing-1`, receiver `diego-alvarez` | Sent BY the test user — Friend Requests row + the profile panel's "Waiting for response" status and "Cancel request" button (CLIENT-NOTIF-5) |
| `mockSearchResultUser` | `owen-clarke`, `friendshipStatus: 'NONE'` | Only reachable via Add mode's directory search, never in the default friend list |

`mockMyProfile` (**PROFILE-7**): the test user's own full `UserResponse` (`fixtures.ts`) — `GET
/api/users/:userId` special-cases `userId === mockUser.id` to return this instead of resolving
through `KNOWN_USERS`'s narrow `FriendUser` shape, since `/profile`'s `useMyProfile`/`ProfileHeader`/
`EditProfileModal` need the full row for the caller's own id. **PROFILE-8** made this session-scoped
(`myProfileState`, seeded from `mockMyProfile`) and added `PUT /api/users/:userId/profile`, so an
Edit Profile save actually changes what the next `GET` returns — PROFILE-7 never needed this (its
baselines only ever exercised a clean load, no save). **CLIENT-REF-3:** `countryId`/`regionId`/
`regionName` are all `null` by default (the legacy `country: 'USA'` free text was never matched to
a real country) — deliberately exercises the empty Country select (legacy text, no hint) and the no-region-segment handle
line by default; `profile-journey.spec.ts` step 6 picks a real country/region/language itself.

---

## 6. Full test case catalog

### `e2e/flows/mobile-support-3.spec.ts` (CLIENT-MOBILE-SUPPORT-3, 8 `test()`s, seven at 375 px and one at 1280 px)
- **375 px:** the top bar and main nav stay at the top after the page scrolls; Profile has an 80 px avatar, an icon-only Edit profile that keeps its accessible name, and all tabs on one line; Groups has the pills on one line, and on the Chat tab no right rail, no Next session shortcut, the composer inside the viewport and the page scroll frozen; the Account menu's Profile item opens `/profile`.
- **375 px, on `/`, `/groups` and `/profile`:** the hidden sport pill row leaves no margin or height behind.
- **1280 px:** the same Profile item works and the bars are not pinned (`position: static`).

### `e2e/flows/smoke.spec.ts`

| Test | What it checks | Notes |
|---|---|---|
| `shell renders and NavTabs navigate between routes` | Seeds session → Home Feed heading + "SportHub" title visible → click Friends tab → Friends heading + `/friends` URL → click Home tab → back to Home Feed | Baseline shell smoke test, no edge cases |

### `e2e/flows/region-community-line.spec.ts` (SPORT-20)

| Test | What it checks | Notes |
|---|---|---|
| `the region line shows the active sport count, follows a sport change and is hidden without a sport selector` | A user in Vietnam / Ho Chi Minh City (`seedUserInRegionOnNextLoad`) sees `Vietnam – Ho Chi Minh City · N players` under the wordmark on Home Feed; clicking another sport pill changes the text; on Friends (no sport selector) the line is gone | The count comes from the MSW `GET /api/sports/profiles/region-count` handler (128 / 57 / 9 per sport id in region 102, 0 elsewhere) |
| `below md the line drops the country and sits on its own row under the bar; there is no search button` | At 375px: `Ho Chi Minh City · N players` visible, `Vietnam –` hidden, no `Search` button, and the line is below the account menu button | SPORT-20 follow-up |
| `a user with no region sees no line` | The default fixture user has no country or region: no line on Home Feed | Why no existing visual baseline changes |

### `e2e/flows/home-feed-journey.spec.ts` (HF-11, one main `test()` with 8 steps, plus three separate `test()`s)

Uses the **default** 3-post fixture set (`mockPost`/`mockGroupPost`/`mockBasketballPost`); the main test calls `seedMyPlace(mockSessionId)` first (CLIENT-SESSION-71: the rail's leaderboard card reads my place, and the default profile has none).

| Step | What it checks | Notes |
|---|---|---|
| 1. load | Badminton (the first profile) is the active pill → `mockGroupSession` ("Friday 5-a-side", seeded JOINED) renders in Upcoming, `mockDiscoverableSession` renders in the Discover region, Pickleball's "Sunday pickup run" does not; **CLIENT-SESSION-71:** the rail's last card is the Leaderboard (3 rows of the Badminton region board, subtitle names the sport), and Trending hashtags and Group broadcasts are gone | |
| 2. Pickleball pill | Feed filters to 1 (Priya Shah's post); Upcoming Matches filters to **2** (`mockSession` + `mockOwnedGroupSession`, both Pickleball); the Leaderboard card's subtitle now names **Pickleball** (CLIENT-SESSION-71) | **SPORT-3:** renamed from "Basketball pill" — with only 2 real sports, `mockSession`/`mockOwnedGroupSession` now share Pickleball, so the matches count is 2, not 1 (the old "one session per sport" 1:1:1 split isn't representable). Trending/broadcasts are deliberately global, not sport-scoped (HF-5/HF-6 resolved open question). Unaffected by CLIENT-SESSION-12 — both new sessions are Badminton |
| 3. "All" | Filters clear back to 3 articles, **4** match CTAs | CLIENT-SESSION-12, same as step 1 |
| 4. like toggle | `likeCount` 3→4→3, `aria-pressed` flips | Optimistic — no network wait asserted |
| 5. hashtag click | Opens `HashtagPostsModal` with 2 matching posts (`mockPost`+`mockGroupPost`, both tagged `fridayrun`); reachable from an inline post tag (the Trending row, a second way in, was removed by CLIENT-SESSION-71); Escape closes it; **no URL change** | Modal, not a route — user decision, see FEED-6's delta |
| 6. match CTA | "View details" opens `SessionDetailModal` in place, no URL change → Close returns to the rail | CLIENT-SESSION-9 (same-day follow-up): previously navigated to `/matches?session={id}`, switching the user away from Home Feed — now reuses the page's own `discoverModalData.onViewDetails`, same as clicking a card inside the Discover modal. Matches come from `mocks/handlers/sessions.ts`'s default session fixture set (CLIENT-SESSION-12: grew from 3 to 5 upcoming sessions, rail still caps display at 4) |
| 7. "Add sport" | Pill is **not** `aria-disabled`; clicking it opens `NoSportsToAddDialog` ("Nothing left to add"), dismissed with OK | **SPORT-5 reverses HF-2 here** — this step previously asserted `aria-disabled="true"`. A disabled control cannot explain itself, so the pill now always fires, re-reads the catalogue, and states the outcome. **SPORT-3:** still relies on the fixture user holding a profile for every sport the live catalog serves (2), not a numeric "3-sport cap" |
| 8. delete | "..." menu only on the caller's own post (not Priya Shah's); delete removes it, count 3→2 | |

**Separate tests — Time/Location popover regressions, CLIENT-SESSION-22 Delta 2 + CLIENT-SESSION-29:**

| Test | What it checks | Notes |
|---|---|---|
| `the "Join a match" modal's Time filter popover is actually clickable` | Seeds empty upcoming matches (`seedEmptyUpcomingMatchesOnNextLoad`, new `sessionsEmpty` override) → "Join a match" → `SessionDiscoverModal` opens with a real discoverable session card rendered → opens the Time filter, clicks "Before", asserts `aria-pressed="true"` and the trigger label updates | Found live: a *modal* `Dialog` sets `pointer-events: none` on `<body>`, restoring `auto` only on its own Content — `Popover`'s portaled content is a sibling of that Content, not a descendant, so clicks passed through to the session card underneath. Fixed at `shared/ui/popover.tsx` (`pointer-events-auto`). jsdom can't reproduce this class of bug (couldn't even get the popover to report `open` reliably nested in a real Dialog) — real-browser-only regression coverage. Two related findings from the same investigation, filed as **CLIENT-SESSION-27** (Escape closes the whole Dialog too — still open) and **CLIENT-SESSION-28** (the Location filter's search input can't be typed into in this modal — fixed below, CLIENT-SESSION-29) |
| `the "Join a match" modal's Time/Location popovers stay focused and typeable` | Selects the Badminton pill → "Join a match" → opens the Time filter, clicks Before, clicks the Hour input, asserts it stays focused, fills `05`, blurs, asserts the value stuck and the trigger label updated → closes it, opens the Location filter, asserts the search input stays focused and a typed value sticks | **CLIENT-SESSION-29:** root-caused both this ticket's own "Time filter doesn't auto-apply on hour/minute edit" bug and CLIENT-SESSION-28's search-input bug to the exact same cause — Dialog's `FocusScope` trap treats a `Popover`'s `document.body`-portaled content as "escaped the boundary" (`container.contains(target)` is `false`) and yanks focus back on every `focusin`. Fixed at the shared primitive: new `shared/ui/floatingPortalContainer.ts` context — `DialogContent` provides its own Content DOM node, `PopoverContent` portals into it (`Popover.Portal`'s own `container` prop) instead of `document.body` whenever available, so the popover becomes a real DOM descendant and the trap never fires. Confirmed live before writing this test that both symptoms reproduced (`document.activeElement` went `null` on click) and that the fix resolves both, with no popover clipping/mispositioning despite the Dialog's `overflow-hidden`/`transform` (Radix Popper's `strategy: 'fixed'` accounts for a transformed containing block). CLIENT-SESSION-27's Escape bug is untouched — confirmed it's a different Radix subsystem (`DismissableLayer`'s mount-order layer stack, not `FocusScope`'s DOM-containment check) |
| `tabbing out of the Time filter's Hour input keeps the popover open with results on screen` | Routes `/sessions/discover` with `startTime`/`startTimeFilter` stripped so results stay **non-empty** → "Join a match" → Time → Before → fills Hour `05` → **Tab** → asserts the Minute input is focused, the Hour value stuck, and the trigger reads `Before 05:MM` | **CLIENT-SESSION-29 (2026-09-24), found by CI + a real-browser repro after several wrong theories.** During Tab `document.activeElement` is briefly `<body>`; the Hour commit changes the discover filters and (no `placeholderData`) synchronously removes the non-empty card grid inside that window, so the Dialog's `FocusScope` focuses its own container, which the nested Popover read as focus outside itself and dismissed. Fixed in `DiscoverTimeFilter` (parent update wrapped in `startTransition`) and shared `PopoverContent` (ignores focus landing on the Dialog's own container). Every earlier local run passed because the mock's own time filter *empties* the list at that moment, leaving nothing to remove — this test forces the condition. Verified to **fail without the fix** |
| `Escape closes only the open Time/Location popover, then a second Escape closes the "Join a match" modal` | Selects the Badminton pill → "Join a match" → Time → asserts the popover's Before button is visible → **Escape** → popover gone **and dialog still visible** → same for the Location filter (search input) → a third Escape (no popover open) closes the dialog | **CLIENT-SESSION-27 (2026-09-24).** Radix `react-dialog`/`react-menu` resolved `react-dismissable-layer` 1.1.15 while `react-popover` resolved 1.1.19; the layer stack is a module-level context, so two copies = two independent stacks, each layer thought it was the highest and both answered the same Escape. Fixed by `pnpm.overrides` in `client/package.json` pinning one copy — a dependency-graph regression, no component code changed. Verified to **fail without the fix** (dialog gone after the first Escape) |
| `every "Join a match" filter popover stays inside the dialog @ 375px` / `@ 320px` (one `test()` per width) | Sets the viewport → Badminton pill → "Join a match" → for each of Time / Location / Status / Fee: opens the popover, `expect.poll`s until its bounding box lies within the dialog's box (±0.5px), then closes it with Escape and asserts the dialog is still open | **CLIENT-SESSION-32 (2026-09-24).** `DialogContent` is `overflow-hidden` and a nested popover portals into it (CLIENT-SESSION-29), but Radix Popper collided against the viewport only, so at 375px the Location popover (`w-72`) fit the viewport yet ran 16px past the 343px dialog and was clipped. Fixed at the shared `PopoverContent` (`collisionBoundary` = the dialog's Content node, `collisionPadding` 8, `max-w-[var(--radix-popover-content-available-width)]`). 320px additionally exercises the `max-w` cap (there `w-72` exceeds the whole 288px dialog; Time's `w-auto` popover already overhung). Verified to **fail without the fix** at both widths. jsdom has no layout — real-browser only |

### `e2e/flows/home-feed-session-announcement.spec.ts` (CLIENT-SESSION-78, one `test()`)

Adds a `SESSION_ANNOUNCEMENT` post to the Home feed with `overrides.sessionAnnouncement` (`seedSessionAnnouncementOnNextLoad`), so the shared 3-post fixture other specs count is untouched.

| Test | What it checks | Notes |
|---|---|---|
| `a session announcement card opens the session` | Pickleball pill → the card ("New session: Friday doubles", host Priya Shah) shows no Like, View comments or Post options button but keeps Copy link → clicking "Open session: Friday doubles" opens the session dialog | the card shows the title only; the details are CLIENT-SESSION-80 |

### `e2e/flows/a11y.spec.ts` (HF-8 + GRP-3 + FRIEND-1 + PROFILE-7 + ACCOUNT-1, several independent `test()`s)

> **AUTH-14:** the `/login`, `/register`, `/forgot-password` and `/reset-password` rows (overflow, axe, Tab order) are gone with those screens — the sign-in pages are Keycloak's now. Their a11y gate returns with the themed pages in AUTH-15.

| Test(s) | What it checks | Notes |
|---|---|---|
| `home feed @ {375,768,1280}px — no horizontal overflow` (×3) | `scrollWidth - clientWidth <= 0` | String-form `page.evaluate` — e2e tsconfig has no DOM lib |
| `home feed @ {375,768,1280}px — axe reports no critical/serious violations` (×3) | `axe-core` scan, filtered to `impact === 'critical' \| 'serious'` | Moderate/minor violations don't fail the gate |
| `sport-filtered state — axe reports no critical/serious violations` | Same axe gate after clicking Pickleball (1 article) | SPORT-3: renamed from Basketball |
| `groups page — Members tab (owner) — axe reports no critical/serious violations` | Same axe gate on the Groups page, `mockOwnedGroup` selected, Members tab active | GRP-3: the first Groups-page a11y coverage in this file — GRP-1/GRP-2 both claimed to extend this file but never actually added a Groups-page block. One check (owner role, 1280px, Members tab — the richest per-group tab) establishes a baseline rather than backfilling every tab/breakpoint retroactively |
| `friends page — friend selected — axe reports no critical/serious violations` | Same axe gate on the Friends page with `mockFriend` selected (profile + chat split, the richest state) | FRIEND-1: one check at 1280px, same "one representative state" scoping the Groups-page check above uses |
| `profile page @ {375,768,1280}px — no horizontal overflow` (×3) | Same overflow check, `/profile`'s default Posts tab | PROFILE-7: found and fixed a real overflow at 375px — see `app-profile.spec.ts`'s own entry below |
| `profile page @ {375,768,1280}px — axe reports no critical/serious violations` (×3) | Same axe gate, default Posts tab | PROFILE-7: this page's own ticket text explicitly asked for the full HF-8-shape 3-breakpoint gate, unlike Groups/Friends' single representative check |
| `profile page — Settings tab — axe reports no critical/serious violations` | Same axe gate, Settings tab active (per-sport profile editor) | PROFILE-7: one representative state, same "richer state, not a full matrix" scoping the Groups/Friends checks above use |
| `profile page — Edit Profile modal open — axe reports no critical/serious violations` | Same axe gate, `EditProfileModal` open | PROFILE-7 |
| `profile page — Account settings modal open — axe reports no critical/serious violations` | Same axe gate, `AccountSettingsModal` open via the avatar dropdown | ACCOUNT-1 |

### `e2e/flows/auth-journey.spec.ts` (AUTH-8, reworked by AUTH-14, 4 `test()`s)

`/login` and `/register` redirect to Keycloak, so these specs go through `signIn(page)` from `mocks/keycloakStub.ts`: the real client builds the PKCE request and navigates, the browser-level stand-in answers with a 302 back to `/auth/callback?code=…&state=…`, and the MSW `/api/auth/callback` handler finishes the exchange. Without `signIn`, the Keycloak authorization URL gets a static "Keycloak sign-in" page (installed for every test by `mocks/test.ts`) — also where the app lands after a logout.

| Test | What it checks |
|---|---|
| sign in, log out, sign in again | `signIn` lands on Home Feed; Log out ends on the Keycloak stand-in page; a protected route (`/friends`) redirects there too; a second `signIn` works |
| `/register` asks Keycloak for the create-account step | The authorization request carries `prompt=create`, `code_challenge_method=S256`, `client_id=sportconnect-web` and `redirect_uri=<origin>/auth/callback`; the round trip lands on Home Feed |
| reload while logged in stays authenticated | After `signIn`, a reload restores the session from the refresh cookie |
| expired session, then protected deep link | Logout forced to 401 once still signs the user out locally (only a 503 keeps the session); then `signIn(page, 'user', { path: '/friends' })` returns to `/friends` (ProtectedRoute return-to through the redirect) |

**Separate tests (CLIENT-SESSION-71):**

| Test | What it checks | Why it exists |
|---|---|---|
| a caller with no place | the default profile has no country, so the Leaderboard card says "Add your country in your profile…", lists no row and has no See all | The no-place state of the rail card. |
| the card's See all | with a place (`seedMyPlace`), See all opens the wider boards (region and country) in a dialog over the page, no URL change; Escape closes it | The place card's See all. |

### `e2e/flows/feed-groups-journey.spec.ts` (FEED-10 + CLIENT-MODAL-1, one `test()` with 9 steps + 7 separate `test()`s)

Uses `seedPaginatedFeedOnNextLoad(mockSessionId)` — replaces the feed with **21 posts** before the
first fetch (index 19 = a `GROUP_POST` for `mockGroup`, index 20 = Pickleball, everything else
Badminton — SPORT-3: was Basketball/Soccer before A6 shrank the real catalog to 2 sports).
This spec destructures `mockSessionId` directly (needed by the seed/override admin calls).

**Main test — `Feed/groups journey`:**

| Step | What it checks | Notes |
|---|---|---|
| 1. load + pagination | 20 articles (page 0) → "Load more" → 21 articles, Pickleball post now visible, "Load more" button gone | Real second-page fetch, not a fixed 3-post fixture. Only clicks the button if it's still visible — `useInfiniteScrollSentinel`'s `IntersectionObserver` (200px `rootMargin`) can auto-fire the same fetch first under slow/contended rendering, a real race reproduced under parallel headless runs, not test flakiness to shrug off |
| 2. like toggle | `3→4→3` | Base `likeCount` inherited from `mockPost` by every seeded post |
| 3. add comment | Comment count `1→2`, appears in dialog | |
| 4. create post (simulated failure) | `simulateCreatePostFailOnce(mockSessionId)` first → first submit fails with error text, composer clears anyway → retry succeeds, count → 22 | FEED-10's required "at least one MSW-simulated error response" acceptance criterion |
| 5. switch to group feed | Click "Friday Night Football" (`mockGroup`) in `GroupSpaceSwitcher` → 1 article (the seeded GROUP_POST) | Scoped query — "Friday Night Football" also appears as a broadcast-rail row, an ambiguous unscoped match |
| 6. create a group | Back to "All" (group switcher) → `GroupDiscoveryPanel`'s "Create Group" button → "Sunday Runners" (no manual sport pick) → appears selected in switcher, "No posts yet for this sport." | GRP-1: `GroupSpaceSwitcher`'s own "Group options" dropdown was removed (redundant with the panel's Join/Create entry points) — the panel only renders in the "All" state, hence the extra click back. **GRP-8 delta:** step 5's group selection now also drives this page's own sport pill to Badminton (`groupsPageStore.selectGroup`'s derivation; SPORT-3: was Football before the real catalog shrank to Badminton/Pickleball) — deselecting the *group* via the group switcher's "All" leaves the *sport* pill on Badminton, so `CreateGroupModal` opens already `lockedSport`-locked to it (no `#create-group-sport` select to interact with — asserts `toHaveCount(0)` instead of `selectOption`) |
| 7. the Leaderboard card (CLIENT-SESSION-71) | in "Friday Night Football" the rail's last card is the group board: subtitle "Friday Night Football · Group board", the first 10 rows then a dashed divider and my own row (rank 22, "(You)"); Trending hashtags and Group broadcasts are gone; See all opens the Statistics tab on its Leaderboard pill | Replaces the old Trending and Broadcasts step. |
| 8. Broadcast toggle permission | Absent for `mockGroup` (member) → reset sport pill to "All" → present for `mockOwnedGroup` (owner, Pickleball) | **GRP-8 delta:** the group switcher list is sport-filtered by this page's own pill (unchanged design), which now reliably stays on Badminton from steps 5–6 — `mockOwnedGroup` ("Weekend Tennis Ladder", Pickleball) isn't reachable in that filtered list until the sport pill is explicitly reset to "All" first |
| 9. SPORT-1 sport filter | Pickleball pill → 1 article (the seeded index-20 post); back to All → 22 | SPORT-3: renamed from Basketball. Waits for Home Feed's own `<h1>` before clicking — `GroupsPage`/`HomeFeedPage` share `SportSwitcher`'s exact accessible name ("Sport filter" group), and under a slow route transition the previous page's pill can still be attached, so an unscoped click can silently land on the wrong page's button (reproduced under parallel headless runs) |

**Separate test — `zero sport profiles renders without error`:**

| Test | What it checks | Notes |
|---|---|---|
| zero sport profiles | `seedZeroSportProfilesOnNextLoad(mockSessionId)` → only "All" + "Add sport" render, 2 buttons total, no crash | SPORT-1's zero-profile edge case — can't coexist with the main journey's step 9 (fixture user holds a profile for every real sport), hence a separate test |

**Separate test — SPORT-5 catalogue freshness:**

| Test | What it checks | Notes |
|---|---|---|
| a sport activated mid-session appears on the next "Add sport" click | Hold everything → dialog → a `page.route()` override activates Squash → click again → the **picker** opens offering Squash | Drives the exact sequence that used to fail: the catalogue query is `staleTime: 0` so it refetches on mount and focus, but nothing refetched at *click* time, so a mounted, focused session never saw the new sport. Overrides `GET /api/sports` rather than mutating a fixture, because the MSW handler serves a module-level constant. Confirmed to fail with the re-read reverted |

**Separate test — SPORT-10 reactivate flow:**

| Test | What it checks | Notes |
|---|---|---|
| re-adding a soft-deleted sport shows the read-only Reactivate flow | `seedSoftDeletedSportProfileOnNextLoad(mockSessionId)` makes Pickleball soft-deleted (prev `advanced`/6y) → "Add sport" pill → picker shows "You had a Pickleball profile before", skill `advanced` + YoE both **disabled**, **Reactivate** button → click → modal closes; the muted "Reactivate Pickleball" pill goes away and Pickleball is an active pill | The picker defaults its Sport select to the only addable sport (Pickleball), which is resumable → the modal opens straight into the reactivate variant. `POST /api/sports/profiles {sportId, isResume:true}` flips the MSW row back to active. §2e: this page's `SportSwitcher` also now shows the muted Pickleball pill, hence the "Reactivate Pickleball" (button + `description`) disambiguation |
| Home Feed — a deactivated sport pill prompts the reactivate nudge, "Later" lets it through | Same seed → the muted "Pickleball" pill (`text-text-muted`) → click → `ReactivateSportNudgeDialog` ("This sport profile is down. Do you want to bring it up?") → **Later** → nudge closes, Pickleball pill is now `aria-pressed` (selection went through) → switch to "All" and back to Pickleball → **no nudge** this time (deferred for the session via `inactiveSportNudgeStore`) | §2e. `Later` doesn't reactivate — it just lets the current selection through and silences the nudge for the session |
| Groups — opening a group linked to a deactivated sport prompts the reactivate nudge | Same seed → open "Weekend Tennis Ladder" (`mockOwnedGroup`, a Pickleball group) in the Group filter → `ReactivateSportNudgeDialog mode="group"` ("This is a Pickleball group, but your Pickleball profile is down…") → **Yes** → reactivates (`POST {isResume:true}`), the muted "Reactivate Pickleball" Sport-filter pill is gone | §2e. Fires from `selectGroupAndShowPosts` when the group's `sportId` is an inactive-only sport; once per group per session |

**Separate tests — CLIENT-MODAL-1 stale-mutation-error regressions:**

All three force the failure with `page.route()` rather than a genuine rejection — the same pattern
`auth-journey.spec.ts` uses for its logout 401. For add-sport the real "Already has a profile for
this sport" 400 is *unreachable through the UI*, because the Sport select only offers sports the
user does not already hold. Each was confirmed to fail with the fix reverted.

| Test | What it checks | Notes |
|---|---|---|
| a failed add-sport does not reappear when the dialog is reopened | Fail the add → alert shown → Escape → reopen → no alert | The ticket's confirmed instance. Needs `seedZeroSportProfilesOnNextLoad` so the picker actually opens — the primary fixture user holds every catalog sport, which since **SPORT-5** opens `NoSportsToAddDialog` instead |
| a failed create-group does not reappear when the modal is reopened | Same cycle on `CreateGroupModal` | `GroupsPage` resets this one inline in JSX with no hook to unit-test, and **no RTL test in this repo renders `GroupsPage`** — so this e2e case is its only regression coverage. No group selected here, so `lockedSport` is null and the Sport select *is* rendered (unlike the main journey's step 6) |
| a failed delete-group does not reappear when the dialog is reopened | Same cycle on `DeleteGroupConfirmDialog`, reached through the owner-only Danger zone | Same inline-JSX reason as create-group. Selects "Weekend Tennis Ladder" first — the Settings tab only exists once a group is selected, same entry `group-settings.spec.ts` uses |

### `e2e/flows/group-settings.spec.ts` (GRP-2, CLIENT-GROUP-SESSION-4, CLIENT-GROUP-SESSION-6, 13 `test()`s)

The group Settings tab: three collapsible sections (General, Permission, Sessions), all collapsed by default; Permission has its own Save; Rules and Schedule save when the field loses focus; Leave Group asks first; the Sessions section (regular-session generation). Uses `mockOwnedGroup` ("Weekend Tennis Ladder", the test user is `group_owner`) and `mockGroup` ("Friday Night Football", they only belong to it). Their mock session settings are generation ON, weekly; the owned group has Tuesday 18:00 (90 min) and 20:00 (60 min), a Friday draft (no location, no duration) and a monthly configuration on the 15th (not listed while weekly); the member group has one Tuesday slot. The owned group also has scheduled regular sessions in the mock (CLIENT-GROUP-SESSION-6): 2 from the Tuesday 18:00 configuration and 1 from the monthly one, none from Tuesday 20:00.

| Test | What it checks |
|---|---|
| every section starts collapsed | `General`, `Permission` and `Sessions` are `data-state="closed"`, none of their content shows, Leave/Delete (outside the sections) do; opening General leaves Permission closed; opening it again collapses it |
| Permission Save, rules on blur, the guard (5 steps) | 1. Save is inside Permission, disabled until a toggle changes, and sends only `{ allowMemberInvites: true }`. 2. Rules: filling then Tab sends the partial `{ rules }` to `generalData` (no Save button), persists across a reload. 3. Typing and switching tab at once saves the field and raises no dialog. 4. A forced 403 on the rules save shows "Only the group owner or an admin can do this." under the field, keeps the text, and leaving then asks Discard/Save (Discard reverts). 5. In-app navigation with an unsaved Permission toggle is blocked by the dialog, "Save changes" saves and proceeds to `/` |
| a member sees no Save | General and Permission opened as a member: no Save, no editable Rules, no toggles, "Only the owner can change these." |
| Leave Group asks first | The click alone sends nothing; the dialog "Leave this group?" with its body; Stay and Escape send nothing; "Leave" sends `DELETE .../leave` once |
| Sessions: the list | The pill reads "Regular sessions: On", the recurrence is Weekly, Add is enabled; one collapsed section per weekday with its count ("Tuesday (2)", "Friday (1)"), the monthly 15th not listed; collapsed slots read "18:00–19:30" and "20:00–21:00" with "Riverside Courts", the draft shows "Draft", "No location", "No duration"; a day opened shows a disabled Edit and an enabled Delete per slot |
| Sessions: delete | The dialog names the slot ("The session on Tuesday at 20:00 ..."); "Keep it" sends nothing; "Delete" (the 20:00 slot has no scheduled session, so no second question) sends `DELETE .../recurrences/2` and leaves "Tuesday (1)" with only the 18:00 slot |
| Sessions: the mode | Choosing Monthly asks ("not usable until you switch back"); Stay keeps Weekly; "Got it" then "Leave it there" (the group has 3 scheduled sessions: CLIENT-GROUP-SESSION-6) sends `{ mode: 'MONTHLY' }`, and the list becomes "15th (1)" with no Tuesday |
| Sessions: ON and OFF | OFF shows its three choices and "Hold on" sends nothing; "No, cancel the remaining sessions and turn off" sends `{ enabled: false, cancelScheduled: true }` and hides the recurrence, Add and the list; ON asks too, "Let me check again" sends nothing, "Got it, turn on" sends `{ enabled: true }` and the list returns; "Yes, keep them and turn off" sends `{ enabled: false, cancelScheduled: false }` |
| Sessions: delete and cancel (CLIENT-GROUP-SESSION-6, 2 steps) | 1. Deleting the 20:00 slot (none scheduled) sends `DELETE` without `cancelScheduled` and shows no cancel dialog. 2. Deleting the 18:00 slot asks "2 sessions are available. Do you want to cancel them?"; "Cancel" sends `DELETE .../recurrences/1?cancelScheduled=true` and the Tuesday section is gone |
| Sessions: mode switch and cancel (CLIENT-GROUP-SESSION-6) | After "Got it": "3 sessions are available..."; "Cancel" sends `{ mode: 'MONTHLY', cancelScheduled: true }` and the list follows the mode |
| Sessions: a failed count blocks (CLIENT-GROUP-SESSION-6) | A forced 500 on `.../regular-sessions/count` after confirming a delete shows "Couldn't check the scheduled sessions" and sends no `DELETE`; Close changes nothing; after the count works again "Try again" repeats it and the delete goes ahead (one `DELETE` in all) |
| Sessions: a member | Plain text instead of the switch and the mode, no Add, the hint, the list readable, no Edit or Delete |
| Sessions: failures | A forced 403 `SESSION_GROUP_ADMIN_REQUIRED` on the switch shows "Only the group owner or an admin can do that." (no server prose) and the switch stays On; a forced 404 `SESSION_RECURRENCE_NOT_FOUND` on a delete (after "Leave it there" on the scheduled-sessions question) shows "This configuration no longer exists." and the list is unchanged |

**Not covered here** (see `useSettingsUnsavedGuard.test.tsx` / `GroupSettingsTab.test.tsx` / `GroupSessionsConfigSection.test.tsx`): the guard's third trigger (`beforeunload`, the browser's own prompt), a cancel that really removes sessions from the Sessions tab (the mock has no regular sessions; `useGroupSessionsConfigData.test.tsx` covers the refresh), and the Add and Edit forms (CLIENT-GROUP-SESSION-5).

### `e2e/flows/group-stats-reset.spec.ts` (CLIENT-SESSION-82, 2 `test()`s)

The group leaderboard reset (SESSION-105). `mockOwnedGroup` has statistics off, so each test turns them on first. The mock (`handlers/groupStatsResetState.ts`) records a requested date as PENDING and keeps it so until the test calls `finishGroupStatsReset(mockSessionId)` (admin route `finish-stats-reset`); while PENDING the group's leaderboard answers `resetState` with no entries.

| Test | Asserts |
|---|---|
| set, rebuilding notice, Refresh, label, clear | No reset reads "Counting all games.", the date field's `min` is the group's creation day and Apply is off until a date is picked; picking 2026-06-15 asks "Reset the leaderboard?", confirming shows the recounting note and disables the field and button; the Leaderboard shows the "Rebuilding the numbers" notice and no board, Refresh while still pending keeps it, after the recount finishes Refresh shows the board and "Counting from Jun 15, 2026"; Settings reads "Counting from Jun 15, 2026."; Clear reset asks "Clear the reset?" and, confirmed, shows the recounting note again. |
| a date before the group was created cannot be applied | The field has a `max`, and a date before the creation day leaves Apply disabled (the server's coded refusal is covered in Vitest). |

Related docs: `client/docs/MVP/CLIENT-SESSION-82_GROUP_LEADERBOARD_RESET_DATE_PICKER.md`.

### `e2e/flows/group-statistics-setting.spec.ts` (CLIENT-SESSION-60, 2 `test()`s)

The group Settings tab's "Statistics and leaderboard" section (the group's one switch, SESSION-78). `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it) has the switch off, `mockGroup` ("Friday Night Football", the test user only belongs to it) has it on. A group with no stored settings answers `statisticsEnabled: null` in the mock and its `PUT` is refused with a coded 409 (the section is hidden then; that case is covered by Vitest, not here).

| Test | Asserts |
|---|---|
| the owner turns it on and off, each after a confirmation, and it survives a reload | The section starts collapsed; opening it shows the hint. Clicking the Off pill opens "Turn on statistics and leaderboard?" (it mentions the group sees a post); Cancel keeps it off; confirming turns it On. Clicking On opens "Turn off statistics and leaderboard?" ("What was counted stays visible"); confirming turns it Off. Turned On again and reloaded, the mock still reads On. |
| a plain member sees the state and cannot change it | On `mockGroup` the section opens to the plain text "On" and there is no pill button. |

Related docs: `client/docs/MVP/CLIENT-SESSION-60_GROUP_STATISTICS_AND_LEADERBOARD_SWITCH.md`.

### `e2e/flows/group-fund.spec.ts` (CLIENT-GROUP-FUND-1 and -6, 5 `test()`s)

The group fund's Settings section and Fund tab. In the mock (`groupFundState`, handlers `GET/PUT /api/groups/:id/fund` and `PUT /fund/treasurer`) `mockOwnedGroup` never had a fund and `mockGroup` has it on (Treasurer Alex Chen, balance 250 000 ₫).

| Test | Asserts |
|---|---|
| the owner sees the Fund tab before setup, turns it on for the first time, and turning it off asks first | The owner already sees the Fund tab on a never-set-up fund, with the "not set up yet" note (a manager sees it once the state is known; its absence is never asserted, it only holds while the state loads). In Settings the section's "Turn on the fund" is disabled until a member is chosen; the opening balance shows `500 000`; after turning on, the tab shows 500 000 ₫ and the Treasurer. Turning off opens a confirmation; confirming leaves the tab with the "currently off" note. |
| a plain member sees the Fund tab with the balance and cannot change the setting | On `mockGroup` the tab shows 250 000 ₫ and Alex Chen; Settings has no fund switch. |
| (CLIENT-GROUP-FUND-6) a member reads the payment details, copies the account number and enlarges the QR; there is no edit button | `mockGroup` carries Alex's details (Vietcombank, `0123 456 789`, holder, a two-line note, a QR, "Set by Alex Chen", no previous-Treasurer warning). Copy puts the number on the clipboard; the QR opens in a dialog; no Edit button. |
| (CLIENT-GROUP-FUND-6) the Treasurer adds payment details and a QR picture, then removes the picture | The owner turns a fund on with the test user as Treasurer, "Add payment details", fills the four fields (the bank is trimmed), picks a QR file, Save; the card shows them and the QR. Edit > "Remove the picture" > Close: the QR is gone and the text stays. |
| (CLIENT-GROUP-FUND-6) a value over the limit disables Save and shows the counter in red | 101 characters in Bank shows `101 / 100` and Save is disabled. |

Related docs: `client/docs/MVP/CLIENT-GROUP-FUND-1_FUND_TAB_AND_SETTINGS_SECTION.md`.

### `e2e/flows/group-fund-tasks.spec.ts` (CLIENT-GROUP-FUND-2, 2 `test()`s)

The fund's tasks, history and dialogs. The mock (`groupFundTasks`, `e2e/mocks/handlers/groupFundTasksMock.ts` = the server's B30 rules table, handlers under `/fund/inflows|outflows|contributions|expenses|tasks|history`) lets the one test user walk both parties: a plain member on `mockGroup` (Treasurer Alex Chen), and the Treasurer of `mockOwnedGroup` after turning the fund on with themselves.

| Test | Asserts |
|---|---|
| a member answers, judges, contributes, edits, cancels and asks the fund for money | The seeded InFlow Alex asked has no response line, Done makes it "Waiting for Alex Chen to verify"; the seeded request Alex marked done shows his response, "Not received" with a reason reopens it, and editing it is refused with the "in progress, can't be edited" text; a contribution shows Contribution, 50 000 ₫, "Note: …", no response line and the waiting note; Edit changes it to 60 000; Cancel asks first and the row leaves; a request shows Withdrawal; the history says nothing moved yet. |
| the Treasurer's own InFlow is done and verified at once, an expense lowers the balance, and the history follows | Create InFlow (search, member checkbox, amount, message) makes a fresh row with no response line; Done is Done + Verify: the balance goes 500 000 to 700 000 and the row leaves the open lists; a direct expense needs its message and lowers it to 670 000; the history lists "withdrew -30 000" above "contributed +200 000". |

Related docs: `client/docs/MVP/CLIENT-GROUP-FUND-2_FUND_TASKS_HISTORY_AND_DIALOGS.md`.

### `e2e/flows/group-recurrence-form.spec.ts` (CLIENT-GROUP-SESSION-5, 6 `test()`s)

The recurrence configuration form behind the Sessions section's Add and Edit, against `mockOwnedGroup` ("Weekend Tennis Ladder", Pickleball, generation ON, weekly). The mock server answers `POST` and `PUT .../recurrences` like the real one: a draft when the location, the duration or a fixed amount is missing, 5 per day, the audience members named.

| Test | What it checks |
|---|---|
| Add: a draft, then a complete one, Create more (5 steps) | 1. The form opens on Monday 18:00, free, for everyone, with no date picker. 2. Save with no location and no duration shows "Your recurrence session is missing information" with the DRAFT text and the list Location, Duration; Keep editing returns. 3. Save as draft sends `{ dayKey: 1, startTime: '18:00', audience: 'ALL_MEMBERS', feeType: 'FREE', gameMood: 5 }` with no `locationId` or `durationMinutes`, and the saved dialog says it is saved as a DRAFT (no "created soon"). 4. Create more brings back a blank form; Wednesday, 90 minutes and Riverside Courts save with no warning (`dayKey: 3`, `durationMinutes: 90`, `locationId`), and its saved dialog says the next regular session will be created soon. 5. "Monday (1)" and "Wednesday (1)" are in the list, the draft labelled |
| Edit | The form opens filled (Tuesday, 18, 90 minutes, end 19:30, Riverside Courts); changing the duration to 120 moves the end to 20:00 and "Save" sends a `PUT .../recurrences/1` with the whole configuration; the list shows 18:00-20:00 |
| Specific members | Save with nobody picked is refused ("Pick at least one member."); a member found by name and picked is sent as `audienceUserIds`; Edit of that configuration shows the radio on Specific and the member's name (from `audienceMembers`) |
| a refused save | A forced 409 `SESSION_RECURRENCE_DAY_LIMIT` (`limit` 5) shows "A day can have up to 5 configurations." in the form, no saved dialog, the form still open |
| closing | Nothing entered closes at once; with an entry, "Discard this configuration?" appears: Keep editing stays, Discard closes |
| a member | A plain member of the group sees no Add and no Edit |

**Not covered here** (see `RecurrenceConfigModal.test.tsx`, `useRecurrenceFormData.test.tsx`): the saved dialog's generation-OFF text (the Sessions list is hidden while generation is OFF, so the form cannot be open then), the second delayed refresh of the group's sessions, a configuration with session attributes.

### `e2e/flows/group-members.spec.ts` (GRP-3, GRP-4, CLIENT-GROUP-NOTIF-2, 5 `test()`s)

CLIENT-GROUP-NOTIF-2 adds three tests at the end: declining Priya Shah's join request opens "Decline Priya Shah's request?", the typed reason is sent trimmed as `{ reason }` and the row disappears; declining with the reason empty sends no body, and Cancel declines nothing; an invitation waiting for approval ("Morgan Diaz") declines at once with no dialog.

Uses `mockOwnedGroup` ("Weekend Tennis Ladder", test user is `group_owner`) for the owner-only
section and the accept flow, and `mockGroup` ("Friday Night Football", test user is a plain
`group_member`) to confirm the role-gated section stays hidden for a non-manager. GRP-4's step 3
uses `mockFriend` ("Priya Shah", id `priya-shah`) as the invitable-friend fixture — distinct from
`mockGroupJoinRequest`'s unrelated "Priya Shah" row (a different id) already in "Waiting for group
approve"; `mockFriend` is neither a member nor already invited to `mockOwnedGroup`.

**Test 1 — owner sees all 5 sections, accept/decline, filtering, and Invite friend** (4 steps):

| Step | What it checks | Notes |
|---|---|---|
| 1. all 5 sections render with real fixture data | "Waiting for group approve" (Priya Shah), "Waiting for user accept" (Robin Park, "Invitation sent — waiting for owner approval"), "Group administrator" (Jordan Lee owner-first, then Sam Ito), "Members" (Alex Chen), "Blacklist" ("Coming soon.") | `mockGroupJoinRequest`/`mockSentInvitation`/`mockGroupMembers` fixtures, all scoped to `mockOwnedGroup.id` CLIENT-UI-2: the names "Priya Shah" (a join request) and "Robin Park" (a sent invitation) are name buttons, like a member's. |
| 2. "find member" filters all visible lists in place | Typing "sam" narrows Group administrator to Sam Ito, empties Members to "No matches.", URL unchanged | No debounce, case-insensitive substring — matches the literal spec |
| 3. Invite friend opens pre-filled, auto-runs a real search, and invites a friend (GRP-4) | Click "Invite friend" with "priya" typed → dialog's search input pre-filled "priya" → real debounced `GET /users/search` returns Priya Shah (a friend, not yet a member/invited) → click Invite → row flips to "Already invited", button gone | Real `POST /groups/{groupId}/invitations`; supersedes GRP-3's mocked "Search coming soon." step |
| 4. Accept moves the request into Members | Click Accept in "Waiting for group approve" → Priya Shah disappears from that section, appears in Members | Exercises the stateful MSW accept handler (removes from the group's join-request queue, appends a `group_member` row) |

**Test 2 — a plain member never sees "Waiting for group approve":** selects `mockGroup` (test user is
`group_member` there), opens Members tab, confirms "Group administrator" renders but "Waiting for
group approve" does not — the parent hook never even fires that request for a non-manager (the real
endpoint 400s for one).

### `e2e/flows/group-session-shortcut.spec.ts` (CLIENT-GROUP-SESSION-1, CLIENT-GROUP-UI-1, 4 `test()`s)

Uses `mockOwnedGroup` ("Weekend Tennis Ladder": the test user is its owner and the host of "Ladder night") and `mockGroup`
("Friday Night Football": a plain member). The shortcut lists only **today's** sessions, and every fixture session has a fixed
date, so the group list mock (`groupSessionsFor`, CLIENT-GROUP-SESSION-2) re-times the owned group's "Ladder night" to noon today (the
browser and the mock server share a machine). The shortcut calls `GET /sessions/group/:groupId/today` (the `bucket` mock is gone); the mocks
answer 403 `SESSION_GROUP_MEMBER_REQUIRED` for a group the caller is not in, and `POST /sessions` honours `groupId`, `audience` and
`audienceUserIds` (the two 400 audience codes) and joins the creator.

**Test 1 — the "Today's session" shortcut lists today, collapses, and its plus opens the group-mode form** (4 steps):

| Step | What it checks | Notes |
|---|---|---|
| 1. today's session is a card with the joined count only | "Ladder night" in the "Today's group sessions" region, "5 joined" and no "participants", the "+" card present | the fixture's 4 joined plus the caller's own row |
| 2. it collapses and expands from its title | the list region disappears and comes back | state is local, resets on reload |
| 3. the plus opens the form for this group | dialog "Create session", the group-members intro line, title pre-filled "Weekend Tennis Ladder's session" (label and input side by side, under the hint), no "Who is this session for?" text, no Sport select, no Open slot, no switch, "All members" checked, auto approve checked | |
| 4. creating for specific members sends the right request | pick Sam Ito through the member search, create (the "Create preparing session" path), the new session's detail opens, and the POST body has `groupId: 3`, `audience: SPECIFIC`, `audienceUserIds: [Sam Ito's id]`, `capacity: 9999`, `autoApprove: true` and no `sportId` or `isPublic` | request captured with `page.waitForRequest` |

**Test 2 — a group with nothing on today shows only the plus row, and Specific members needs someone picked:** "Friday Night Football"
has one session on a fixed past date, which is not listed; the form refuses "Specific members" with nobody picked ("Pick at least one member.") and does not open the readiness popup.

**Test 3 — the host cancels a group session with a reason and it leaves the shortcut:** card "View details", "Cancel session", the
confirmation (members are told), a reason, confirm; the detail then shows "Reason: Court closed" and no cancel button, and after closing it the card is gone from the shortcut.

**Test 4 (CLIENT-GROUP-UI-1) — the shortcut sits above the chat window on the Chat tab, and the composer stays in view:** in a 1280x1100 window (the chat box ends at the bottom of the viewport and shares its height with the shortcut) the Chat tab of "Weekend Tennis Ladder" shows the "Today's session" region with "Ladder night", the shortcut ends above the "Message the group" composer, the composer's bottom is inside the viewport, and the "+" card still opens the group-mode create form. Uses the fake chat socket.

### `e2e/flows/group-sessions-tab.spec.ts` (CLIENT-GROUP-SESSION-2, CLIENT-GROUP-UI-1, CLIENT-GROUP-UI-2, 4 `test()`s)

Uses `mockOwnedGroup` ("Weekend Tennis Ladder") and `mockGroup` ("Friday Night Football"). The group list mocks (`/today`, `/later`,
`/history/dates`, `/history`, in `handlers/sessions.ts`) lay sessions out around the real today for the owned group: an ongoing "Night
ladder" (started yesterday, ends tomorrow), "Ladder night" (scheduled, noon today), "Early drills" (completed today), "Cancelled today";
"Tomorrow doubles", "Cancelled tomorrow", "Next week draft"; yesterday's "Yesterday evening" and "Yesterday morning" (completed) and
"Cancelled yesterday"; "Last week play" 6 days ago; "Long ago play" 40 days ago (in an earlier month, reached with the History's previous-month arrow). They apply the same
rules as the server (member gate 403, `viewerZoneId` and `status` 400, overlap, end dates, windows) and honour `groupSessionsEmpty`.

**Test 1 — See all, the three sections, their filters, the history dates and Create session** (10 steps):

| Step | What it checks | Notes |
|---|---|---|
| 1. "See all" opens the Sessions tab | the link in the Posts shortcut header reads "See all", sits to the right of the title, and selecting it makes the Sessions tab selected | a tab switch, not a route |
| 2. Today's lists what overlaps today, ongoing first | "Night ladder", "Ladder night", then "Early drills" (completed); "Cancelled today" is not in the defaults; the filter button reads "Status (4)" | defaults ONGOING, SCHEDULED, PREPARING, COMPLETED (CLIENT-GROUP-UI-2) |
| 3. Today's filter | ticking Cancelled adds it, button reads "Status (5)", order Night ladder, Ladder night, Early drills, Cancelled today | the server's status order |
| 4. Other sessions starts collapsed | collapsed with nothing listed; opening it lists "Tomorrow doubles" and "Next week draft", not "Cancelled tomorrow" until Cancelled is ticked | defaults PREPARING, SCHEDULED |
| 5. History: yesterday's month, a row only for each day that has a finished session | the header shows the month's name (yesterday's) with the Next arrow disabled; two rows ("Last week play"'s day too, when it falls in the month) or one, no "(0)" row; the "(2)" row (yesterday) is expanded with "Yesterday evening" then "Yesterday morning" (newest end first); "Last week play" loads when its "(1)" row is opened; no "No session on this day." line; no "Load the previous 30 days" button | days with no session have no row (CLIENT-GROUP-UI-2; they did, owner 2026-11-20); the rows are worked out from the date the test runs, since the mock dates sessions relative to today (CLIENT-GROUP-UI-1) |
| 6. History: the previous arrow | goes back a month at a time (month name and its one row, or the empty-month hint) to the month of "Long ago play" (40 days ago), whose "(1)" row opens to it; the Next arrow comes back | one request per month |
| 6b. History: the first month | the Previous arrow goes on until it is disabled at "June 2026" (the mock group's creation month); leaving the tab and coming back shows yesterday's month again | the month is not remembered |
| 7. History filter | ticking Cancelled makes yesterday's row "(3)" with "Cancelled yesterday" | |
| 8. filters stay | switching to Posts and back keeps "Status (5)" on Today's and "Status (2)" on History | `sessionStorage` store |
| 9. Create session | opens the group-mode form pre-filled "Weekend Tennis Ladder's session" | |

**Test 2 — a section with no status asks for one and sends no request:** unticking History's only status shows "Select at least one
status." and no date row, and no `/history` request is made afterwards.

**Test 3 — a group with no session shows the empty hint today and one hint for the month in History:** "Friday Night Football" shows "No session today."; History shows "No finished session in <yesterday's month>." with no day rows and no Load more (CLIENT-GROUP-UI-1).

**Test 4 — the group tab survives a reload:** on "Weekend Tennis Ladder" the Sessions tab stays selected after `page.reload()` (`groupsPageStore` persists `activeGroupTab`).

### `e2e/flows/group-discovery.spec.ts` (CLIENT-GROUP-DISCOVERY-1, 4 `test()`s)

"Groups you may want to join", the last section of the Groups page's All groups state. The mock (`GET /api/groups/suggested`, `mockSuggestedGroups`)
serves 12 Badminton groups (the test user's first sport; the first six in Hanoi, the rest in Ho Chi Minh City; the first two have an active broadcast), 2
Pickleball groups (one in Vietnam, one in Singapore, whose region has no reference data), 10 per page, and mirrors the server's filters (keyword,
`sportIds`, the narrower place, never widened) and exclusions (groups you are in, have asked, or are invited to). The names avoid every existing group's
name, so no older locator matches twice.

| Test | What it checks |
|---|---|
| lists the active sport's suggested groups | the title is a centered hint, not a heading; 10 cards; the first card has the name, "Vietnam - Hanoi", "5 members" and the broadcast text only (no "Broadcast from"); the member count and "Ask to join" share a row; a group without a broadcast shows none; 10 "Ask to join" buttons; another sport's group is absent |
| Load more adds the second page | 10 cards, "Load more" gives 12, then the button is gone |
| Ask to join sends a request | the card leaves the list (10 cards again, from the next page) and the name shows under the "Join requests" region |
| switching the sport pill | the Pickleball pill shows exactly its 2 groups with their place lines ("Vietnam - Ho Chi Minh City", "Singapore"), no Load more, none of the Badminton ones |

Related docs: `client/docs/MVP/CLIENT-GROUP-DISCOVERY-1_SUGGESTED_GROUPS_IN_ALL_GROUPS.md`.

### `e2e/flows/join-group-dialog.spec.ts` (CLIENT-GROUP-DISCOVERY-1, 7 `test()`s)

The Join Group dialog on the same endpoint. It opens on the suggestions (the same cards, no title over them), searches by name, has one filter row (a Sport
dropdown of every active sport, Country, Region; the default test profile has no place, so those start empty) and is as wide as the post dialog.

| Test | What it checks |
|---|---|
| opens on the suggestions | 10 cards of the active sport, no "Groups you may want to join" text in the dialog, the first card's place line and broadcast text, "Load more" gives 12 |
| searching by name | "smash" leaves "Harbour Smashers" only; a nonsense name shows "No groups found." |
| the Country and Region filter | Vietnam keeps 10; Hanoi gives 6 (no Load more, every card "Vietnam - Hanoi"); Ho Chi Minh City gives the other 6; clearing the country widens back to 10 |
| the Sport dropdown | options "All sports", "Badminton", "Pickleball"; Badminton preselected; it shares a row with Country and Region (same top, left to right); Pickleball gives its 2 groups; All sports gives Badminton's first page again |
| the width | 540 to 560px at the default viewport (35rem) |
| Ask to join without a sport profile | a user with no profile: the add-sport intro ("asking to join will first add this sport to your profile"), OK, the "Add a sport" form, and no join request was sent |
| Ask to join sends the request | the card leaves the dialog's list and the request shows under Join requests once the dialog is closed |

`group-errors.spec.ts`'s Join Group test now clicks "Ask to join Harbour Smashers" on the suggestions instead of searching and picking Pickleball.

### `e2e/flows/group-invitations.spec.ts` (GRP-7, GRP-8, 5 `test()`s)

GRP-7's invitation approve/accept lifecycle, extended by GRP-8's sport-pill/merged-inviter/reject-reason/
join-request-withdraw/sport-add-on-accept polish. Uses `mockOwnedGroup` ("Weekend Tennis Ladder") for the
owner/admin approval-queue journey, and `mockPublicGroup` ("Riverside Hoopers", Pickleball) via
`mockReceivedInvitation` for the invitee-facing acceptance journey.

| Test | What it checks | Notes |
|---|---|---|
| Merged approval queue shows both row types, approving an invitation only clears the queue row | A join request and a `pending_owner` invitation render together in "Waiting for group approve"; approving the invitation removes only that row (no member added — real semantics: approve just moves `pending_owner` → `pending_user`); the join request still accepts normally afterward | GRP-7 |
| Invitations section accepts an invitation and navigates into the new group, sport pill included | Accept → lands on the new group's Posts tab; **GRP-8 part 1**: `SportSwitcher`'s Pickleball pill is now active (`aria-pressed="true"`) — no more forcing "All" first, since B15 added `sportId` to the invitation | SPORT-3: renamed from Basketball. Also asserts the merged-inviter copy: "Group invitation from Priya Shah" |
| A group selection on the Groups page survives switching sport on Home Feed, but not an explicit "All" click on the Groups page itself | Open a group (Pickleball pill active) → switch to Home, click "All" there → back to Groups, group still open, pill still Pickleball → click "All" directly on Groups → group deselected | SPORT-3: renamed from Tennis. Regression guard for the `homeFeedStore`/`groupsPageStore` split. Waits for Home Feed's own `<h1>` before touching its Sport filter — same shared-accessible-name race as `feed-groups-journey.spec.ts` step 9, reproduced under parallel headless runs |
| Invitations section is absent once there are none to show | Reject → **GRP-8 part 2**: opens `RejectInvitationConfirmDialog` first (optional reason, left empty here) → confirming inside the dialog removes the row | Exercises "reason is optional" (user decision) |
| Join requests section withdraws the current user's own pending request | `mockJoinRequest` seeded via a new admin route (`seed-join-requests` — no existing e2e coverage of `JoinGroupModal`'s search UI to drive instead) → "Riverside Hoopers" row visible with a "Withdraw" button → clicking it empties the section | **GRP-8 part 3** |
| Accepting an invitation for a sport the invitee lacks offers to add it first | Test user's sport profiles zeroed via `seedZeroSportProfilesOnNextLoad` → Accept → `AddSportIntroDialog` ("This Pickleball group…", OK button) → `AddSportModal` pre-selected to Pickleball → submitting adds the profile then accepts the invitation, landing on the new group's Posts tab | **GRP-8 part 5**. SPORT-3: renamed from Basketball |

### `e2e/flows/friends-journey.spec.ts` (FRIEND-1 + CLIENT-NOTIF-5 + FRIEND-2, one `test()` with 8 steps)

Uses `mockFriend` ("Priya Shah", Friends), `mockIncomingFriendRequest` ("Hana Kim" → the test user,
Friend Requests), `mockSentFriendRequest` ("Diego Alvarez", outgoing, also Friend Requests), and
`mockSearchResultUser` ("Owen Clarke", `friendshipStatus: 'NONE'`, Add-mode-only).

| Step | What it checks | Notes |
|---|---|---|
| 1. the 3 sections render | No Online or Offline region (no presence system); Blocked "Nothing here yet." (no blacklist backend); Friend Requests shows Hana Kim; Friends shows Priya Shah | CLIENT-MEDIA-1 merged Online and Offline into Friends |
| 2. rail search filters in place | Typing "priya" narrows Friends to Priya Shah, empties Friend Requests to "No matches." | No debounce — this is the rail's local filter, not Add mode's directory search |
| 3. select an existing friend | Profile panel shows bio; chat panel visible; no "Send a friend request" button; the `FRIENDS`-status action (on the sports line) shows the "Friend" menu button (FRIEND-2) | |
| 4. Add friend searches the real directory + sends a request | "Add friend" → type "Owen" → `Matches for "Owen"` → select → real `POST /users/friends/requests` → panel shows "Waiting for response" status **+ a "Cancel request" button** (CLIENT-NOTIF-5) | Exercises the debounced `GET /users/search` end-to-end, not MSW-bypassed |
| 5. cancel withdraws an outgoing request but keeps the person selected (CLIENT-NOTIF-5 + FRIEND-2) | Clear search → select "Diego Alvarez" (`mockSentFriendRequest`, outgoing) from Friend Requests → "Cancel request" → real `DELETE /users/friends/requests/{id}` → row disappears from Friend Requests, **panel stays open on Diego re-resolved to `NONE`** ("Send a friend request" button, not the placeholder) | Exercises the stateful MSW delete handler (drops the row from `sentRequestsState`); `useFriendsPageData` carries the real `requestId` for `PENDING_SENT` and, FRIEND-2, keeps the selection via `keepSelectedAfterCancelId` |
| 6. the default friend list is intact | Add-mode "back to friend list" gone; Friends still shows Priya Shah | |
| 7. accept moves the request **and keeps the new friend selected** | Select Hana Kim (Accept/Decline visible) → Accept → disappears from Friend Requests, appears in Friends; the panel re-resolves her to a friend (the `Friend` menu button is shown, not the empty-selection placeholder) | Exercises the stateful MSW accept handler (moves the row from `receivedRequestsState` into `friendsState`); regression guard for the FRIEND-2 fix that widened the auto-clear gate to `isFetching` so the refetch race can't drop the selection |
| 8. unfriend via the Friend menu (FRIEND-2) | Select Priya Shah → "Friend" button → `Unfriend` menuitem → `UnfriendConfirmDialog` ("Do you really want to unfriend Priya Shah?") → confirm → real `DELETE /users/friends/{id}` → row disappears from Offline, panel back to the "Select a friend…" placeholder | Exercises the new stateful MSW delete handler (drops the row from `friendsState`); `useFriendsPageData.unfriend` clears the selection on success, same as decline/cancel. The dialog is chrome-light — no header bar; its `DialogTitle` is `sr-only` |

**Removed (CHAT-9, 2026-07-28):** a 7th step asserted `FriendChatPanel`'s old local-state-only mock
chat didn't persist across a re-selection. CHAT-9 wired the panel to the real chat service
(`useDirectChatData`), so that premise is no longer true. Real, MSW-backed chat e2e coverage now lives
in its own spec — `direct-chat.spec.ts` below (CHAT-10) — not folded back into this file, per this
repo's one-spec-per-feature convention.

### `e2e/flows/group-chat.spec.ts` (CHAT-10, one `test()` with 7 steps)

Covers `GroupChatTab` (CHAT-8), wired to a new MSW backend for chat (`mocks/handlers/chat.ts` — a
separate, unwrapped-JSON backend, not the monolith's `ApiResponse<T>`) plus editing/deleting
(CHAT-13) and typing indicators (CHAT-15). Real-time push is proven via a fake, in-page `WebSocket`
(`mocks/fakeChatSocket.ts`) rather than a second real browser client — the app's chat socket is
receive-only (every mutation is REST, see `useChatConversation.ts`), so a fake that fires `onopen`
and lets the test drive `onmessage` is a complete substitute, not a partial one; the mock server
itself has no WebSocket support and doesn't need any. Uses `mockGroup` ("Friday Night Football").
Happy-path only (user decision, 2026-07-28) — failed-send/403-membership-gate states are `CHAT-11`'s
scope. Attachments (CHAT-16) aren't shipped yet, not covered.

| Step | What it checks | Notes |
|---|---|---|
| 1. empty state | "No messages yet." renders | |
| 2. send | Message appears, composer clears | Real `POST /conversations/:id/messages` against the mock |
| 3. reload persists | Reload + re-select group + Chat tab → message still there | Proves `GET /conversations/:id/messages` history, not local-only state |
| 4. edit | Own message's "Edit message" button → edit box → Save → new content + "(edited)" marker | `PATCH /conversations/:id/messages/:messageId` |
| 5. delete | "Delete message" → "Message deleted" placeholder, original text gone | `DELETE /conversations/:id/messages/:messageId`, content scrubbed |
| 6. real-time push | `pushChatEvent` simulates a `MESSAGE_CREATED` frame from "Priya Shah" → appears with no reload | Exercises the fake WebSocket, not a REST round trip |
| 7. typing indicator | `pushChatEvent` simulates `USER_TYPING` start → "Priya Shah is typing…" appears; stop → clears | |

### `e2e/flows/direct-chat.spec.ts` (CHAT-10, one `test()` with 7 steps)

Same shape and scope as `group-chat.spec.ts` above, for `FriendChatPanel` (CHAT-9) instead — see that
entry for the shared design notes (fake WebSocket, happy-path-only scope, mock chat backend). Uses
`mockFriend` ("Priya Shah", id `priya-shah`), selected via the Friends section rather than a group
switcher + tab click.

| Step | What it checks | Notes |
|---|---|---|
| 1. empty state | "No messages yet." renders | |
| 2. send | Message appears, composer clears | |
| 3. reload persists | Reload + re-select Priya Shah → message still there | |
| 4. edit | "Edit message" → edit box → Save → new content + "(edited)" marker | |
| 5. delete | "Delete message" → "Message deleted" placeholder | |
| 6. real-time push | Simulated `MESSAGE_CREATED` from Priya Shah appears with no reload | |
| 7. typing indicator | Simulated `USER_TYPING` start/stop shows and clears "Priya Shah is typing…" | |

**Conversation id note (both specs above):** the mock chat session (`handlers/chat.ts`) assigns
conversation ids starting at `90001`; each test gets a fresh session with exactly one conversation
opened, so `90001` is deterministic in step 6/7's `pushChatEvent` calls, not a hardcoded guess.

### `e2e/flows/msw-setup.spec.ts` (proves the mock server itself works; AUTH-14: uses `/api/auth/callback`, and logout answers 200 without a Bearer header)

| Test | What it checks | Notes |
|---|---|---|
| `MSW intercepts POST /api/auth/callback and returns the fixture` | Raw `fetch` from page context → asserts response body **and** cross-checks `GET /__mock/sessions/:id/requests` shows the call | The request-log check is MSW-1's replacement for the old `response.fromServiceWorker()` assertion |
| `MSW returns 401 for a code it does not know` | | |
| `MSW rejects /api/auth/refresh without a valid refresh cookie` | | |
| `MSW answers /api/auth/logout without an Authorization header` | | A26: logout is public and cookie-driven, so it is a 200 |

This file exists specifically to prove the mocking layer works in isolation, before any real UI
consumer exercises it — no login form is used, just raw `fetch()` calls.

### `e2e/flows/timestamps-time-zone.spec.ts` (C13 slice 1, 1 `test()` with 2 steps)

The only spec that pins the browser's time zone outside UTC (`test.use({ timezoneId: 'Asia/Ho_Chi_Minh' })`); the config sets no zone, so every other spec runs in the host's zone: UTC in CI, where a time with no zone and the same time with a `Z` are the same moment, so none of them can see the bug class C13 fixes (the API wrote times with no zone, a browser read them as local time, a post made just now showed 7 hours old in UTC+7). The mock server stamps a created post with `new Date().toISOString()`, the wire format the server now writes.

| Step | What it checks | Notes |
|---|---|---|
| the browser really is in UTC+7 | `getTimezoneOffset()` is -420 and `new Date('...Z')` is 7 hours later than the same string with no zone | Makes the next step non-vacuous: if the project's zone is ever dropped, this step fails first |
| a new post shows "just now" | Create a post from the composer; the first article shows the text and "just now", not "7h ago" | Mutation-checked: the mock writing the time without its `Z` fails here with a 7-hour-old label |

### `e2e/flows/post-deep-link.spec.ts` (FEED-12, 2 independent `test()`s)

`/posts/:postId` is a real, URL-addressable route (Option A: renders `HomeFeedPage` underneath, dialog
pre-opened) — this file is the dedicated coverage for that, separate from the in-feed click-to-open
path other specs already exercise incidentally.

| Test | What it checks | Notes |
|---|---|---|
| `loading a shared post link directly renders the post + comments, even outside the feed's first page` | `seedPaginatedFeedOnNextLoad(mockSessionId)` (21-post fixture) → direct `seedAuthenticatedSession(page, '/posts/1980')` (post **1980**, index 20; fixture ids fall with age since FEED-15 — only reachable via "Load more" on page 0) → dialog renders the right post/comments on a cold load; closing returns to `/` with the normal Home Feed visible | Drives the real "shared link, not logged in yet" flow end-to-end (redirect to `/login`, bounce back) — the same generic mechanism AUTH-8's step 7 already covers, not something FEED-12 built itself. Proves the dialog doesn't depend on the feed having paginated the post into view first. |
| `opening comments from the feed updates the URL, and closing returns to it` | Click a post's "View comments" from `/` → URL becomes `/posts/{id}` → Close → URL back to `/` | Confirms the in-feed path is also URL-addressable now (`navigate` push on open, `replace` on close), not just the direct-load path above |

### `e2e/flows/matches-journey.spec.ts` (CLIENT-SESSION-1/…/CLIENT-SESSION-9, CLIENT-SESSION-17, CLIENT-SESSION-21, CLIENT-SESSION-22, CLIENT-SESSION-23, CLIENT-SESSION-29, CLIENT-SESSION-30, CLIENT-SESSION-34, SPORT-10, one `test()` with 11 steps + steps 3b/3c/5b/5d/8c/10b/10c/10c-2 + 3 separate `test()`s)

`/matches` (real page, replacing `ComingSoonPage`) — list/create/join/leave/cancel, plus
CLIENT-SESSION-4's invite/auto-approve fields and approval queue, plus CLIENT-SESSION-5's
favorite-locations round trip, plus CLIENT-SESSION-6's Discover grid / "My sessions" panel split,
plus CLIENT-SESSION-8's inline "Discussion" section, plus CLIENT-SESSION-9's card-level
Join/Accept/Cancel/Leave action button. CLIENT-SESSION-9 also split each session card's single
"View details" button into two sibling buttons ("View details" + the participation action, when
one applies), so every step that opens a card by clicking on its title now disambiguates via
`{ name: /<title> — View details/ }` instead of a bare title regex — both buttons' aria-labels
contain the title.
Fixtures: `mockSession` (standalone, created by the test user, `participantCount: 0`),
`mockGroupSession` (linked to `mockGroup`, created by someone else — the test user is only a
`group_member`), `mockOwnedGroupSession` ("Ladder night", the test
user is `group_owner` — `canManage` true), `mockDiscoverableSession` ("Weekend 5-a-side",
standalone, created by someone else, Badminton (SPORT-3: was Soccer) — a sport the test user holds an active profile for —
the only fixture eligible for `GET /sessions/discover`; every other session fixture is either
self-created or `GROUP_RECURRING`; **CLIENT-SESSION-17: carries `attributes` with two `#ref` values
(`match/racketModel` LIST, `match/racketBrand` SINGLE) + one own node (`match/format`) so step 9 and
the `not-joined` visual state exercise `SessionAttributesSummary`**), `mockFriend` (the invite-friend field's search target), and
`mockSessionJoinRequest`/`mockSecondSessionJoinRequest` (two pre-seeded `REQUESTED` rows on
`mockOwnedGroupSession` — same "pre-seed the other person's row" precedent as
`group-invitations.spec.ts`'s `mockGroupJoinRequest`, since this mock server has no second live
authenticated identity to actually request-join as). **CLIENT-SESSION-29:** `mockRequestedSession`
("Wednesday scrimmage", group-linked, pre-seeded via `mockUserRequestedRow` — the test user's own
`REQUESTED` row, same fixture `home-feed-journey.spec.ts`'s CLIENT-SESSION-12 coverage already
seeded) is now also asserted here (step 10c), the first `matches-journey.spec.ts` use of it. All
session fixtures carry
`autoApprove: true` (real SESSION-6 backfilled every pre-existing session this way; only a
genuinely new session created mid-test defaults to `false`). The create step searches the
pre-seeded `mockLocation` rather than exercising `LocationPicker`'s paste-a-link/resolve flow —
that's covered by `LocationPicker`'s own component/Storybook tests, not e2e. (`locations.ts`'s
default state also carries `mockBadmintonLocation` (sportId 1) — `/api/locations/search` filters
by `sportId`, and the CLIENT-SESSION-17 `#ref`-payload test must create a Badminton session.) Favorites start empty
each run (`mocks/handlers/locations.ts`'s `favoriteLocationIds`) — step 8 exercises the full
favorite/unfavorite round trip itself rather than relying on a pre-seeded favorite, since a
single-user mock can simulate that action directly (unlike step 7's REQUESTED rows). Steps 1-8
all target sessions that render inside the "My sessions" panel (`region` "My sessions") — the
Discover/"My sessions" split (CLIENT-SESSION-6) doesn't change where those assertions look, since
`page.getByText`/`getByRole('button', ...)` finds them regardless of which region they're in;
steps 9-11 (plus 10b) are what's actually new. **CLIENT-SESSION-22:** `mocks/handlers/sessions.ts`
gained a shared `discoverableSessions()` helper (filters by `sportId`/`title`/`locationId`, reused
by both `GET /sessions/discover` and the new `GET /sessions/discover/counts`) — `date` itself is
still not filtered by this mock (never was; every fixture session carries a fixed `scheduledStart`
unrelated to "today", and the client only ever requests one date/window at a time, so this doesn't
create any inconsistency a journey would notice).

**CLIENT-SESSION-23 — participant-scoped "My sessions".** "My sessions" is now two sections,
`region` "Upcoming sessions" (`GET /sessions/upcoming`) and `region` "History" (`GET /sessions/history`,
collapsed `<date> (<count>)` rows), both scoped server-side to the active sport pill; the wrapper
`region` "My sessions" and its Hide/Show toggle are unchanged. Both real endpoints are scoped by the
caller's **own participant row**, so `mocks/handlers/sessions.ts` now models that faithfully instead of
the old creator/group-membership fan-out: `GET /sessions/upcoming` (JOINED/INVITED rows, status
PREPARING/SCHEDULED/ONGOING, optional `sportId`/`date`+`viewerZoneId` — a 400 for `viewerZoneId` without
`date`, real `page`/`size` paging, `scheduledStart` ASC + status tiebreak) and `GET /sessions/history`
(`sportId` required → 400 without it; exactly one of `date`/`dateCount`; `before`; JOINED-only
CANCELLED/COMPLETED; dates bucketed by `viewerZoneId`) replace the removed `/sessions/mine` and
`/sessions/joined` handlers. The fixture user's **seeded participation**: `mockSession` (creator —
the real backend auto-JOINs a standalone creator, which the create handler now simulates too),
`mockGroupSession`, `mockOwnedGroupSession` and `mockCancelledSession` start JOINED,
`mockInvitedSession` INVITED, `mockRequestedSession` REQUESTED (excluded from upcoming, shown by
`/requested`), `mockDiscoverableSession` stays un-joined (the Discover/join fixture); their
`participantCount` includes the seeded row. New fixture `mockPreparingSession` ("Court booking
pending", Badminton, PREPARING, creator) — scheduled after every other upcoming fixture and Badminton
(not Pickleball) so `UpcomingMatches`' cap/sport-filtered counts in the Home/Groups/Friends/Profile specs
are untouched. New override `historyVolume` (`seedHistoryVolumeOnNextLoad`): `/history` also returns 22
synthetic dates for the requested sport, the newest (Jul 22) holding 23 sessions.

**CLIENT-SESSION-31 — `discoverVolume`.** New override (`seedDiscoverVolumeOnNextLoad`): `discoverableSessions` appends 25
synthetic Badminton sessions cloned from `mockDiscoverableSession` (ids 3000+, "Discover session N", varying participant
counts; no detail route, like `syntheticHistory`), and — only with the flag on — `GET /sessions/discover` pages them with
`slicePage` (client page size 10) instead of the always-one-page `mockPageResponse`. `/discover/counts` reads the same pool. Off
by default: no existing spec sets it, so every journey's `/discover` behaviour is unchanged.

**CLIENT-SESSION-30 — 24h range, join pop-ups, approval hints.** `mockSession` is the one fixture with a
`scheduledEndAt` (2026-08-01T21:00, start 19:00 — shows as "19:00 – 21:00"); every other fixture is open-ended. Any join
now opens the app-level "Got it" pop-up (`role="dialog"` named "You joined the session" / "Join request sent"), which
blocks clicks behind it — a spec that joins/accepts must dismiss it ("Got it", or "Open session" when the join came from a card, which also opens that session's detail). `mocks/handlers/sessions.ts`'s `DELETE
/sessions/:id/leave` now accepts `JOINED`/`INVITED`/`REQUESTED` rows (real SESSION-9 contract; it used to 400 on all but
`JOINED`, so "Cancel my request" couldn't be exercised).

| Step | What it checks | Notes |
|---|---|---|
| 1. load | `mockSession`/`mockGroupSession` render (My sessions), `mockDiscoverableSession` renders in the Discover region | |
| 2. sport filter | Clicking Pickleball narrows Upcoming to `mockSession`; no "All" pill to restore | SPORT-3: renamed from Basketball. **CLIENT-SESSION-23:** the sport is sent to `/sessions/upcoming` as `sportId` (server-side), not filtered client-side. `mockDiscoverableSession` (Badminton) isn't asserted here, covered by step 9 instead |
| 3. the created standalone session is already joined | Open `mockSession`'s detail → "Players (1/10)" with "Jordan Lee" listed → neither Join nor Leave shows | **CLIENT-SESSION-23:** was "join → 0→1"; `mockSession` now starts JOINED (creator auto-join, seeded), so there is no Join step. CLIENT-SESSION-10 hides Leave for the creator. The Join mutation stays covered by steps 5b (Accept from the card) and 9 (a Discover session) **CLIENT-SESSION-30:** also asserts the detail header range "Sat, Aug 1 · 19:00 – 21:00" and the "Auto approval. Created by Jordan Lee" line. **CLIENT-SESSION-37:** the creator of a `SCHEDULED` session is a read-only viewer, so "Session information" is collapsed (`aria-expanded="false"`) and "Jordan Lee" is not on screen until the "Players (1/10)" section is opened. |
| 3b. Discussion | Reopen `mockSession`'s detail → `region` "Discussion" shows the pre-seeded comment → post a new one → it appears | CLIENT-SESSION-13 added a second pre-seeded row to this thread (a `SESSION_SYSTEM` entry); this step asserts on the user comment's text specifically, so it was unaffected. CLIENT-SESSION-8. Reuses `mockSession`, still `SCHEDULED` (the session that used to be cancelled in the now-removed step 4) — the thread stays open regardless of `SessionStatus`, but this step targets the still-`SCHEDULED` case. `isCommentsForbidden` is never exercised here — this mock doesn't simulate the real backend's 403 for a non-participant (see the handler file's own note). CLIENT-SESSION-10 moved the composer (`SessionCommentComposer`) out of the "Discussion" region into the dialog's pinned footer — the composer's own textbox/Post-button queries are scoped to `dialog`, not `discussion`, from this step onward |
| 3c. heart button | Reopen `mockSession`'s detail → "Like" button shows count 0 → click → "Unlike" shows count 1 → click → back to "Like"/0 | CLIENT-SESSION-8. `mockSession` starts `isLikedByCurrentUser: false`/`likeCount: 0`; the round trip proves both `POST` and `DELETE /api/sessions/{id}/like` |
| 5. group session the caller already joined | Open `mockGroupSession`'s detail → "Leave" available, no "Join"; **CLIENT-GL-51:** the leave hint and the countdown ("Starts in 8 days, ...") show, Leave asks "Are you leaving?" and "Stay" keeps the place, then moving the clock to 10 minutes before the start makes Leave and its hint disappear with no reload (the test now pins the browser clock to 2026-07-25 so the fixtures' August starts are still ahead) | **CLIENT-SESSION-23:** seeded JOINED (was un-joined + "Join"). The test user is a `group_member`, not owner/admin, and didn't create it |
| 5b. card-level Accept + Leave | Click `mockInvitedSession`'s ("Tuesday drop-in") card "Accept" → flips to "Leave"; click `mockGroupSession`'s card "Leave" → **CLIENT-GL-51:** asks "Are you leaving?" (Stay keeps the card), then Leave → **its card disappears** from Upcoming | CLIENT-SESSION-9. **CLIENT-SESSION-23:** `/upcoming` is participant-scoped, so leaving removes the card (the old group fan-out kept it with a "Join" button). **CLIENT-SESSION-30:** Accept resolves to JOINED, so the "You joined the session" pop-up opens over the page and offers "Got it" and, because it came from a card, "Open session" — the step clicks it, and that session's detail (`Tuesday drop-in`, with "Leave") opens and is closed before the "Leave" card assertion. No detail dialog opens for either click — proves the card's own action button round-trips through `sessionKeys.all` invalidation |
| 5d. History section (CLIENT-SESSION-23) | `region` "History" shows one collapsed row "Aug 7, 2026 (1)" (`mockCancelledSession`, Pickleball, seeded JOINED) → no session text yet → click → "Monday night run" + "Cancelled" visible → click "Collapse …" → hidden again | Nothing is fetched for the date until its first expand (`HistoryDateSessions` mounts only while expanded) |
| 6. create | "Create session" → pick Pickleball → "Choose location" (opens the favorites dropdown) → "Choose a location…" → search "Riverside" → select `mockLocation` → fill start time/title → invite `mockFriend` (badge appears) → check "Auto approve join request" (warning appears) → submit → dialog closes, new session appears in the list | SPORT-3: renamed from Basketball. Two dialogs/a dropdown all open in sequence (`CreateSessionModal`, its `LocationFavoritesDropdown`, and the nested `LocationPicker`) — the dropdown's own menu items are queried via `page.getByRole('menuitem', ...)`, not scoped to `createDialog`, since `DropdownMenuContent` portals as a DOM sibling of the Dialog, not a descendant |
| 7. approval queue | Open `mockOwnedGroupSession`'s ("Ladder night") detail → "Waiting for approval (2)" shows both requesters → Approve one (moves into Players) → Reject the other with a reason → section disappears | Only renders for `canManage`; reject reveals an inline optional-reason box, not a second dialog. CLIENT-SESSION-10 renamed the "Participants" section to "Players" |
| 8. favorite a location, then pick it from the favorites dropdown | Open a new create form → dropdown shows "No favorites yet." → open `LocationPicker`, search "Riverside" → click the heart on `mockLocation`'s row (aria-label flips to "Unfavorite …") → select it → reopen the dropdown → the just-favorited location now lists instead of the empty state → selecting it sets the location again | Confirms `LocationFavoritesDropdown`'s real Radix `DropdownMenu` (`modal={false}`) actually works nested inside the Dialog — CLIENT-SESSION-2 had reverted an earlier attempt after it appeared broken live; CLIENT-SESSION-5 found and fixed the real cause (see its summary doc) |
| 8c. Status/Open slots/Fee filters narrow Discover (CLIENT-SESSION-29) | Check Status "Preparing" (never true for the mock's SCHEDULED-only baseline) → empty → uncheck → `mockDiscoverableSession` back. Fill the Open slots input with 7 (excludes it, 6 open < 7) → empty → 6 (6 open >= 6) → visible → Clear. Check Fee "Split cost" (it's FREE) → empty → uncheck → visible again | **Must run before step 9** — step 9 joins `mockDiscoverableSession`, which then drops out of the discoverable pool entirely (already-participating exclusion), so this step would have nothing left to assert against if it ran after. `mocks/handlers/sessions.ts`'s `discoverableSessions()` extended to actually filter on `status`/`minOpenSlots`/`feeType`/`maxFeeAmountVnd` (previously title/locationId only) so these assertions prove something real. **Revision (2026-09-23):** Open slots is now a direct inline input (`getByLabel('Minimum open slots')`), no Popover trigger to click first; Status became single-select (mutually exclusive, same "click again to clear" toggle) but the 2-click check/uncheck sequence this step already used still round-trips the same way |
| 9. discover → join → moves to My sessions | `mockDiscoverableSession` visible in Discover, not in My sessions → open its detail → **CLIENT-SESSION-17: the read-only "Session detail" `region` shows the stored `#ref` values** (`LIST` `#ref` `match/racketModel` as chips "Yonex Astrox 99" / "Li-Ning Axforce 90", `SINGLE` `#ref` `match/racketBrand` as plain "Yonex", own node `match/format` as "Doubles") → Join → **CLIENT-SESSION-30: the "You joined the session" pop-up opens on top of the detail — no "Open session" button, the join came from the detail — and is dismissed with "Got it"** → Leave button appears → close → now absent from Discover, present in My sessions | Both `useDiscoverFilters`/`useJoinedSessions` invalidate off the same `sessionKeys.all` root, so no manual reload/refetch is needed; the mock's `GET /sessions/discover` handler excludes any session the caller currently has a `JOINED`, `REQUESTED`, or `INVITED` row for (widened from `JOINED`-only by SESSION-42, matching the real backend's own widened exclusion — `mockDiscoverableSession` has no pre-seeded participant row for the test user, so this step's own assertions are unaffected by the widening). The `#ref` assertions prove `SessionAttributesSummary` maps a `#ref` node's stored shape onto the right render type by `cardinality`, not its inherited scalar `type` — `mockDiscoverableSession` now carries `attributes` |
| 10. search filters Discover (server-side `title`, debounced); the panel toggle hides/shows My sessions | Typing a non-matching string into the search box shows "No sessions to discover on Today." (the Today section's own empty state) in Discover; the "Hide my sessions"/"Show my sessions" button toggles the whole `region` "My sessions" | **CLIENT-SESSION-22 delta:** was a client-side substring filter (`useMatchesPageData`'s old `discoverSessions` memo) asserting "No sessions match your search." — now a real, debounced `GET /sessions/discover?title=...` request; the mock's `discoverableSessions()` helper (`mocks/handlers/sessions.ts`) filters by `title` to match |
| 10b. Date filter pill adds a second collapsible section | Open the Date pill (trigger reads "Today", exact — see revision note) → check the "Tomorrow (\<ordinal-day\> \<month\>)" checklist row → trigger shows "Date (2)" → a new collapsed "Tomorrow (N)" section header appears alongside "Today" → uncheck it again | CLIENT-SESSION-22 (absorbs CLIENT-SESSION-25's "real date picker" scope). A newly-checked date starts collapsed (no `/discover` fetch until expanded) — only the header + count (from `/discover/counts`) render; proves the multi-select Date pill and per-date section shell without depending on any particular session being discoverable on that date. **Delta (2026-09-22):** the checklist row's accessible name now carries its own date (`formatDiscoverDateOptionLabel`) — the section header below stays bare "Tomorrow" — so the checkbox selector doesn't match the exact string `'Tomorrow'`. **Delta (2026-09-23, CLIENT-SESSION-29):** the date format itself changed from `dd/MM` to `<ordinal-day> <month-abbrev>` (e.g. "2nd Aug") — the checkbox selector's regex updated to `/^Tomorrow \(\d{1,2}(st|nd|rd|th) [A-Za-z]{3}\)$/`. **Revision (2026-09-23):** the Date pill's own trigger label now shows the selected date itself when exactly one is checked (today, by default) rather than the generic "Date" — the step opens it via `getByRole('button', { name: 'Today', exact: true })` (`exact` needed since a bare "Today" match would also hit the "Collapse Today (N)" section-header button) |
| 10c. Requested sessions section shows the caller's own pending request (CLIENT-SESSION-29, SESSION-42) | `region` "Requested sessions" is visible → shows `mockRequestedSession` ("Wednesday scrimmage") → its card's participation-action button is "Wednesday scrimmage — Cancel" (`callerParticipation.status === 'REQUESTED'`, pre-seeded via `mockUserRequestedRow`) | New `GET /sessions/requested` MSW handler (`mocks/handlers/sessions.ts`) — the endpoint had zero mock coverage before this ticket despite backend SESSION-42 shipping weeks earlier. Section lives inside the Discover panel (below the filter row, above the results list), `/matches`-page-only — no modal equivalent |
| 10c-2. pending request hint + re-request pop-up (CLIENT-SESSION-30) | From the Requested section open "Wednesday scrimmage" → detail shows "Need host approval. Created by …" and "Waiting for host approval." → Cancel (**CLIENT-GL-51:** asks "Cancel your request?" first; "Keep waiting" keeps it, then Cancel withdraws it) → "Join" returns and the hint is gone → Join → the "Join request sent" pop-up ("Waiting for host approval. Feel free to chat while you wait.", no "Open session") → "Got it" → the detail is back to "Cancel" + hint → Close | `mockRequestedSession` is `autoApprove: false`, so the re-request lands on `REQUESTED` (not `JOINED`); ends in the same state it started, so step 11 is unaffected. Relies on the leave handler accepting a `REQUESTED` row |
| 11. create without location/fee → "Are you ready?" → Preparing → fill the gaps section by section → schedule confirmation → Scheduled | Create a session leaving Location and Fee blank (the amber "Missing: location" / "Missing: fee" chips show) → **Create session** opens the incomplete "Are you ready?" popup listing Location and Fee → **Create preparing session** → the new card's detail modal shows "Preparing", the host banner and a disabled **Mark it scheduled** → **Edit** on the Where section (third Edit; Discard and Save replace it and the other Edit buttons lock) → pick the location step 8 favorited from the favorites dropdown → **Save** (no confirmation yet, the fee is still missing) → **Edit** on Cost (fifth) → check Free → **Save** → the complete "Are you ready?" popup opens by itself → **Let's go** → status "Scheduled", the banner and every Edit button disappear | CLIENT-SESSION-34 (rewrites CLIENT-SESSION-21's step: the completion region and the footer "will be created as Preparing" line are gone). Creates its own session live rather than using a pre-seeded fixture (see `sessions.ts`'s note on why no static `PREPARING` fixture is seeded). The mock `PUT /sessions/:id` now follows SESSION-46 (409 unless PREPARING, no automatic flip, start/end and gender-slot rules) and `POST /sessions/:id/schedule` exists. **CLIENT-SESSION-34 also changed:** step 6 confirms auto-approve through its "Turn on" popup and the complete "Are you ready?" popup ("Let's go"); step 10's "Session detail" read-only summary is a static `field: value` row for that viewer (sections are collapsible only for the host of a Preparing session), asserted by text, not by a region; the `#ref` test no longer clicks "Session detail" (the section is open by default in the create form) and confirms the incomplete popup. |
| 12. the host cancels a standalone session nobody else has joined (CLIENT-SESSION-87) | On the just-scheduled "Needs setup" (only the host JOINED) open Cancel session, type a reason, confirm. The MSW cancel handler (SESSION-114) refuses `ONGOING` and another user's JOINED row with `SESSION_NOT_CANCELLABLE` / `SESSION_CANCEL_HAS_PARTICIPANTS`; that refusal is covered by Vitest, not by a spec. | The dialog shows the Cancelled badge and no Cancel session button |

**Separate test — SPORT-10 §2e reactivate nudge ("Yes" path):**

| Test | What it checks | Notes |
|---|---|---|
| Matches — a deactivated sport pill nudge, "Yes" reactivates it | `seedSoftDeletedSportProfileOnNextLoad(mockSessionId)` → the muted "Pickleball" Sport-filter pill → click → `ReactivateSportNudgeDialog` ("This sport profile is down…") → **Yes** → `POST /api/sports/profiles {isResume:true}`, dialog closes, the muted "Reactivate Pickleball" pill is gone and Pickleball is a normal pill | §2e. The `feed-groups-journey` nudge test covers **Later**; this covers **Yes** on a second non-profile page |

**Separate test — CLIENT-SESSION-23 History pagination ("Load more" at both levels):**

| Test | What it checks | Notes |
|---|---|---|
| Matches — History pages further back and pages a busy date (CLIENT-SESSION-23) | `seedHistoryVolumeOnNextLoad(mockSessionId)` → History shows 20 collapsed date rows, newest "Jul 22, 2026 (23)" first, with "Load more history dates" → expand Jul 22 → 20 cards → its own "Load more sessions for Jul 22, 2026" → 23 cards and the button goes away → collapse → 0 cards → re-expand → 23 straight from the cache → "Load more history dates" (the `before` cursor) → 22 rows, oldest "Jul 1, 2026 (1)", button gone | Its own `test()` so the journey's step 5d keeps a clean, un-inflated History. Synthetic sessions are generated per request for the asked sport (10:00–10:22 wall-clock so no zone offset crosses a date line) and have no detail route |

**Separate test — CLIENT-SESSION-17 `#ref` session attributes:**

| Test | What it checks | Notes |
|---|---|---|
| Matches — Session detail `#ref` attributes render, and land in the create payload | Open Create session → pick **Badminton** (Pickleball has no session schema) → expand "Session detail" → the `LIST` `#ref` ("Racket models you might bring") renders one checkbox per profile entry (`gear/racketModels` = 2; check `Yonex Astrox 99`) → the `SINGLE` `#ref` ("Racket brand") has nothing on the profile so shows only a dropdown ending in "Other…" + a hint → click the LIST `#ref`'s "Other…" → nested `Add — …` `Dialog` → type "Victor Thruster" → **Add** → it's a checked, selectable draft → fill title / a Badminton location (`mockBadmintonLocation`) / duration / open slot → **Create** → intercepted `POST /api/sessions` body's `attributes` **==** `{ 'match/racketModel': ['Yonex Astrox 99', 'Victor Thruster'], 'match/format': 'Doubles' }` | CLIENT-SESSION-17 Part B. Its own `test()` (own page + 30s budget). Proves the whole path: `RefField` (choices from `profile.attributes` at `prefillKey`) → nested Radix "Other…" `Dialog` → `useCreateSessionModalData.refDraftOptions` (session-local) → `submitCreate`'s `pickPaths(sessionAttributes, collectSchemaPaths(schema))` → the POST payload. Also the regression guard for the CLIENT-SESSION-16 `useMatchesPageData` `sessionAttributeSchema` spread-shadowing bug this ticket fixed (no RTL test renders `MatchesPage`). Needs `mockBadmintonLocation` — `/api/locations/search` filters by `sportId` |

### `e2e/flows/notification-bell.spec.ts` (CLIENT-NOTIF-1 + CLIENT-NOTIF-5 + FRIEND-2 + CLIENT-NOTIF-7 + CLIENT-GROUP-FUND-3 + CLIENT-GROUP-NOTIF-1, ten `test()`s — a 4-step journey + four regression/navigation cases + two for "Clear read" and the reject reason)

The `TopBar` bell + dropdown — unread badge, list-on-open, mark-read-on-click + shell-level
in-place modal, and "Mark all read". Fixtures: `mocks/handlers/notifications.ts`'s
`defaultNotificationsState` — 2 unread (id 1 aggregated to 2 distinct actors, `mockFriend`/Priya
Shah + a second inline actor "Hana Kim", exercising `getNotificationText`'s "and 1 other" branch;
id 2 a single-actor `session.join_request.created`) and 5 already-read (id 3,
`session.join_request.approved`, no actor — exercises the "Someone"-less approval-outcome copy;
ids 4 and 5, added by CLIENT-NOTIF-3, a `session.participant.left` and an actor-less
`session.status.started`; ids 6 and 7, added by CLIENT-NOTIF-5, a `user.friend_request.created`
(actor **Hana Kim**, who has a real pending *incoming* request in `handlers/friends.ts`) and a
`user.friend_request.accepted` (actor **Priya Shah**, an established friend) — the only two with
`entityType: 'USER'`, so the fixture covers every type the backend actually emits, a type missing
from it is how CLIENT-NOTIF-3's bug stayed invisible). **Ids 4-7 are seeded read on purpose:** the
unread count stays 2, so this spec's badge and mark-all-read assertions were not rewritten to
accommodate new fixture rows. Ids 1-5 reference `mockSession`'s id (1) as `entityId`; ids 6-7 use
the actor's own user id (matching U13's `UserEventProcessor`), which is what the Friends page
pre-selects. A third `user.friend_request.created` — pointing at an id in no list — is seeded
per-test via `seedUnavailableFriendRequestNotification` (mockServer action
`seed-unavailable-friend-request-notification`), not in the default fixture.
No coverage of the STOMP live-push path
here (NTF-3's own `NotificationStompIntegrationTest`/`useNotificationLiveSocket.test.tsx` already
cover it end to end) — this spec is scoped to the REST-backed list/read/badge behavior
CLIENT-NOTIF-1 actually built.

**Design note (2026-08-18, at pickup of a follow-up correction):** clicking a notification does
**not** navigate to `/matches?session={id}`. A first draft did that; the user flagged it live
(reported both the unwanted page switch and a concrete symptom of a real bug: navigating to
`/matches` with a different `?session=` while already on `/matches` silently did nothing, since
`MatchesPage`'s `initialSessionId` is only ever read from the URL once, at mount). Fixed by giving
`AppShell` its own shell-level `SessionDetailModal` instance (fed by the same
`useSessionDetailModalData` every page's own in-place "View details" modal already uses) — the bell
now opens that overlay directly, with **no URL change at all**, regardless of which page the caller
was on. Test 2 below is the regression case for the exact bug that motivated this.

| Step (`Notification bell journey`) | What it checks | Notes |
|---|---|---|
| 1. initial badge | Bell shows "2 unread notifications" before the dropdown is ever opened | Proves `useUnreadNotificationCount` alone drives the badge — no `GET /notifications` list call happens yet |
| 2. open — list fetched, aggregated text renders | Clicking the bell renders all 3 rows' derived text, including the 2-actor "and 1 other" phrasing and the no-actor approval-outcome sentence | First point the list query (`enabled: isOpen`) actually fires |
| 3. click a row | Clicking the aggregated unread row marks it read, opens `SessionDetailModal` in place (still on `/`, URL unchanged before and after), badge drops to "1 unread notifications" | Home Feed is the seeded starting page — proves the modal overlays it directly, no page switch |
| 4. Mark all read | Closing the modal, reopening the bell, clicking "Mark all read" clears the one remaining unread row and hides both the button and the badge | Fires one `PUT /{id}/read` per currently-loaded unread id (no bulk endpoint exists) — only id 2 needed marking, id 3 was already read |

`Notification bell journey — a group fund notification opens the group on its Fund tab` (CLIENT-GROUP-FUND-3) — `seedGroupFundNotifications` (mockServer action `seed-group-fund-notifications`) puts two unread `group.fund.task.assigned` / `verified` rows on `mockGroup` ("Friday Night Football"); the bell reads "Friday Night Football - a task waiting for you" and "... - your task was verified" (no person, no amount), and a click on the "task waiting" row lands on `/groups` with that group selected, the Fund tab active and the balance visible (the group's sport is Badminton, so the click also has to bring the sport pill).

`Notification bell journey — join request and invitation notifications read and open the right place` (CLIENT-GROUP-NOTIF-1) — `seedGroupMembershipNotifications` (mockServer action `seed-group-membership-notifications`) puts eight unread rows on `mockGroup` ("Friday Night Football"), one per group-impl B21 type, with a reason on `group.join_request.rejected` and `group.invitation.declined` (B36). The test opens the bell and reads all eight sentences (the group named in each, the person in six) and the two "Reason: ..." lines; then clicks three rows: `group.join_request.created` lands on `/groups` with the **Members** tab selected, `group.join_request.approved` with the **Posts** tab selected, and `group.invitation.created` on the "All" view (the discovery input visible, no group tabs). The three clicks prove the destination of each class of row (what the owner works on, an accepted request, an invitation addressed to the user); the full type-by-type table is a Vitest case in `useNotificationBellData.test.tsx`.

`Notification bell journey — clicking a notification while already on /matches` — seeds straight
onto `/matches` (which already renders `mockSession` as a "Sunday pickup run" card in its own "My
sessions" panel), opens the bell, clicks the aggregated row, and asserts the shell-level dialog
opens and the URL stays exactly `/matches` (no `?session=` appended, no reload). This is the
scenario that would have silently failed under the old navigate-to-`/matches?session={id}`
approach.

`Notification bell journey — a friend-request notification routes to /friends and pre-selects the
requester` (CLIENT-NOTIF-5) — opens the bell, clicks the "Hana Kim wants to be your friend" row
(fixture id 6, `entityType: 'USER'`), asserts the URL becomes `/friends`, the popover closes, and
the profile panel's **Accept/Decline** action bar is showing (i.e. Hana's pending incoming request
was pre-selected via router `location.state.focusPersonId`). Friend-request notifications are the
**one** type that navigates rather than opening a shell-level modal — the Friends rail's
incoming-requests section has no modal equivalent, and it's expanded by default on that page.
**FRIEND-2 guard:** then Accepts Hana (the `Friend` menu button appears), opens the menu → Unfriend
→ confirm, and asserts the **"Friend request unavailable"** dialog does *not* appear — once the
focus person has resolved once, a later user-caused disappearance can't re-raise it.

`Notification bell journey — a friend-request notification for a vanished requester shows the
unavailable dialog` (CLIENT-NOTIF-5) — seeds `seedUnavailableFriendRequestNotification`, clicks the
"Sam Rivera wants to be your friend" row whose `entityId` matches nobody in the friend/request
lists (request cancelled, or account deactivated), asserts the URL still becomes `/friends` but a
**"Friend request unavailable"** dialog opens instead of a pre-selection; "Got it" closes it and
the "Select a friend…" placeholder stays. `focusUnavailable` is derived in `useFriendsPageData`
from the `focusPersonId` prop + the live lists (no stored flag); the dialog's close navigates to
strip `location.state`, which is what flips it back off. This is a **`created`** notification —
the dialog is gated to that type.

`Notification bell journey — a stale "is now your friend" notification lands on /friends with no
dialog` (FRIEND-2) — seeds `seedStaleAcceptedFriendNotification` (a `user.friend_request.accepted`
row whose `entityId` matches nobody — the person accepted then unfriended since), clicks
"Sam Rivera is now your friend", asserts the URL becomes `/friends` and the "Select a friend…"
placeholder shows with **no** "Friend request unavailable" dialog. `focusReason: 'accepted'`
(carried on `location.state` from the notification type) suppresses `focusUnavailable`.

`Notification bell journey — "Clear read" removes the read notifications and keeps the unread ones`
(CLIENT-NOTIF-7, NTF-8) — opens the bell on the default fixtures (ids 1-2 unread, ids 3-7 read),
clicks "Clear read" and waits for the `GET /api/notifications?` that follows the `DELETE` (the list is
refetched once the call settles). Then asserts the approval, the two friend-request and the other read
rows are gone, the two unread rows are still there, the "Clear read" button has left (nothing read
loaded), "Mark all read" is still showing and the badge still reads "2 unread notifications" (only
read rows are deleted, so the count cannot change). The MSW handler
`http.delete('/api/notifications/read')` removes the session's read fixtures and answers with the count.

`Notification bell journey — a declined join request shows the reason the host gave` (CLIENT-NOTIF-7,
NTF-8) — seeds `seedRejectedJoinRequestNotifications` (mockServer action
`seed-rejected-join-request-notifications`, ids 9101 and 9102: two unread
`session.join_request.rejected`, "Sunday pickup run" with the message "The session is full, try the
next one" and "Tuesday night hoops" with `message: null`). Opens the bell and asserts both
"Your request to join ... was declined" lines, the "Reason: The session is full, try the next one"
line, and that exactly one "Reason:" line exists (the decline without a reason shows none).

### `e2e/flows/admin-route-guard.spec.ts` (ADMIN-1, ADMIN-4, 4 `test()`s)

The `/admin` route's **role** guard — the suite's first and only authorization coverage. Every other
spec logs in as `mockUser` (`roles: ['USER']`) and no route used `requiredRole` before ADMIN-1, so
`ProtectedRoute`'s role branch had never executed in a browser. Note the distinction this spec turns
on: existing *authentication* coverage (`auth-journey.spec.ts` step 7) proves a logged-out visitor is
redirected; nothing proved a logged-**in** user lacking a role is.

| Test | Asserts |
|---|---|
| a user without ADMIN is redirected away from /admin | Logs in as `mockUser`, navigates to `/admin`, lands on `/` with no "Admin" heading. The redirect is deliberately silent — `/admin` is unlinked, so not confirming it exists beats a 403 page (confirmed at pickup; a dedicated unauthorized page would be a `ProtectedRoute`-level change serving every future role-gated route). |
| a user holding ADMIN reaches /admin | Logs in as `mockAdminUser`, navigates to `/admin`, sees the shell heading, the section index ("Sections") with its "Sports" link, and **no** member-facing chrome — `/admin` sits outside `AppShell` on purpose. *(ADMIN-2 replaced the original "No admin sections are available yet." empty state this asserted, with the first real section link.)* |
| an admin logs out from the admin shell (ADMIN-4) | Clicks "Log out" in the `AdminLayout` header, lands on `/login`, then re-navigates to `/admin` and is bounced back — proving the session is genuinely cleared, not merely navigated away from. This is the exit that exists *because* the test above asserts TopBar (the app's only other logout control) is absent from `/admin`. |
| the control is present on a nested admin route (ADMIN-4) | Deep-links to `/admin/sports/1` and asserts the header's "Log out" is visible there too — the control lives in the layout, so it must survive on child routes, not just the index. |

Fixtures: `mockAdminUser` (see §5) plus a second refresh-token string,
`mockAdminRefreshToken`. **Why the extra token matters:** `/api/auth/refresh` previously returned a
single fixed `authResult` (always `mockUser`). Since `page.goto('/admin')` is a full app mount, the
bootstrap refresh runs on arrival — with one shared token the admin would have been re-identified as
a plain `USER` and redirected, failing the test for a reason unrelated to the guard. The handler now
resolves the account from the cookie, mirroring how a real session identifies itself.

What this catches that `src/features/admin/AdminLayout.test.tsx` cannot: a router-level mistake —
`/admin` nested in the wrong place, or reachable around the guard through route ordering. The RTL
test renders the same `routes` export, but only a real navigation exercises a full mount including
the bootstrap refresh.

### `e2e/flows/admin-sports.spec.ts` (ADMIN-2, ADMIN-4, SPORT-18, 8 `test()`s)

The sport master-detail admin screen at `/admin/sports` — the first admin section with real
behavior behind it. Both saves go through the real route tree, which is what distinguishes this from
`src/features/admin/AdminSportsPage.test.tsx`: only a real navigation proves `/admin/sports` and
`/admin/sports/:sportId` both resolve to the one page component, and that the section is reachable
from the `/admin` index.

| Test | Asserts |
|---|---|
| an admin edits a sport field and saves it | Logs in as `mockAdminUser`, enters the section from `/admin`, opens Badminton via "Show detail", edits Category, saves. Asserts the "Saved" status **and** that the new value appears in the master table — proving the mutation's `adminKeys.sportsAll()` invalidation actually refetches, rather than the panel alone updating. |
| an admin edits and saves the attribute schema | Deep-links to `/admin/sports/1`, confirms the fetched document is in the textarea, replaces it, saves. Covers the second of the two independent Save buttons. |
| an admin edits and saves the record schema (SPORT-18) | Deep-links to `/admin/sports/1`, confirms the record schema (COMPETITIVE) is in its own textarea with no hint, types a version-2 document (the hint "Results section stays hidden" shows, Save stays allowed), types `maxRecords: 0` and saves (the mock refuses it, the server text shows verbatim), saves a valid document ("Saved"), reloads and reads it back. Covers the third independent Save button and the hint. |
| a sport with no record schema shows an empty box with a placeholder, and a pasted schema saves (SPORT-18) | Deep-links to `/admin/sports/4` (no record schema in the mock): the textarea is empty with the "No record schema is stored" placeholder and Save is disabled; pastes a document, saves ("Saved"), reloads and reads it back. Guards against a pre-filled example that looks like stored data. |
| invalid JSON is rejected locally before any request | Types unparseable JSON, clicks Save, asserts the local parse error **and** — via a `page.on('request')` listener — that **no** `PUT` was issued at all. The "fires no request" half is the point: a server round trip for text that cannot parse is the failure this guards. |
| a deactivated sport is editable like any other (A11) | Deep-links to `/admin/sports/4` (inactive Tennis) and completes a full schema edit → save. This case **inverted mid-ticket**: A9's `GET`/`PUT` asymmetry (verified live — the member read really did 404 for an inactive sport while the matching `PUT` returned 200) was fixed by backend `A11` in the same branch, so the screen no longer has an inactive-sport special case to assert. |
| unsaved sport-field edits are confirmed before discarding (ADMIN-4) | Dirties Category, clicks "Log out", asserts the confirm dialog appears and the admin is still on `/admin/sports/1` and still signed in. Cancels, asserts the edit survives verbatim, then re-opens and confirms via "Discard & log out" to reach `/login`. Lives in this file rather than `admin-route-guard.spec.ts` because it needs a genuinely dirty form, which only this section has. |
| a clean form logs out with no confirmation (ADMIN-4) | Opens the same panel, touches nothing, clicks "Log out" and goes straight to `/login`. Guards the inverse failure — a guard that always prompts is as broken as one that never does. |

Fixtures: reuses `mockAdminUser`/`mockAdminRefreshToken` from `admin-route-guard.spec.ts` (see §5).
The sport handler (`e2e/mocks/handlers/sport.ts`) gained four ADMIN-2/A11 endpoints —
`GET /api/sports/all`, `GET /api/sports/all/:sportId/attribute-schema` (A11's admin read),
`PUT /api/sports/:sportId/attribute-schema`, and `PUT /api/sports/:sportId` — all session-keyed and
stateful, so a save shows up on the next read. Its catalogue deliberately carries an **inactive**
sport (Tennis, id 4) that the public `GET /api/sports` fixture does not.

Two deliberate fidelity choices in that handler, both there to make a regression fail loudly rather
than pass quietly. The **member-facing** `GET /api/sports/:sportId/attribute-schema` is still
registered and still 404s for an inactive sport, so anything that points the admin editor back at
the active-only path breaks a test. And `PUT /api/sports/:sportId` mirrors the real duplicate-name
response — which A11 changed from a **500** to a readable **400**, so the handler was updated with
it rather than being left describing the old behaviour.

Related docs: `client/docs/MVP/ADMIN-2_SPORT_ADMIN_MASTER_DETAIL_PAGE.md`.

### `e2e/flows/admin-sports-statistics.spec.ts` (SPORT-19, 3 `test()`s)

The statistics and ranking switch inside the "Record schema" section of the admin sport detail. The mock catalogue (`e2e/mocks/handlers/sport.ts`, `defaultAdminSportCatalog`) seeds Badminton on (its record schema lists scoreboard columns), Pickleball off, and Tennis on with no record schema. Admin screens are English-only, so the locators use English text.

| Test | Asserts |
|---|---|
| turning it on saves at once and survives a reload | `/admin/sports/3` (Pickleball, off): clicking the switch shows no dialog and the saved state (`aria-checked`) turns true; after `page.reload()` it is still true (the mock stored the PUT). |
| turning it off asks first, and cancel keeps it on | `/admin/sports/1` (Badminton, on): clicking opens "Switch off statistics and ranking?" naming the sport; Cancel closes it and the switch stays on; clicking again and "Switch off" saves, the switch turns off and stays off after a reload. |
| notes that an on sport with no scoreboard columns collects nothing | `/admin/sports/4` (Tennis, on, no schema): the `note` role mentions `STATISTICS_NOT_CONFIGURED`; `/admin/sports/1` (Badminton, on, columns listed): no note. |

Related docs: `client/docs/MVP/SPORT-19_ADMIN_SWITCH_FOR_A_SPORTS_STATISTICS_AND_RANKING.md`.

### `e2e/flows/admin-feedback.spec.ts` (CLIENT-FEEDBACK-2, 2 `test()`s)

The admin feedback list. `mocks/handlers/adminFeedback.ts` serves 45 synthetic rows (newest first; row `n` says "Feedback message n", every 5th has no sender name, every 7th has a line break) and pages them for real with the server's rules (size 20 by default, 50 at most), so the list has 3 pages (20, 20, 5).

| Test | What it checks |
|---|---|
| read and page | From `/admin` the "Feedback" link opens `/admin/feedback`; 20 rows, the first with its sender, message and page path; a sender-less row shows "Unknown user" and a message keeps its second line; "Page 1 of 3 · 45 in total" and Previous disabled; Next goes to `?page=2` and the rows change, the last page has 5 rows and Next disabled; Previous returns to page 2. |
| deep link | `/admin/feedback?page=3` opens the last page (5 rows) and a reload stays on it. |

### `e2e/flows/admin-import.spec.ts` (CLIENT-ADMIN-IMPORT-1, 3 `test()`s)

The admin page `/admin/import` that imports finished sessions with their games (SESSION-70's preview and apply, the file made by
SESSION-71's script), against `mocks/handlers/adminImport.ts`: one group (id 46, six members, two of them named "Ánh") and one
location (id 7); any other group is `404 GROUP_NOT_FOUND`, any other location `SESSION_LOCATION_SPORT_MISMATCH`. Names are matched
by first name ignoring accents and case, like the real server; an alias settles a clash; a name matching none or several blocks the
apply with `409 SESSION_IMPORT_UNRESOLVED_NAMES`. The "imported" sessions are kept per test session, so a repeated apply skips them.
What this covers that `AdminImportPage.test.tsx` cannot: the route and the link into it from the `/admin` index, a real file
upload through the browser's file input, the native `<select>` choosing a member, and the apply being repeatable.

| Test | Asserts |
|---|---|
| an admin previews a file, matches the names nobody matched, applies, and a repeat skips | Signs in as `mockAdminUser`, follows "Import sessions" from `/admin`, uploads a two-session file ("2 sessions from sheet 102026"), types group 46 and location 7, Preview. Both sessions are listed; "Ánh" (two members) and "Anh_VL" (nobody) each get a dropdown, "No member has this first name." shows for the second, and Apply stays disabled until both have a member. Choosing "Ánh Nguyễn" and "Ánh Vãng Lai" enables it; the first session opened reads "Hiếu Nguyễn, Ánh Nguyễn" and "Ánh Vãng Lai, Viên Nguyễn" with no "(not matched)". Apply: "Imported 2, already imported 0, failed 0."; Apply again: "Imported 0, already imported 2, failed 0." |
| a group that does not exist is refused with a plain message and the file is kept | Group 999: the alert reads "No active group has that id." (its own copy, not the server text), the file line, the typed id and an enabled Preview are still there |
| a file that is not an import file is refused before anything is sent | Uploads `{"hello":1}`: the alert reads "This isn't an import file made by the sheet script." and Preview stays disabled even with both ids typed |

Related docs: `client/docs/MVP/CLIENT-ADMIN-IMPORT-1_ADMIN_PAGE_TO_IMPORT_FINISHED_SESSIONS.md`.

### `e2e/flows/profile-journey.spec.ts` (PROFILE-8, one `test()` with 9 steps + 1 separate `test()` — SPORT-10)

The `/profile` page's full journey — header/bio, `SportSwitcher`, posting from the composer, the
comment modal, Settings tab save (a scalar attribute and a `DEFINITION_LIST` add-via-modal), Edit
Profile save, and the Memories placeholder.

| Step | Asserts |
|---|---|
| 1. load | Header shows "Jordan Lee" / "@jordanlee" (**CLIENT-REF-3:** no region segment — `mockMyProfile.regionId` is `null`, and `ProfileHeader` no longer falls back to the legacy `city` string) / the seeded bio, Posts tab selected by default, both of mockUser's own posts (`mockPost`/`mockGroupPost`, both Badminton) render |
| 2. SportSwitcher | Pickleball pill → "No posts yet for this sport." (mockUser holds a Pickleball profile but no Pickleball posts) → Badminton pill restores both |
| 3. composer | Typed content + "Post" (exact — `getByRole('button', { name: 'Post' })` without `exact: true` also matches "Post options"/the trending "#fridayrun 12 posts" button) → new article first, 3 total |
| 4. comment modal | Opens empty on the new post, adds a comment via `dialog.getByLabel('Add a comment')`, comment count bumps to 1 |
| 5. Settings tab | Skill level starts `intermediate`, Save disabled; changes skill level to `advanced` **and** the `SportAttributesFields` "Racket brand" attribute (a top-level `gear` field; SPORT-7 made the schema v3/nested but this step still edits the loose one), Save enables, saves, Save disables again and both values persist |
| 5b. Settings tab — CLIENT-SESSION-19 | Save starts disabled again; clicks "Add" on the `DEFINITION_LIST` attribute "Rackets you own", fills the `AddDefinitionRecordModal` (Model/Weight), submits — dialog closes, "Item 1" + the entered model render inline, Save enables — saves, Save disables again and the record still renders |
| 6. Edit Profile modal (**ACCOUNT-1**, **CLIENT-MEDIA-1**) | Avatar and Cover upload fields only (no First name/Bio); picks `e2e/mocks/assets/crop-test-picture.png` for the cover; the crop dialog shows the picture with the frame inside it (ratio 3:1) and the dashed avatar guide; the slider zooms the picture while the frame keeps its size; dragging moves the frame, not the picture; "Use this crop" uploads through the mock `upload-url` / PUT / `confirm` handlers; Save — the `PUT ./profile` body is exactly `{ coverMediaId }`; modal closes |
| 7. Account settings modal (**ACCOUNT-1**, was step 6 Edit Profile; **CLIENT-REF-3**, expanded) | Opened from the avatar dropdown ("Your account" → "Account settings"). Prefilled ("Jordan" in First name); no legacy-country hint is shown (`mockMyProfile.country` = "USA", `countryId` `null`: the Country select is just empty; the hint was removed 2026-12-16); changes Bio; grants geolocation and clicks "Use my current location" (same `reference.ts` coordinate fixture `signup-locale.spec.ts` uses) — fills Region "Ho Chi Minh City" and Language "Tiếng Việt" (both untouched until now); Save — the `PUT .../profile` request body carries `countryId`/`regionId`/`location`; modal closes, new bio + `ProfileHeader`'s "@jordanlee · Ho Chi Minh City" render; reopening it via the dropdown shows it translated ("Cài đặt tài khoản" — the language save switched the UI locale live via `useSyncUserLocale`) **ACCOUNT-2:** also picks Gender "FEMALE" — the `PUT` body carries `gender: "FEMALE"` (the mock now 400s any value outside `MALE`/`FEMALE`, like U20), and the reopened (`vi`) modal shows `Giới tính` = `FEMALE`. |
| 8. Memories tab | `ComingSoonPage` placeholder (step 7 already left the UI locale on `vi`, so the tab/heading are asserted as "Kỷ niệm" (CLIENT-I18N-6) and the body as "Sắp ra mắt." (CLIENT-I18N-3)) |

**Two real MSW mutation gaps found and fixed at PROFILE-8's pickup** (neither existed before that
ticket — `PROFILE-7`'s visual-regression baselines never exercised a save, only a clean load):
`PUT /api/sports/profiles/:profileId` (`sport.ts` — merges `attributes` into the existing map rather
than replacing it wholesale, mirroring the real service's "omitted key keeps its stored value"
behavior) and `PUT /api/users/:userId/profile` (`friends.ts` — the `GET /api/users/:userId` own-id
branch `PROFILE-7` added was reading a fixed `mockMyProfile` constant; now backed by a new
session-scoped `myProfileState` field so a save actually changes what the next `GET` returns, same
"small stateful fake backend" pattern every other mutable fixture in this suite already uses).

**CLIENT-REF-3** widened `friends.ts`'s profile-update handler further: `countryId`/`regionId` (not
`country`/`city` free text, both dropped from the payload) resolve into `country`/`regionName`
display names from `reference.ts`'s `mockCountries`/`mockRegionsByCountryId`, same "both together"
semantics the real backend documents (U16). `preferences.ts` also went from a fixed `GET`-only stub
to a session-scoped `PUT`+`GET` pair (same pattern), so a saved language actually persists across a
refetch — needed for step 6's live UI-language-switch assertion above.

**Separate test — SPORT-10 Active/Inactive toggle:**

| Test | What it checks | Notes |
|---|---|---|
| Settings tab — deactivate a sport, then reactivate it via the muted pill | `seedSoftDeletedSportProfileOnNextLoad(mockSessionId)` makes Pickleball soft-deleted → its **muted** `SportSwitcher` pill opens the Settings tab (`role="switch"` reads "Pickleball profile: Inactive", Skill level + Save disabled) → the switch → "Welcome back to Pickleball!" confirm → Reactivate → switch reads Active, fields editable, Pickleball is an un-muted active pill → switch back → "hidden from your active sports" confirm → Deactivate → Inactive again | The muted pill routes into the Settings tab (not `AddSportModal` — that reactivate variant is for the non-Profile surfaces). `DELETE /api/sports/profiles/:profileId` (soft delete) + `POST { isResume: true }` both go through `SportProfileStatusConfirmDialog`. `SportProfileStatusConfirmDialog` duplicates its prompt in an `sr-only` `DialogTitle` + a visible `<p>`, so `getByText(...).first()` |

Related docs: `client/docs/MVP/PROFILE-8_E2E_PROFILE_JOURNEY.md`,
`client/docs/MVP/SPORT-10_ADD_SPORT_RESUME_REACTIVATION_FLOW.md`,
`client/docs/MVP/CLIENT-SESSION-19_ADD_MODAL_FOR_PROFILE_DEFINITION_LIST.md`.

### `e2e/flows/locale.spec.ts` (CLIENT-I18N-1 + CLIENT-I18N-7 + CLIENT-I18N-8 + CLIENT-I18N-9 + CLIENT-I18N-10 + CLIENT-I18N-11 + CLIENT-I18N-12, 8 `test()`s)

Proves `Accept-Language` actually follows `localeStore`'s active locale on real outgoing
requests — no language-picker UI ships in this ticket (CLIENT-REF-1/3 build one later), so
"switching locale" here means seeding `localStorage`'s `locale-storage` key via
`page.addInitScript` before the app's first script runs, the same storage key a future picker's
`setLocale` call would write.

| Test | What it checks |
|---|---|
| defaults to `en` with nothing stored | Fresh context, log in via the real form — every captured `/api/` request's `Accept-Language` header is `en` |
| follows a locale stored before the app loads | `addInitScript` seeds `locale-storage` = `{"state":{"locale":"vi"},"version":0}` → `<html lang="vi">` on `/login` before any login attempt, and every captured request (incl. the pre-login `/auth/refresh`) carries `Accept-Language: vi` |
| Groups page renders Vietnamese copy under a stored `vi` locale (CLIENT-I18N-7) | Same seeded `vi` locale, log in, click the `Nhóm` nav button → `/groups`; the sr-only `<h1>` is `Nhóm`, `Tham gia nhóm` is visible, `Tạo nhóm` opens a dialog of that name whose `Tên nhóm` field is visible (scoped to the dialog with `exact: true` — the discovery search's `Tên nhóm hoặc mã mời` aria-label would otherwise substring-match) |
| Friends page renders Vietnamese copy under a stored `vi` locale (CLIENT-I18N-8) | Same seeded `vi` locale, log in, click the `Bạn bè` nav button → `/friends`; the sr-only `<h1>` is `Bạn bè`, the rail search (`Tìm bạn bè`), `Thêm bạn` button, `Lời mời kết bạn (n)` section header and the "Chọn một người bạn…" empty-state prompt all render translated |
| Notification bell renders Vietnamese copy under a stored `vi` locale (CLIENT-I18N-9) | Same seeded `vi` locale, log in on `/`, click the `Thông báo` bell button; the popover dialog opens and its heading `Thông báo` is visible |
| Matches page renders Vietnamese copy under a stored `vi` locale (CLIENT-I18N-10) | Same seeded `vi` locale, log in, click the `Chơi` nav button → `/matches`; the sr-only `<h1>` is `Chơi`, the `Khám phá buổi chơi` and `Buổi chơi của tôi` regions and the `Trạng thái` filter render; `Tạo buổi chơi` opens the `Tạo buổi chơi của bạn` dialog and submitting it empty shows `Vui lòng nhập tên buổi chơi.` |
| Sport names render in Vietnamese under a stored `vi` locale (CLIENT-I18N-11) | Same seeded `vi` locale, log in, `Chơi` → `Tạo buổi chơi` opens the Create Session dialog; the sport picker shows `Cầu lông` and no English `Badminton` (`getSportLabel` via `common:sport.*`) |
| LocationPicker renders Vietnamese copy under a stored `vi` locale (CLIENT-I18N-12) | Same seeded `vi` locale, log in, `Chơi` → `Tạo buổi chơi`, pick a sport, `Chọn địa điểm` → `Chọn một địa điểm…` opens the `Chọn địa điểm` LocationPicker dialog (`Tìm địa điểm` search box, `Tìm` button, dialog-header `Đóng`); `Không tìm thấy? Thêm địa điểm mới` switches to the `Thêm địa điểm mới` create mode (`Quay lại tìm kiếm`, `Dán liên kết chia sẻ`, `Lưu & dùng địa điểm này`) |

Headers are captured via Playwright's own `page.on('request')`, not a dedicated MSW handler
inspecting the header — simpler and equally reliable, a deliberate deviation from the ticket's
"MSW handler inspection" wording. `e2e/mocks/handlers/preferences.ts` (`GET
/users/me/preferences`, `language: null`) exists so `RootLayout`'s `useSyncUserLocale` — now an
unconditional fetch on every authenticated session — doesn't 404 across the rest of this suite;
its `null` response never overrides the seeded locale in either test here.

Related docs: `client/docs/MVP/CLIENT-I18N-1_I18N_INFRASTRUCTURE_AND_LOCALE_STORE.md`,
`client/docs/MVP/CLIENT-I18N-7_TRANSLATE_GROUPS_PAGE.md`,
`client/docs/MVP/CLIENT-I18N-8_TRANSLATE_FRIENDS_PAGE.md`,
`client/docs/MVP/CLIENT-I18N-9_TRANSLATE_NOTIFICATIONS.md`,
`client/docs/MVP/CLIENT-I18N-10_TRANSLATE_SESSIONS_MATCHES.md`,
`client/docs/MVP/CLIENT-I18N-11_TRANSLATE_SPORT_NAMES.md`,
`client/docs/MVP/CLIENT-I18N-12_TRANSLATE_REMAINING_UNLOCALIZED_TEXT.md`.

### `e2e/flows/error-handling.spec.ts` (CLIENT-ERR-1, 5 `test()`s)

The app-wide error layer, with only the network faked (`page.route`). Related docs: `client/docs/MVP/CLIENT-ERR-1_GLOBAL_ERROR_HANDLING.md`, `documentation/md/ERROR_HANDLING_DESIGN.md`.

| Test | What it checks |
|---|---|
| unknown URL → not-found screen | Signed in, `/no/such/page` renders the "Page not found" heading (the router's `*` route, outside `AppShell`); "Back to home" returns to the Home Feed. |
| not-found screen follows the stored locale | With `locale-storage` = `vi`, the same screen reads "Không tìm thấy trang" / "Về trang chủ". |
| failed like → rollback + server-error toast | `POST /api/posts/*/like` answered 500: the optimistic like rolls back to 3 and the global toast "Something went wrong on our side. Try again." shows. |
| like with the network down → offline toast | The like request is aborted: the toast reads "Can't reach the server. Check your connection." |
| inline error does not also toast | The Add-sport 400 shows its own `role="alert"` in the dialog and no `[data-sonner-toast]` exists (the hook declares `errorDisplay: 'inline'`). |

### `e2e/flows/auth-errors.spec.ts` (CLIENT-ERR-2, reworked by AUTH-14, 4 `test()`s)

The sign-in's server errors localized from the error code, at the only place they can occur inside the app now: `/auth/callback`. The MSW handler answers 401 `AUTH_CODE_INVALID` for a code it does not know.

| Test | What it checks |
|---|---|
| unknown code | Localized "We couldn't sign you in" + the `AUTH_CODE_INVALID` line, URL stays on `/auth/callback`; "Try again" goes back to the Keycloak page |
| the same in vi | Vietnamese heading and line |
| backend 503 | A 503 `SERVICE_UNAVAILABLE` on the callback shows the sign-in-service line |
| forged `state` / Keycloak `error` | Refused with the same line and **no** `POST /api/auth/callback` |

Related docs: `client/docs/MVP/CLIENT-ERR-2_AUTH_ERROR_ADAPTATION.md`, `client/docs/MVP/AUTH-14_REDIRECT_LOGIN_CALLBACK_AND_TICKET_REACTIVATE.md`.

### `e2e/flows/auth-reactivate.spec.ts` (AUTH-10, reworked by AUTH-14, 3 `test()`s)

`signIn(page, 'deactivated')` makes `POST /api/auth/callback` answer 401 `ACCOUNT_DEACTIVATED` with `errorParams.reactivationTicket` (backend A26), so `/auth/callback` opens the re-activate dialog. No password is involved.

| Test | What it checks |
|---|---|
| confirm | `POST /api/auth/reactivate` carries `{ ticket }` and the user lands on Home Feed |
| decline | `POST /api/auth/reactivate/cancel` carries the ticket, no `/auth/reactivate` call is made, the user ends on the Keycloak page without a session |
| expired ticket | A 401 `REACTIVATION_TICKET_INVALID` keeps the dialog open with the localized line |

### `e2e/flows/account-settings-unsaved.spec.ts` (ACCOUNT-5, ACCOUNT-8, AUTH-21, U35, 9 `test()`s)

The unsaved-changes guard on Account Settings. Related docs: `client/docs/MVP/ACCOUNT-5_ACCOUNT_SETTINGS_UNSAVED_CHANGES_GUARD.md`.

| Test | What it checks |
|---|---|
| closing without edits | Esc closes the modal and no "Unsaved changes" dialog appears (the seeded user has no stored language, so this also proves detection pre-fills do not count). |
| Esc, keep editing, Discard | With a Bio edit, Esc opens the prompt; its Close keeps the modal and the edit; Discard closes the modal and no profile `PUT` was sent. |
| Save from the prompt | Saves the edit (`PUT` body carries the new bio), shows the "saved" toast and closes everything. |
| Save button (ACCOUNT-3) | Saves, shows the toast, keeps the modal open with the value and Save disabled again; Esc then closes without the prompt. |
| U34 unparseable phone refused | `555-0100` is refused (400 `INVALID_PHONE_NUMBER`): the localized message shows, nothing is saved and the dialog stays; correcting it to `0901234567` saves. (Replaced the U25 "saved and flagged on reopening" test; the hint for a stored legacy `INVALID` phone is a Vitest test.) |
| ACCOUNT-8 blank first name | An emptied First name: Save shows "Your first name can't be empty." under the field, focuses it and sends no `PUT`; the prompt's Save closes the prompt and returns to the same error (still no `PUT`); typing a name then saves (one `PUT`). The MSW profile handler also answers 400 `FIRST_NAME_REQUIRED` for a blank one, like U32. |
| AUTH-21 clean text | Typing `  Tran     ` into the emptied Last name keeps no leading space; leaving the field trims it to `Tran`; the saved `PUT` body carries `"lastName":"Tran"`. |
| U35 clear the country | After a country (Singapore, which has no default language, so the UI language cannot change under the test: BASELINE-UPDATE-7) is saved, emptying the select enables Save; the `PUT` carries `clearCountry: true` and no `countryId`; the field stays empty, Save disables, closing asks nothing. |
| U35 follow-up country default language | With no stored language, picking Vietnam sets the Language select to `vi`; Save sends `language: vi` to `/preferences` and the dialog comes back in Vietnamese ("Cài đặt tài khoản"). Waits for the language and country options to load first, the rule needs both lists. |

### `e2e/flows/account-change-password.spec.ts` (ACCOUNT-3, ACCOUNT-6, ACCOUNT-7, 11 `test()`s)

Changing one's own password from Account Settings. The auth handler mirrors `UserController.changePassword`: `PUT /api/users/me/password` answers 200, 400 `VALIDATION_FAILED` (new password under 8 characters) or, since backend U24 (ACCOUNT-6), takes exactly one proof: `currentPassword` (400 `CURRENT_PASSWORD_INCORRECT`, or the 429 lock for `mockLockedPassword`) or `verificationCode` (`mockVerificationCode`; 400 `VERIFICATION_CODE_INVALID` otherwise); `password1` is the realm policy refusal (400 `NEW_PASSWORD_REJECTED`). `POST /api/users/me/confirmation-code` answers `{ resendAfterSeconds: 60, expiresInSeconds: 900 }`. Related docs: `client/docs/MVP/ACCOUNT-3_CHANGE_PASSWORD.md`, `client/docs/MVP/ACCOUNT-6_PASSWORD_CONFIRM_DIALOGS_FOR_KEYCLOAK_USERS.md`.

| Test | What it checks |
|---|---|
| right password | Account settings > Change password opens the dialog; the fields post `{ currentPassword, newPassword }` (only the chosen proof is sent); the dialog closes, a "Your password was updated." toast shows and the user stays on `/profile` with Account settings still open. |
| wrong current password | The dialog stays open; "Your current password is incorrect." sits on the current-password field (alert + accessible description). |
| client validation | A new password under 8 characters, then a mismatched confirm, each show their hint and send no request. |
| Esc | Esc closes only the dialog; Account settings stays open. |
| email method (ACCOUNT-6) | "A code sent by email" > Send code posts `{ purpose: 'CHANGE_PASSWORD' }`; the pasted code and the new password post `{ verificationCode, newPassword }`; the dialog closes with the success toast. |
| wrong code | The code field shows "That code isn’t correct…" (the only alert); the dialog stays open. |
| policy refusal | `password1` shows the `NEW_PASSWORD_REJECTED` copy on the new-password field. |
| lock | `mockLockedPassword` (429 with `seconds`) disables "My password", moves to the emailed-code method and keeps "Try again in m:ss" on screen. |
| shared lock | After the lock in this dialog, Cancel and open Deactivate account: that dialog opens already locked, with the countdown (`passwordLockStore`; the backend allowance is per user, not per action). |
| 503 on the change (ACCOUNT-7) | A forced 503 `SERVICE_UNAVAILABLE` on `PUT /me/password` shows the shared "This service isn’t available right now. Try again later." line and keeps both typed passwords. |
| 503 on sending the code (ACCOUNT-7) | A forced 503 on `POST /me/confirmation-code` shows the same line, starts no "Resend in" countdown and leaves Send code enabled. |

### `e2e/flows/session-reminders.spec.ts` (CLIENT-SESSION-85, 2 `test()`s)

The session reminders dialog: the `/matches` header pill opens the list, and the footer of the Home rail's "Join a match" Discover dialog opens the add form. `mocks/handlers/sessionReminders.ts` mirrors `GET`, `POST` and `DELETE /api/session-reminders` with per-test state (the 10-reminder limit answers `409 SESSION_REMINDER_LIMIT_REACHED`; a `BEFORE` is given `fromAt` = now, an `AFTER` a `toAt` a day after its start). `mockUser` has no profile region, so "Your region" is disabled here.

| Test | What it checks |
|---|---|
| add, detail, delete | On Home with no upcoming sessions, after picking the Pickleball pill, "Join a match" opens "Discover today session", whose footer shows "Not found? Set a reminder."; its "Remind me" closes it and opens "New reminder" with the sport already chosen; "Your region" is disabled with its hint; saving with no venue shows "Choose a location." and sends nothing; the venue is chosen through the create form's picker ("Choose location" → "Choose a location…" → search "Riverside"); with "Before" the POST body is `{ areaType: 'LOCATION', locationId, timeMode: 'BEFORE' }` with a `zoneId` and no `fromAt`; the list shows "Pickleball · Riverside Courts" and "Before …"; Detail shows the time zone and Back returns; Delete leaves the empty line. |
| header pill | The "Remind me" pill beside "Create session" opens the "Reminders" list with the empty line and an enabled "Add a reminder"; Close hides it. |

### `e2e/flows/feedback.spec.ts` (CLIENT-FEEDBACK-1, 3 `test()`s)

The feedback entry and dialog. `mocks/handlers/feedback.ts` mirrors `POST /api/feedback` (blank message 400 `FEEDBACK_MESSAGE_REQUIRED`, over 2000 characters 400 `FEEDBACK_MESSAGE_TOO_LONG`, the message `mockRateLimitedFeedback` answers 429 `FEEDBACK_RATE_LIMITED` with `seconds: 600`; the real limit counts rows per user, which a stateless stand-in does not).

| Test | What it checks |
|---|---|
| 1280, send | The "Feedback" button is in the `Primary` nav row and not in the header; the dialog's Send is disabled while empty; the counter reads `25 / 2000`; the request body is `{ message, pagePath: '/friends' }`; the thank-you shows, Close closes it, and a second open starts with an empty draft. |
| 1280, rate limited | The 429 shows "You have sent a lot of feedback. You can send more in 600 seconds." in the dialog's alert, keeps the typed text and leaves Send enabled. |
| 375, TopBar | The nav row has no Feedback button; the icon button is in the header (`aria-label` "Feedback") and opens the same dialog. |

### `e2e/flows/account-change-email.spec.ts` (ACCOUNT-7, 18 `test()`s)

The email row of Account Settings and the change-email dialog. The handlers sit next to `GET /users/me` in `e2e/mocks/handlers/friends.ts` (they change the session's profile state) and mirror backend U26 and auth A33 in the real order: `PUT /users/me/email` checks the caller's proof (`rejectProof`, whose code errors carry `errorParams.purpose`), then the new-address code (purpose `NEW_EMAIL`), then the address. Addresses that trigger each refusal are fixtures: `mockTakenEmail` (409 when the code is requested), `mockRaceEmail` (409 only on the update), `mockSameAsCurrentEmail` (the account's own address in other case), `mockCodeLimitEmail` (429 daily limit), `mockTooSoonEmail` (429 resend lock, 42 s), `mockDownEmail` (503 on the request). The `emailUnverified` override (`seedUnverifiedEmailOnNextLoad`) starts the account unverified, once. Only a Re-send empties the typed proof; the first Verify keeps it. Most tests still type the password or code after Verify. Related docs: `client/docs/MVP/ACCOUNT-7_VERIFY_EMAIL_FROM_ACCOUNT_SETTINGS.md`, `modules/user/user-impl/docs/MVP/U26_CHANGE_EMAIL.md`.

| Test | What it checks |
|---|---|
| verified row | The row shows the address and "Verified"; no verification link. |
| password change | The password typed before Verify is still there after it; Verify posts the trimmed address and shows the code input beside a disabled "Re-send in 1:0x"; Update stays disabled until the proof and six digits are filled; the PUT carries `{ newEmail, newEmailCode, currentPassword }`; the dialog closes, "Your email was updated." shows, the row shows the new address Verified, and the avatar menu (login snapshot) shows it too. |
| emailed-code proof | "A code sent by email" > Send code posts `{ purpose: 'CHANGE_EMAIL' }`; the PUT carries `verificationCode` and no password. |
| wrong new-address code | The line sits on the new-address code input; every input is kept. |
| wrong current-address code | The line sits on the proof code, not on the new-address code. |
| wrong password | The line sits on the password field; the new-address code is kept. |
| taken at Verify | The line sits under the address, no code input appears, Verify stays enabled. |
| not an email | `not-an-email` then leaving the field shows "Enter a valid email address, like name@example.com." under it, Verify stays disabled and no request is sent. |
| same as current | "That is already your email address." under the address, whatever the case. |
| taken after Verify | The line sits under the address, the code step closes and its code is cleared, the password stays, Update is disabled, and editing the address leaves the 60 s countdown on the button. |
| resend lock | `VERIFICATION_RESEND_TOO_SOON` counts down on the button with no error line and no code step. |
| daily limit | The limit is told in words; no countdown starts. |
| Re-send | With a 1 s lock forced by `page.route`: Re-send empties the typed password and the typed new-address code, and Update goes disabled. |
| 503 on Verify | The shared try-again-later line under the address; no countdown. |
| 503 on Update | The shared line as the dialog alert; password, code and address are kept and Update stays enabled. |
| unverified row | "Not verified yet." > "Get verification now" posts `/me/email-verification`; the link becomes "Re-send in 1:0x" with the 12-hour hint. |
| 503 on the verification mail | The shared line shows under the status. |
| Esc | Esc closes only the dialog; Account settings stays open. |

### `e2e/flows/auth-logout-failed.spec.ts` (AUTH-14, 3 `test()`s)

A `503 SERVICE_UNAVAILABLE` on `POST /api/auth/logout` (Keycloak unreachable) keeps the refresh cookie on the backend, so the app keeps the session and says so. The 503 is simulated per test with `page.route` (once, then falls back to the MSW handler).

| Test | What it checks |
|---|---|
| Stay signed in | The dialog "Couldn't sign you out" opens; "Stay signed in" closes it, the user is still on Home Feed and a reload keeps the session |
| Try again | Retrying repeats the logout, which now succeeds and ends on the Keycloak page |
| vi | The dialog copy is Vietnamese |

### `e2e/flows/account-deactivate.spec.ts` (ACCOUNT-4, ACCOUNT-6, ACCOUNT-7, 12 `test()`s; AUTH-14: ends on the Keycloak page, the "log in again to re-activate" hint is gone)

Deactivating one's own account from Account Settings. The auth handler (`e2e/mocks/handlers/auth.ts`) mirrors backend U22 and U24: `POST /api/users/me/deactivate` takes exactly one proof, `currentPassword` (200 for `mockPassword`, 400 `CURRENT_PASSWORD_INCORRECT` for any other, the 429 lock for `mockLockedPassword`) or `verificationCode` (200 for `mockVerificationCode`, 400 `VERIFICATION_CODE_INVALID`, 400 `VERIFICATION_CODE_EXPIRED` for `mockExpiredCode`); neither or both is 400 `CONFIRMATION_REQUIRED`. Related docs: `client/docs/MVP/ACCOUNT-4_DEACTIVATE_ACCOUNT.md`.

| Test | What it checks |
|---|---|
| right password | Avatar menu > Account settings > Deactivate account opens the password dialog; the typed password is posted as `{ currentPassword }`; the user lands on `/login` and sees the re-activate hint. |
| wrong password | The dialog stays open with "Your current password is incorrect."; the URL does not change. |
| stacks over settings | The dialog opens over Account settings; Cancel returns to it with an unsaved Bio edit intact and nothing is sent. |
| Esc | Esc closes only the confirmation; Account settings stays open. |
| email method (ACCOUNT-6) | "A code sent by email" > Send code posts `{ purpose: 'DEACTIVATE' }`; "Resend in m:ss" is disabled; the pasted `123 456` posts `{ verificationCode: '123456' }` and the user lands on the Keycloak page. |
| wrong code | The code field shows the error and keeps the typed value. |
| expired code | `VERIFICATION_CODE_EXPIRED` copy is shown and the code input is emptied. |
| wrong password | The error offers "Use an emailed code instead"; one click switches the radio and shows Send code. |
| lock | The 429 disables "My password", checks the email method and shows Send code. |
| deactivate with unsaved edits | An unsaved Bio edit does not trap the sign-out: the user lands on `/login` and the "Unsaved changes" prompt never appears (ACCOUNT-5). |
| 503 on the deactivation (ACCOUNT-7) | A forced 503 on `POST /me/deactivate` shows the shared try-again-later line, keeps the typed password and the dialog, and signs nobody out. |
| 503 on sending the code (ACCOUNT-7) | A forced 503 on `POST /me/confirmation-code` shows the same line and starts no countdown. |

### `e2e/flows/user-errors.spec.ts` (CLIENT-ERR-3, 4 `test()`s)

The user module's coded errors (U21) localized from the error code. The form's own min/max stops an out-of-range height before it is sent, and the friend races cannot come from mock state, so each server error is forced with `page.route`. The friends mock handler (`e2e/mocks/handlers/friends.ts`) also mirrors the real codes now (409 for `ALREADY_FRIENDS`, `FRIEND_REQUEST_ALREADY_PENDING`, `NOT_FRIENDS`; `FRIEND_REQUEST_NOT_FOUND`; `SEARCH_KEYWORD_TOO_SHORT` and `GENDER_INVALID` with params). Related docs: `client/docs/MVP/CLIENT-ERR-3_USER_ERROR_ADAPTATION.md`.

| Test | What it checks |
|---|---|
| height rejected (en) | Account Settings save with a forced 400 `HEIGHT_OUT_OF_RANGE`: alert "Height must be between 50 and 300 cm.", modal stays open, input kept. |
| height rejected (vi) | Same alert in Vietnamese ("Chiều cao phải từ 50 đến 300 cm."); the locale is switched by writing `locale-storage` and reloading after login, since the login labels are English. |
| unfriend `NOT_FRIENDS` | Forced 409 on the unfriend DELETE: the dialog's alert shows "You're no longer friends with this person." instead of the generic "Couldn't unfriend". |
| accept `FRIEND_REQUEST_NOT_PENDING` | Forced 409 on accept: the toast "This friend request was already answered." appears. |

### `e2e/flows/sport-errors.spec.ts` (CLIENT-ERR-4, 4 `test()`s)

The sport module's coded errors (A25) localized from the error code. Each server error is forced with `page.route` (the MSW sport handler only fails on real conflicts). See `client/docs/MVP/CLIENT-ERR-4_SPORT_ERROR_ADAPTATION.md`.

| Test | What it checks |
|---|---|
| duplicate profile (en) | Add-sport submit with a forced 409 `SPORT_PROFILE_ALREADY_EXISTS`: the modal's alert reads "You already have a Badminton profile.", the modal stays open with the skill level kept, and no toast appears. |
| duplicate profile (vi) | Same alert in Vietnamese ("Bạn đã có hồ sơ Badminton rồi."); the locale is switched by writing `locale-storage` and reloading. |
| oversized attributes | Settings-tab save with a forced 400 `PROFILE_ATTRIBUTES_TOO_LARGE`: the alert is the generic "Couldn't save your sport details. Please try again." and never contains "4KB"; the draft stays. |
| deactivate, profile gone | Active toggle, then Deactivate, with a forced 404 `SPORT_PROFILE_NOT_FOUND`: the confirm dialog's alert reads "This sport profile no longer exists." |

### `e2e/flows/group-errors.spec.ts` (CLIENT-ERR-5 + CLIENT-GROUP-FUND-3 + CLIENT-GROUP-NOTIF-2, 15 `test()`s)

CLIENT-GROUP-NOTIF-2: `declining a join request that is gone` now confirms in the reason dialog before the forced 404 shows the error dialog.

The group module's coded errors (A11) localized from the error code (CLIENT-GROUP-FUND-3 adds `Leave group failure for the Treasurer shows the fund-specific text`: a forced `409 GROUP_FUND_TREASURER_CANNOT_LEAVE` on leave shows the Treasurer copy in the Settings tab's alert). Each server error is forced with `page.route` (the MSW group handlers do not fail on their own). Uses `mockOwnedGroup` ("Weekend Tennis Ladder") as `group-members.spec.ts` does. See `client/docs/MVP/CLIENT-ERR-5_GROUP_ERROR_ADAPTATION.md`.

| Test | What it checks |
|---|---|
| accept, already handled (en) | Members tab, accept Priya Shah's join request with a forced 409 `GROUP_JOIN_REQUEST_NOT_PENDING`: the error dialog's alert reads "This join request has already been handled.", no toast appears, "Got it" closes it and the tab stays usable. |
| accept, already handled (vi) | Same alert in Vietnamese ("Yêu cầu tham gia này đã được xử lý."); the locale is switched by writing `locale-storage` and reloading. |
| Invite friend, invites disabled | Invite a friend with a forced 403 `GROUP_MEMBER_INVITES_DISABLED`: the error pop-up reads "Members can't invite people to this group.", no toast, "Got it" closes it, and the Invite Friend modal stays open with the Invite button still there and no inline alert. |
| Join Group modal | Request to join with a forced 409 `GROUP_JOIN_REQUEST_ALREADY_PENDING`: the error pop-up reads "You've already asked to join this group. It's waiting for approval.", "Got it" closes it, and the Join Group modal stays open with no inline alert. The sport filter is narrowed to Pickleball first, because the MSW search reads a single `sportId`. |
| Create group, name taken | Forced 409 `GROUP_NAME_TAKEN`: the form alert reads "A group with this name already exists. Pick another name." and the typed name is kept. |
| Delete group | Forced 403 `GROUP_OWNER_REQUIRED`: the confirm dialog's alert reads "Only the group owner can do this." and the dialog stays open. |
| Settings save | Open Permission (sections start collapsed), toggle a permission, Save with a forced 403 `GROUP_OWNER_REQUIRED`: the save alert reads "Only the group owner can do this." and the toggle stays pressed (draft kept). |
| Privacy toggle | Open General first, then a forced 403 `GROUP_ADMIN_REQUIRED`: the privacy alert reads "Only the group owner or an admin can do this." |
| Leave group | As a plain member, Leave Group, then "Leave" in the confirmation, with a forced 400 `GROUP_OWNER_CANNOT_LEAVE`: the tab's alert reads "The owner can't leave the group. Transfer ownership first." |
| Decline a join request | Forced 404 `GROUP_JOIN_REQUEST_NOT_FOUND`: the error dialog reads "This join request no longer exists.", no toast; "Got it" closes it. |
| Withdraw a sent invitation | Forced 403 `GROUP_INVITER_ONLY`: the error dialog reads "You can only cancel invitations you sent." |
| Accept an invitation, group full | Forced 400 `GROUP_MEMBER_CAPACITY_REACHED` with `{max: 30}`: the error dialog reads "This group is full (up to 30 members)." |
| Reject an invitation | Forced 409 `GROUP_INVITATION_NOT_PENDING`: after the reject confirm closes, the error dialog reads "This invitation has already been handled." |
| Withdraw your own join request | Seeded request, forced 404 `GROUP_JOIN_REQUEST_NOT_FOUND` on the DELETE: the error dialog reads "This join request no longer exists." |

### `e2e/flows/post-errors.spec.ts` (CLIENT-ERR-6, 8 `test()`s)

The post module's coded errors (A18) localized from the error code. Each server error is forced with `page.route` (the MSW feed handlers do not fail on their own). "Pop-up" is the app-wide `PostActionErrorDialog` ("Post unavailable", one message and "Got it"). Behavior table: `client/docs/MVP/CLIENT-ERR-6_POST_ERROR_ADAPTATION.md`.

| Test | What it checks |
|---|---|
| shared link to a deleted post | `/posts/999` with a forced 404 `POST_NOT_FOUND` on the post load: the pop-up reads "This post no longer exists.", the comments modal never appears, no toast; "Got it" returns to `/` with the feed visible. |
| same pop-up in Vietnamese | Forced 403 `POST_FORBIDDEN` on a dead link with the locale stored as `vi`: the pop-up reads "Bạn không có quyền xem bài viết này.", "Đã hiểu" returns to `/`. |
| comment on a vanished post | Comments modal open, add a comment with a forced 404 `POST_NOT_FOUND`: the pop-up opens over the modal, no toast; "Got it" closes the pop-up **and** the modal (URL back to `/`). |
| like a deleted post | Forced 404 `POST_NOT_FOUND` on the like from a feed card: the pop-up opens; "Got it" closes it and the feed stays. |
| delete without permission | Forced 403 `POST_DELETE_FORBIDDEN` on delete: the pop-up reads "You can’t delete this post."; the post count is unchanged afterwards. |
| repeat like (409) | Forced 409 `POST_ALREADY_LIKED`: no toast and no pop-up; the optimistic flip rolls back and the like button shows its true state (count 3). |
| comment delete, `COMMENT_NOT_FOUND` | Add a comment, delete it with a forced 404 `COMMENT_NOT_FOUND`: no toast, no pop-up, the comments modal stays. |
| create post as a non-member | Forced 403 `POST_GROUP_MEMBER_REQUIRED` on create: the line under the composer reads "Join this group to post here.", no toast. (The composer clears its text on submit by existing design, so the text is not kept.) |

### `e2e/flows/session-form-layout.spec.ts` (CLIENT-SESSION-34 and CLIENT-SESSION-50, 5 `test()`s — one per phone width (320px, 375px), two at 1280px (the Who/When layout, and "Continue editing" focus), one for the leave-without-saving prompt)

Real-browser layout check (jsdom has no layout) of the sectioned create form and the Preparing detail on a phone. Each width fills the create form (sport, title, duration, open slot, "By gender" with male and female counts), creates a Preparing session through the incomplete "Are you ready?" popup, opens its detail, and checks the section header actions in view and edit mode.

| Test | What it does | Why it exists |
|---|---|---|
| `session form — on a wide screen "Who can join" sits to the right of Open slot, on the same row` (1280px) | Open the create form → the body is on top (scrollTop 0, no section scrolled itself into view on open) → the gap between two sections is about 6px → Starts at and Duration share one line, Ends at is below → the date selects of Starts at and Ends at are 176px (half of what they were, CLIENT-SESSION-50) and Duration starts less than 24px after the minute select → "Who can join" is to the right of Open slot, Anyone and By gender stacked in a column, Male slot and Female slot one per row with their inputs aligned | CLIENT-SESSION-34 owner feedback on the built form. |
| `session form — "Continue editing" focuses the first missing field, and the end date follows the start date (CLIENT-SESSION-50)` (1280px) | Open the create form, type an open slot → the Ends at date equals the Starts at date, its hour empty → Create session → "Continue editing" lands the focus on Duration and the When section flicks (Where does not; its computed border colour is the accent `rgb(55, 138, 221)` during the flick) → fill it, again → the "Choose location" button → tick Free, collapse Where, again → Where opens and the location button has the focus | CLIENT-SESSION-50. The focus is set after Radix has closed the popup and tried to give it back to "Create session", which only a real browser shows; the order (duration, location, fee) and a collapsed section opening are the ticket's rules. |
| `session form — closing the create form with unsent entries asks "Leave without saving?"` | Open the create form, nothing entered → Escape closes at once → reopen, type a title → Escape opens "Leave without saving?" → **Keep editing** keeps the form and its text → the Close button asks again → **Leave** closes it | CLIENT-SESSION-34. `matches-journey` step 8 now confirms "Leave" after closing with a chosen location. |
| `session form — create form and Preparing detail fit 320px, header actions are icon-only` (and the same at 375px) | Open the create form and fill it, including the Who section's gender rows → all five sections are visible and neither the dialog nor its scrolling body is wider than the viewport; the hour select is narrower than 80px → create a Preparing session → open its detail → the dialog does not overflow; the first section's **Edit** button is visible with its text span hidden (icon-only, accessible name kept) → click it → **Discard** and **Save** replace it, both icon-only, no overflow → discard, then Edit the Who section → "By gender" is checked and the widest section (slots, gender rows, mood) still fits | CLIENT-SESSION-34 (ticket "Tests": the 320/375px width check). The only spec that proves the header actions collapse to icons below `sm` and that the new Who rows never scroll sideways. |

### `e2e/flows/session-results.spec.ts` (CLIENT-GL-38, CLIENT-GL-39 and CLIENT-GL-50, 2 `test()`s: 5 steps and 6 steps)

**CLIENT-GL-49 additions (test 1, steps 1, 4 and 5):** with no valid record there is no scoreboard (`result-scoreboard`); after the save the scoreboard above the card has the headers `#`, Player, Games, Won, Lost, Win +/- (the mock schema's columns), the caller's row is the only `aria-current` one and reads "(You)", the winner row reads `1 1 1 0 +1`, and it does not scroll sideways at 320 px; in step 5 the Update dialog shows it too, and striking the only record out removes it.

The session detail's Result section and the record dialog. `overrides.resultsOngoing` (seed `seedResultsOngoingOnNextLoad`) makes the Pickleball fixture "Sunday pickup run" ONGOING with an end time an hour away and the fixture friend JOINED next to the caller; the mock server stores records like SESSION-50 (a bad record is REJECTED on its own, the others are stored). The mock schema is the badminton one (1 to 2 players a side, one required Point score above zero, winner on the left).

| Step | What it does | Why it exists |
|---|---|---|
| 1. the section is there | Open the session detail → "Results (0)" is collapsed, expand it → "No results logged yet." | The section shows for an ONGOING session whose sport has a record schema, collapsed by default. |
| 2. Update opens the dialog | Click Update → "Update results" dialog with one empty placeholder row and Save disabled; at 900 and 600 px high the dialog sits between the session detail's title bar and its comment composer (bounding boxes); at 320px neither the dialog nor its body scrolls sideways | The always-present placeholder, the nothing-to-save state, the smaller dialog that leaves the session title and composer in view, and the phone fit (jsdom has no layout). |
| 3. red borders and Save refusal | Pick a winner, type a score for the winner only → the loser's score gets `aria-invalid` while typing; Save shows "Select the player." and sends nothing | Validation while typing and on Save (a score on one team only, a team below the minimum players). |
| 4. save a record | Pick the loser, type their score, Save → the dialog stays open and its footer shows "Results saved" (centered, green `rgb(21, 128, 61)`), Close → "Results (1)" and a one-line record (both scores and a copy-id button, no record number, no Won / Lost label) | The change set reaches the mock server and the list shows the fresh records. |
| 5. delete | Update → the red X strikes the record through and turns into the undo → Save → "Results (0)" and the empty line | The row action slot and the delete diff. |

Second test (CLIENT-GL-39, record commands in the thread; `resultsRecords` seeds two games between Jordan Lee and Priya Shah, both JOINED; the clipboard permission is granted):

| Step | What it does | Why it exists |
|---|---|---|
| 1. hints | `:` lists the three command templates, `:a` only `:add`, plain text none | The hint list follows the first word and only shows for a command candidate. |
| 1b. keyboard and bold | `:` → Down focuses the first hint, Down the second, Up, Up back to the box; Tab from the box → the three hints, then Send; `:add ` → only `:add` is bold (part 4) | The hints are keyboard stops before Send in the tab order, and the typed part of a template is bold. |
| 2. invalid command | `:add @Nobody 21 vs 15` (a name typed, not picked) → one caller-only line "Your update is invalid. Follow the hint, [...] is optional.", the text stays in the box, nothing is posted | A refused command keeps its text and posts no comment; a player is a picked chip (CLIENT-GL-50), a typed name is not one. |
| 3. valid `:add` | Type `:add @Jord` + Enter (picks the chip), `21 vs 15 @Priy` + Enter, Enter → two chips, the box clears, "Results (3)", no comment with that text | The same change set as the dialog reaches the mock server; a command is never a comment. |
| 4. copy id, `:del` | The row menu's Copy result id item puts the real record id on the clipboard (digits), `:del <id>` → "Results (2)" | The id the button gives is the one `:del` takes. |
| 5. notices reset | `:del 99999` → the same generic line; close the modal, open it again → no notice | The caller-only line lives only while the modal is open. |

The "my results" switch, the `Results (mine/all)` title and the whole-row highlight of an edited result have no e2e step (every seeded game has both players, and the highlight is a class); Vitest covers them.

### `e2e/flows/session-thread-tags.spec.ts` (CLIENT-GL-50, 2 `test()`s: 6 steps and 5 steps)

The chip composer of the session thread. `resultsOngoing` (first test) and `resultsRecords` (second) make the Pickleball fixture "Sunday pickup run" ONGOING with Jordan Lee (the caller) and Priya Shah JOINED; the mock `GET /sessions/{id}/thread-people` follows SESSION-GL-64's name rule over the participants. Caret and Backspace over a chip can only be proven in a browser, so they live here and not in Vitest. The clipboard permission is granted.

| Step | What it does | Why it exists |
|---|---|---|
| 1. the list | `@shah` lists "Priya Shah" (a later word), `@iya` lists nobody (the middle of a word) | The picker follows the app name rule (word-start, accent-insensitive). |
| 2. pick | `hi @pri` → wait for the list → Enter → one chip "Mention: Priya Shah", the box reads `hi @Priya Shah` | A pick is a chip that shows the name only. |
| 2b. copy | Ctrl+A, Ctrl+C in the box → the clipboard holds `hi @Priya Shah` | Copying a chip gives the plain `@Full Name`, never the id. |
| 3. Backspace | Backspace removes the blank, the next one removes the whole chip | A chip goes whole. |
| 4. post | Tag again, type, Enter → the thread shows the chip and `hi @Priya Shah see you at 7`, no `](` anywhere; double-click the chip and copy → no id on the clipboard | The stored `@[Name](id)` is drawn as a chip; the id is never on screen or in a copy. |
| 5. reply | Reply → `thanks @jor` → no list (the caller is never offered themselves), `thanks @pri` → Priya Shah listed → Enter, Enter → the reply shows the chip (2 chips in the thread) | The reply box is a chip composer with the same list, a reply row draws its tags, and nobody tags themselves in a normal comment. |

Second test (a pasted record command; `resultsRecords` seeds two games):

| Step | What it does | Why it exists |
|---|---|---|
| 1. paste | Paste `:add @Jordan Lee 21 vs 15 @Priya Shah ` (a `paste` event with text/plain) → "Jordan Lee" is a chip, the last `@Priya Shah` keeps no trailing blank and the "Players" list is open for it | A pasted command resolves its names to chips; the last `@` word is left to the picker. |
| 2. send | Enter picks Priya, Enter sends → "Results (3)", no comment | A command built from chips logs a game. |
| 2b. you | `:add @` → the first row of the "Players" list reads "Jordan Lee (you)"; Esc and clear | The caller is marked and first in the record-command player list (part 3). |
| 3. unknown name | Paste `:add @Nobody 21 vs 15 @Priya Shah 3 ` → Enter → the one generic line "Your update is invalid. Follow the hint, [...] is optional." (no "(2)" yet) | A name nobody has stays plain text and the command is refused, with one generic message. |
| 4. count | Enter again → the same line with "(2)", again → "(3)", still one line | A streak of refusals shows as one line with a count (part 3). |

### `e2e/flows/post-pictures.spec.ts` (CLIENT-MEDIA-4, 2 `test()`s: 3 steps, then 1)

Pictures on a post, on Home Feed. The mock media handlers (`upload-url`, the PUT, `confirm`) and the mock `POST /api/posts` (which answers `media[]` for the `mediaIds` it received, a data-URI picture each) stand in for the server (MEDIA-1, B13). The files are a real 1 x 1 PNG, so the browser decodes and resizes them.

| Step | What it does | Why it exists |
|---|---|---|
| 1. picked | The sport chip has loaded; two files are set on the Photo input → two slots, both `done`; the two `upload-url` requests carry `POST_PUBLIC` | Each picture uploads on its own as soon as it is picked, and a post with a sport uploads public pictures. |
| 2. order and send | "Move picture 2 earlier" → Post → the `POST /api/posts` body has two different `mediaIds`; the strip is empty afterwards | The composer sends the ids (never URLs) and clears itself. |
| 3. card | The new post's article lists "2 pictures"; "Open picture 1 of 2" opens a dialog titled "1/2"; Next shows "2/2"; the Left arrow key goes back to "1/2" | The card draws the post's pictures and the viewer steps through them. |
| Solo. no sport | The sport chip is cleared, one file is picked → the `upload-url` request carries `POST_PRIVATE` | A post with no sport uploads private pictures. |
| Solo. picture only | With that one picture ready and no text typed, Post is enabled; the `POST /api/posts` body has `content: ''` and one `mediaId` | A picture is enough for a post. |

### `e2e/flows/pwa-install.spec.ts` (CLIENT-PWA-1, 1 `test()`: 4 steps)

The top bar's install button. Playwright's Chromium never gets the browser's install offer on the dev server (the service worker is registered in the production build only), so the test fires a synthetic `beforeinstallprompt` event, as Chromium does on an installable site. The service worker and the offline page are not in this suite: they are checked by hand on the production build (ticket doc).

| Step | What it does | Why it exists |
|---|---|---|
| 1. nothing offered | Signed in on Home: the bell shows, no "Install the app" button | The button is hidden while the browser offers nothing (Safari, Firefox, an installed app). |
| 2. offered | A synthetic `beforeinstallprompt` is fired: the button shows, its right edge left of the bell, on the same row | The button appears next to the bell. |
| 3. click | One click: the event's `prompt()` ran once and the button is gone | It opens the browser's install dialog once; an offer is used once. |
| 4. installed | `appinstalled` fires: still no button | An installed app never shows it. |

### `e2e/flows/account-push-notifications.spec.ts` (CLIENT-PWA-2, 6 `test()`s)

Web push from Account Settings and what a tapped push opens. The e2e run registers no service worker (the dev server never does), so a helper adds a fake registration, push manager and `Notification` to the page before it loads (`addInitScript`); the mock handlers (`e2e/mocks/handlers/notifications.ts`) mirror NTF-10's three endpoints (a `blocked` host answers 400 `PUSH_ENDPOINT_NOT_ALLOWED`). What these cannot show is a real push reaching the real worker (see the ticket's summary: a production-build check through the DevTools protocol) or a real tap.

| Test | What it does | Why it exists |
|---|---|---|
| no worker | Account Settings on the plain dev build has no Notifications switch | The section is hidden where push cannot work (dev, e2e, old browsers). |
| on and off | The switch on sends `PUT /notifications/push-subscriptions` with the endpoint, the two keys and `locale: 'en'`, and reads on; off sends `DELETE ...?endpoint=` and reads off | The switch registers and removes this device. |
| refused | An endpoint on a `blocked` host: the switch stays off and the alert reads the app's own copy for `PUSH_ENDPOINT_NOT_ALLOWED` | A server refusal is shown by code, never as server text. |
| new window | Home opened on `/?pushOpen=...` (what the worker opens when no window exists) shows the session dialog and the URL is clean again | A tap with the app closed opens the target. |
| open window | A `push-open` message from the (fake) worker opens the session dialog | A tap with the app open opens the target in place. |
| sign-out | After switching on, "Log out" first sends the `DELETE` for this device, then reaches the sign-in page | The next person on a shared device is not registered. |

### `e2e/flows/post-tags.spec.ts` (CLIENT-GL-50 parts 2, 3 and 5, CLIENT-UI-2, CLIENT-UI-3, 6 `test()`s: 4 steps, 3 steps, 1, 3, 2 and 3 steps)

Tagging in normal posts. The first test runs on Home Feed (a user post: the fixture friend Priya Shah is the only friend), the second on `/groups` in "Weekend Tennis Ladder" (a group post: the mock `GET /groups/{id}/members/search` follows B23 over the group's members, Sam Ito and Alex Chen besides the caller). Real caret and line-break behaviour is only provable in a browser, so it is proven here.

| Step | What it does | Why it exists |
|---|---|---|
| Home 1. list and Enter | `derby with @shah` → "Priya Shah" listed → Enter picks (one chip, no line break) → type `#derby`, Enter, `Court 3 at 7pm` → the box reads the two lines and no post exists yet | The post box offers friends; Enter picks while the list is open and adds a line otherwise; the caret lands after the break (a browser puts it before a trailing break otherwise). |
| Home 2. Post | The Post button sends → the first article has the text, the chip, a clickable `#derby`, no `@[` markup, and `#derby\nCourt 3 at 7pm` as its text; the box is empty | The stored markup is drawn as a chip, the hashtag still works, line breaks show (`pre-line`). |
| Home 3. comment | View comments → `see you @pri` → list → Enter picks → Enter sends → the dialog shows two chips (post and comment) | A comment under a user post tags the same friends. |
| Home 4. reply and Esc | Reply → `@shah` → list → Esc closes the list and keeps the dialog → space, `@pri` → list again | Esc leaves the dialog alone while a list is open, and the next `@` searches again. |
| Group 1. members only | `@ito` lists "Sam Ito"; `@priya` (a friend, not a member) lists nobody; `bring @alex` → Alex Chen → Enter → chip | A group post tags the group's members, not the caller's friends. |
| Group 2. post | The Post button sends → the group feed's first article shows the Alex Chen chip, no `@[` | The tag is drawn in a group post (the mock now keeps the `sportId` the page tags the post with, so it stays under its pill). |
| Group 3. comment | View comments → `@sam` → Sam Ito listed → Enter, Enter → the chip shows in the dialog | A comment under a group post tags the members too. |
| Caret (own test) | `a long line of words before the tag @shah` → the list is far from the left edge of the box and inside the box's own height | The `@` list opens at the caret, not under the box (part 3). |
| Draft 1. open a post | A half-written post in the box, View comments → no "Leave without posting?", the comment box has the caret (part 5, own test) | Opening a post moves `/` to `/posts/:id` on the same page; the draft is not lost, so nothing is asked. |
| Draft 2. Keep editing | Type a comment, Esc → "Leave without posting?" → Keep editing → the comment box has the caret and its text | The question is about the unsent comment; staying returns to it. |
| Draft 3. Leave | Esc, Leave → the post closes, nothing more is asked, the half-written post is still in the box | Leaving the modal keeps the page's own draft. |
| Links 1. post (CLIENT-UI-2, own test) | A post `read www.example.com/guide, then https://example.com/aaaa…` (80 characters) → the first article has a link "www.example.com/guide" with `href` `https://www.example.com/guide`, `target=_blank` and `rel=noopener noreferrer nofollow ugc`, and a second link cut after 50 characters with `…` whose `href` and `title` are the full address | A web address in a post is a link that opens in a new tab; a long one is cut and keeps its full address. |
| Links 2. comment | View comments → a comment `docs: https://example.org/help.` → Post comment → the dialog has a link "https://example.org/help" (the final `.` is outside it) | A comment links an address too, and trailing punctuation stays outside. |
| Video 1. post (CLIENT-UI-3, own test) | The YouTube player host is stubbed. A post `watch https://youtu.be/dQw4w9WgXcQ then play` → the first article has the link, and an iframe titled "YouTube video" whose `src` starts with `https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?` |
| Video 2. hide and show | "Hide video" removes the iframe; "Show video" brings it back |
| Video 3. comment | View comments → a comment `also https://youtu.be/aqz-KE-bpKQ` → Post comment → the dialog has an iframe for that video |

### `e2e/flows/user-info-card.spec.ts` (FRIEND-4, 2 `test()`s: 5 steps and 1 flow)

The user info card a user's name opens. The relationship comes from `GET /users/{id}/relationship` (U36) and the buttons are the real friend hooks over the stateful friends mock, so the card turns into the next state by itself. The mock directory (`KNOWN_USERS` in `handlers/friends.ts`) gained the group's other members, Sam Ito and Alex Chen, as strangers.

| Step | What it does | Why it exists |
|---|---|---|
| Group 1. click | `/groups`, "Weekend Tennis Ladder", Members tab: click "Sam Ito" → the card shows `@samito`, the bio and "Add friend", no "Chat" | A click opens the card with the profile and the stranger's action. |
| Group 2. Add friend | "Add friend" → the card shows "Cancel request" and no "Add friend" | Sending refetches the relationship; the button turns by itself. |
| Group 3. Cancel | "Cancel request" → "Add friend" again | Withdrawing a sent request returns to the first state. |
| Group 4. hover, one card | Hover "Alex Chen" for a second → one card, the `@alexchen` one; the Sam Ito card is gone | The hover opens the card (1 second) and at most one card is open. |
| Group 5. scroll | The mouse wheel scrolls the page → no card | Scrolling closes the card. |
| Feed (own test) | Home Feed, View comments, click "Priya Shah" (the fixture friend) → the card has "Chat" and no "Add friend"; Chat → `/friends` | A friend's card offers Chat, which hands the person to the Friends page. |

Also changed by FRIEND-4: a rendered @mention chip (in a post, a comment or the session thread) is a `button` named "Mention: <name>" for a signed-in user, so `post-tags.spec.ts` (steps Home 2, Home 3, Group 2, Group 3) and `session-thread-tags.spec.ts` (the chip in the thread, the copy step, the reply step) look it up by that role; the copy step selects the chip's text (`selectText`) instead of double-clicking it, which would open its card. The composer's own chips stay images.

### `e2e/flows/session-share.spec.ts` (CLIENT-SESSION-49, CLIENT-GROUP-SESSION-3, 6 `test()`s)

Sharing a standalone session with friends from the Players section header (SESSION-66's `POST /api/sessions/{id}/shares`). The default mock has one friend, so each test routes its own friend list on top of MSW with `page.route` (the first also routes the participants, so one friend is JOINED); the share endpoint is the MSW handler in `e2e/mocks/handlers/sessions.ts` (404 unknown session, 403 group session, 400 empty or over 50, friends already in the session skipped and counted). The session opened is the Discover fixture "Weekend 5-a-side", which the fixture user has **not** joined: any viewer of a standalone session may share it. Related docs: `client/docs/MVP/CLIENT-SESSION-49_SHARE_DIALOG_IN_THE_PLAYERS_SECTION.md`.

| Test | What it checks |
|---|---|
| share with two friends | The Share button is in the Players section; the dialog lists the JOINED friend with "Joined" and no checkbox, the other two with checkboxes; "Share (0)" is disabled; ticking two makes it "Share (2)"; the request body is exactly `{ userIds: [the two ticked] }`; "Session shared." shows, the dialog **stays open**, the two stay ticked but disabled and the button is "Share (0)" again; Close closes only the dialog |
| session no longer exists | Forced 404 `SESSION_NOT_FOUND` on the share: the app-wide error dialog reads "This session no longer exists.", no toast; "Got it" closes it **and** the Share dialog, the session modal stays |
| the limit of one turn | 52 friends, 50 ticked: the footer reads "You reached the limit of one sharing turn.", "Share (50)" is enabled, the unticked boxes are disabled; un-ticking one lifts the warning and re-enables them |
| private standalone session | A private session (forced detail response with `isPublic: false`) has no Share button |
| group session: the list, the filter, the request (CLIENT-GROUP-SESSION-3) | "Ladder night" of "Weekend Tennis Ladder" opened from the Posts shortcut: the Share button opens "Share with group members"; it lists Sam Ito and Alex Chen, never the caller, with no Load more; the filter finds "sam" and shows "No members found." for "zzz"; ticking Sam Ito and "Share (1)" POSTs `{ userIds: [Sam's id] }`, shows "Session shared." and leaves Sam ticked but disabled |
| group Share dialog: 100 first, then Load more (CLIENT-GROUP-SESSION-3) | With the `groupMembersVolume` override (130 synthetic members, `seedGroupMembersVolumeOnNextLoad`) the first page of 100 gives 99 rows (the caller among them is hidden) and "Load more members"; after it 132 rows, "Member 130" present and the button gone; the filter then finds "member 130" |

### `e2e/flows/session-visibility.spec.ts` (CLIENT-SESSION-52, 3 `test()`s)

The public / private switch of a standalone session (SESSION-69). The MSW session handlers keep `isPublic` on create and on `PUT` (and Discover omits a private session), so the requests are what is asserted; who can see a private session is the server's rule, covered by its integration tests and not enforced by the mock. Related docs: `client/docs/MVP/CLIENT-SESSION-52_PUBLIC_PRIVATE_SWITCH_IN_THE_SESSION_FORMS.md`.

| Test | What it checks |
|---|---|
| a new session is public | The create form's footer has the "Public session" switch, **on**, with the public hint, no warning, and it sits left of "Create session" (its box starts left of the button's); a session created without touching it sends `isPublic: true` |
| switching it off | The switch turns off, the hint changes to "Except for your invitee, ...", the amber warning "Only you and invited friends can see this session; ..." shows and the public hint is gone; the create request carries `isPublic: false` and the title |
| the host switches a PREPARING session | On "Court booking pending" the Share button is there; in the Who section's editor the switch is on, switching it off shows the warning; Save sends `isPublic: false` (PUT), the summary reads "Private", the switch is gone and the **Share button is gone** (a private session cannot be shared) |

### `e2e/flows/session-errors.spec.ts` (CLIENT-ERR-7, 5 `test()`s)

The session module's coded errors (SESSION-45) localized from the error code. Each server error is forced with `page.route` on top of the MSW session handlers. "Dialog" is the app-wide session error dialog (`PostActionErrorDialog` fed by `sessionErrorDialogStore`, "Session unavailable", one message and "Got it"). Behavior table: `client/docs/MVP/CLIENT-ERR-7_SESSION_ERROR_ADAPTATION.md`.

| Test | What it checks |
|---|---|
| join, session cancelled | Forced 409 `SESSION_CANCELLED` on join from the detail modal: the dialog reads "This session has been cancelled.", no toast, no inline "Couldn't complete that action" line behind it; "Got it" closes the dialog and the **modal stays open**. |
| join, 403 | Forced 403 `SESSION_GROUP_MEMBER_REQUIRED`: the dialog reads the group-member copy; "Got it" closes the dialog **and the session modal**. |
| same dialog in Vietnamese | Locale stored as `vi`, forced 404 `SESSION_NOT_FOUND` on join: the dialog reads "Buổi chơi này không còn tồn tại.", "Đã hiểu" closes it. |
| open a session that no longer exists | Forced 404 `SESSION_NOT_FOUND` on the detail load: the modal body shows the "No longer available" state (not "Couldn't load this session."), no toast; Close closes the modal. |
| leave from a card, not a participant | Forced 409 `SESSION_NOT_PARTICIPANT` on a card's Leave (no modal open): the dialog reads "You're no longer part of this session.", no toast. |

### `e2e/flows/chat-errors.spec.ts` (CLIENT-ERR-9, 3 `test()`s)

Chat's failure states. The chat service answers with a status only (no error code), so each case is told apart by status. The server errors are forced with `page.route` (the MSW chat handlers only fail on a missing conversation). Related docs: `client/docs/MVP/CLIENT-ERR-9_CHAT_ERROR_ADAPTATION.md`.

| Test | What it checks |
|---|---|
| forbidden direct chat | Forced 403 on `open/direct`: the panel reads "You can't chat with this person right now.", no Retry button, the composer is disabled, and the friends list stays visible. |
| forbidden group chat | Forced 403 on `open/group`: the Chat tab reads "You're no longer part of this group's chat.", the composer is disabled, and the tabs stay usable. |
| failed send | Forced 503 on the first message POST: "Couldn't send. Your message is still in the box." shows, the composer keeps the text, and Retry sends it (the message appears, the composer empties, the notice goes away). |

### `e2e/visual/app-home-feed.spec.ts` (HF-10b, `visual-regression` project)

Parameterized: 3 breakpoints × 3 states = **9 test instances**, `home feed — ${state.name} @ ${width}px`.

| State | Setup | Expects |
|---|---|---|
| `default` | `seedAuthenticatedSession(page, '/')` | First article visible |
| `pickleball` | same + click Pickleball pill | Exactly 1 article. SPORT-3: renamed from `basketball` (baseline regenerated, not just relabeled — filename changed too) |
| `empty` | `seedEmptyFeedOnNextLoad(mockSessionId)` before seeding auth | "No posts yet for this sport." |

Every instance: freezes the clock (`page.clock.setFixedTime`, **before** any navigation, so relative
timestamps render deterministically) → waits for `document.fonts.ready` → full-page screenshot compared
against `e2e/visual/__screenshots__/home-feed-{state}-{width}.png`.

**Known, expected local noise:** baselines are **Linux-rendered** (via the `client-visual` workflow's
`update-baselines` dispatch). Running `pnpm test:visual` **locally on Windows will always show diffs**
(sub-pixel font-rendering/anti-aliasing, typically 0.01–0.04 pixel ratio) — this is not a regression,
it's been the documented behavior since HF-12. CI is the authoritative visual environment. Confirm a
real regression by inspecting the diff image directly (structural content/layout shift, not a uniform
text-shift pattern) before assuming something broke.

### `e2e/visual/app-groups.spec.ts` (GRP-10, `visual-regression` project)

Parameterized: 3 breakpoints × 6 states = **18 test instances**, `groups — ${state} @ ${width}px`.

| State | Setup | Expects |
|---|---|---|
| `discovery` | `seedAuthenticatedSession(page, '/groups')`, no group selected (default landing) | "Group name or invite code" input visible |
| `owner-posts` | Select `mockOwnedGroup` ("Weekend Tennis Ladder", sportId 3/Pickleball — the display name is an unrelated legacy string, see `fixtures.ts`), Posts tab, click the Broadcast toggle on | Posts tab selected, Broadcast toggle `aria-pressed="true"`. No fixture ties a post to this group, so the feed area legitimately shows its empty state |
| `member-posts` | Select `mockGroup` ("Friday Night Football", sportId 1/Badminton), Posts tab | Posts tab selected, no Broadcast toggle (plain member), first article visible (`mockGroupPost`) |
| `members-tab` | `mockOwnedGroup`, Members tab | "Group administrator" and "Waiting for group approve" regions visible |
| `settings-tab` | `mockOwnedGroup`, Settings tab | "Privacy" row visible |
| `chat-tab` | `mockGroup`, Chat tab, one message sent live through the real composer (MSW-persisted — `GroupChatTab` is wired to the real chat service, CHAT-8, not a local-state mock as GRP-1 originally shipped it) | Sent message text visible |

Every instance: freezes the clock (same instant as `app-home-feed.spec.ts`, for consistency — this
page renders no clock-sensitive content in any of these 6 states) → waits out every `Skeleton`
(`.animate-pulse`) and "Loading…" placeholder still on screen (`waitForContentSettled` — several of
this page's independent queries settle at different times, and screenshotting before all of them
resolve caused real `toHaveScreenshot` stability-check flakiness during development, not just local
Windows noise) → waits for `document.fonts.ready` → full-page screenshot compared against
`e2e/visual/__screenshots__/groups-{state}-{width}.png`. Same known-Windows-noise caveat as
`app-home-feed.spec.ts` above.

### `e2e/flows/session-ranked-games.spec.ts` (CLIENT-SESSION-54, 1 `test()`: 5 steps)

`overrides.resultsRanked` (seed `seedResultsRankedOnNextLoad`, on top of the results seed) turns the sports' statistics on (`GET /api/sports`) and adds a PREPARED ranked game the fixture friend prepared with the caller in it, next to the two normal games. The mock server answers `GET .../records/ranked` and `/records/normal`, `POST .../ranking-request` and `POST .../verify` like SESSION-88.

| Step | What it does | Why it exists |
|---|---|---|
| 1. groups | "Results (3)", "Ranked games (1)" above "Normal games (2)"; the Confirm item is in the ranked row's three-dot menu (CLIENT-SESSION-79) | Two groups, ranked first, counted in the heading. |
| 2. folding | Expand the section: each group has a Collapse header; fold and unfold the ranked one | Foldable groups, open by default. |
| 3. confirm | Row menu → Confirm this ranked game → the centred dialog ("Priya Shah proposes a ranked game", Wait, Let's go) → Let's go → the menu no longer has Confirm; its Game details item opens the popover with both conditions green and no warning | The confirmation dialog, the verify call and the conditions list. |
| 4. propose | Row menu → Propose as a ranked game on a normal game → the dialog (players read-only) → Propose → "Ranked games (2)", "Normal games (1)" | The propose call and the move between groups. |
| 5. record dialog | Update → the same two group headers and an unticked Ranked game checkbox | The dialog's groups and the new-row checkbox. |

### `e2e/flows/profile-statistics.spec.ts` (CLIENT-SESSION-41, 1 `test()`: 5 steps)

The Profile page's **Statistics** tab. `mockUser` holds a Badminton profile (sportId 1, the default pill) and a Pickleball one (3); `e2e/mocks/handlers/stats.ts` answers `GET /api/stats/me` and `/me/games` like SESSION-73: Badminton has statistics on (25 partners, two places, 45 counted games), every other sport has them off (no columns).

| Step | What it does | Why it exists |
|---|---|---|
| 1. totals | Statistics tab → the Totals table has All, Ranking and Normal; Won 27, Win rate "60%" (a ratio shown as a percentage), Pts +/- "+51" (signed); an "Updated …" time and the 24-hour note | The totals, the number formats and the lag note. |
| 2. places | "Vietnam, Hanoi" and "Vietnam" (names from the reference data); two View board links, both disabled | The place names and the disabled board links (CLIENT-SESSION-42 enables them). |
| 3. partners | "20 of 25", 40 name nodes (table and cards both list each row), Load more → "25 of 25", the button is gone | Page-number paging to the total. |
| 4. games | 20 games; the outcome words (Won, Draw), the Ranking badge, "Untitled session"; Load more twice by cursor → 45, the button is gone | Cursor paging, the outcome and ranking marks, the title fallback. |
| 5. statistics off | Pickleball pill → "Statistics are not shown for this sport.", no Totals table, "No game yet."; Badminton again → the numbers return | The off state follows the Profile sport pill. |

### `e2e/flows/group-statistics.spec.ts` (CLIENT-SESSION-65, 56, 3 `test()`s)

The group's **Statistics** tab. `mockGroup` ("Friday Night Football", member only, Badminton) has statistics on and 24 members (2 pages: 20 + 4); `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it) has them off. Handlers in `e2e/mocks/handlers/stats.ts` (`/api/sessions/group/:groupId/stats` and `.../stats/members/:userId`).

| Test / step | What it does | Why it exists |
|---|---|---|
| members list: 1. tabs and list | the tab order Posts, Sessions, Statistics, Chat, Members, Settings; "20 of 24", the 24-hour note, no segment control | The tab, paging header, hidden segment control. |
| 2. columns and Load more | the first card carries the group's five columns in order (no points difference); Load more → "24 of 24", the button is gone | The group's own columns, page paging. |
| 3. member detail | a card opens Member 3: name, totals in the member's own card in one line (games 24, win rate 63%, the stats on one row), no Totals card and no Partners list | The tappable card (the bug this flow found), the detail and the folded totals (CLIENT-SESSION-56). |
| 3b. head-to-head (CLIENT-SESSION-56) | in the detail: the "All time" chip; one card, "Most won against" Linh Tran (7 W) and "Most lost to" Tuan Do (5 L); two pills; 10 of 12 opponents, Show all → 12; the "With a partner" pill replaces the opponents list, loads all 22 partners into the select, first partner "Against all pairs 36 games", 10 pairs each with two names, Load more → 12, no cap note; the second partner → 3 pairs and "Older games may not be listed" | The section inside the member detail, its paging and the cap note, from `e2e/mocks/handlers/headToHead.ts`. |
| 4. back | Back to the members' statistics → "24 of 24" | The list survives the detail. |
| owner, statistics off | "Statistics are off for this group", the turn-on hint, no list, "Go to group settings" opens the Settings tab | The off state and the link to Settings. |

### `e2e/flows/leaderboard.spec.ts` (CLIENT-SESSION-42, 4 `test()`s)

The leaderboards. `mockGroup` ("Friday Night Football", member) has a board of 24 players (ranks 1, 1, 3 …, the test user at 22 so on page 2) and 4 pairs; `mockOwnedGroup` (owner, the group switch off) keeps its last board; the Profile place rows open region 101 and country 1. Handlers: `e2e/mocks/handlers/leaderboard.ts`. Because Home Feed and Groups have no "All" pill, a Pickleball group is reached with `pickSportPill(page, 'Pickleball')` (`mocks/fixtures.ts`).

| Test / step | What it does | Why it exists |
|---|---|---|
| group board: 1. pills | Members and Leaderboard pills, centred in the card (their centre within 4px of the card's) | The control the owner saw left-aligned. |
| 2. entries | ranked line, 21 cards (20 + my pinned), ranks 1, 1, 3, 4, rank changes, 3 medals, the rank numbers one column, the medal, the first avatar of an entry without a medal and both stat lines on one x, no Build now for a member | Ties, medals and the alignment the owner asked for. |
| 3. pinned | one divider "Your place", my row marked (You) at 22 | My place off the loaded page. |
| 4. Load more | 24 cards, no pinned copy, no button | Cursor paging. |
| 5. Pairs | 4 cards, two names on the rank's line | The pair format. |
| 6. Wider boards | this profile has no country: the modal asks for one | The no-country path. |
| statistics off | the last board, a note, no Build now | A switched-off group. |
| owner builds | turn statistics on, Build now, "Available again in 60 min", survives a pill switch | The cooldown. |
| place board | Profile place row opens the region board in a modal; Pairs; the country row | The modal. |

`e2e/flows/group-statistics.spec.ts` also covers the members list (me first with (You), the "Member name" search finding a page-2 member, accents and no-match) and, in a third `test()`, the tab rail narrowing between 768 and 1280px.

### `e2e/flows/group-stats-config.spec.ts` (CLIENT-SESSION-62, 2 `test()`s, 10 steps in the first)

The group's stats list and ranking rules in the Settings tab's "Statistics and leaderboard" section, and the Leaderboard's "Ranking rule" popup. `mockOwnedGroup` ("Weekend Tennis Ladder", Pickleball: a Single board only; the test user owns it, switch off at first) is the owner's group; `mockGroup` ("Friday Night Football", Badminton: groups by PARTNER, so a Pair part; member) the reader's. The mock sport lists games, wins, losses, win rate, points for and sessions, turns Points against off (so Pts +/- is off by its operand) and does not list Wins +/-. Handlers: `e2e/mocks/handlers/groups.ts` (`statsConfig`, `effectiveStatsConfig`, `/leaderboard/rules`); the PARTNER `groupBy` is in `mocks/fixtures.ts`.

| Test / step | What it does | Why it exists |
|---|---|---|
| owner: 1. switches | the Permission "Allow member posts" and General "Private group" are `role=switch`, the old "Label: On" button names are gone | Every Settings toggle is a switch. |
| 2. parts | turn statistics on: Statistics and Ranking · Player, both collapsed, no Pair part for Pickleball | The part list follows the sport's groupBy. |
| 3. statistics | nine switches; Pts against and Pts +/- disabled with their reasons; Win +/- can be added; Save disabled | Stat reasons. |
| 4. save | turn Win +/- on, the blue Save asks first (the group is told), saved, Save disabled again, Reset to default enabled | One Save with a confirmation. |
| 5. ranking | four slots, Won then Games (Low first), a chosen slot has a red cross that clears it (no None option), 0 games is refused ("above 0"), listed from 5 games, a stat is taken by one slot only, Save; source becomes the group's own | The four-slot editor. |
| 6. in use | turn Won off while the rule names it: 409 in plain words; Undo (asked first) rolls the change back | `SESSION_GROUP_STAT_IN_USE`, Undo. |
| 7. reset the rule | Reset to default after a confirmation fills the slots and the minimum with the sport's rule (the page serves `GET /api/sessions/ranking/rules/3`: wins, win rate, listed from 3 games), nothing saved; the minimum changed to 4 and Save makes it the group's own rule; Reset again and Save removes the group's own rule (source is the sport's), Reset disabled (CLIENT-SESSION-73) | Reset is a draft change; an unchanged sport rule saves as no rule of its own. |
| 8. popup | Leaderboard, Ranking rule shows the order; Change opens the Settings tab with Ranking · Player open | The popup and its navigation. |
| 9. reset the list | Reset to default (the page serves the sport's own list through `page.route`) fills the form, Save clears the group's own list, Reset disabled | Reset to default = the sport's stats and config. |
| 10. leave guard | switch a stat, fold the part, click another group tab: the dialog says "Discard them, or save before leaving?"; Check unsaved changes stays, opens the part again and blinks exactly the changed row; Undo, then leaving is free | One leave guard for all the Save buttons, blinking the changed content. |
| member | Statistics, Ranking · Player and Ranking · Pair (Badminton) are read-only: no switches, no Save, disabled slots, no Sessions in the Pair slot; the popup has no Change | The reader's view and the Pair part. |

`group-settings` step 5 now ends the Permission edit with Check unsaved changes (the changed toggle blinks), Undo (asked first) and the blue Save, then leaves without a prompt. `group-settings`, `group-statistics-setting` and `leaderboard` now find the toggles by `role=switch` (their old locators named the pill buttons "Label: On / Off").

### `e2e/flows/group-seasons.spec.ts` (CLIENT-SESSION-43, 2 `test()`s)

The Seasons segment of the group's Statistics tab (`design-reference-season.html`). `mockOwnedGroup` ("Weekend Tennis Ladder", Pickleball, the test user owns it, the group's statistics switch off) has one open season (Autumn ladder, ongoing, from the group's ranks) and three finished (Winter league, completed, CLIENT-SESSION-67; Summer cup, finalised; Spring test, cancelled); `mockGroup` ("Friday Night Football", a member) has one ongoing season (Friday ladder). Dates are relative to today. The mock enforces the server's rules (name, not in the past, end not before start, 31 days, at most 2 open seasons, no overlap with a season that is not cancelled, edit only before the start, cancel from scheduled or ongoing).

| Test / step | What it does | Why it exists |
|---|---|---|
| owner: 1. list | the list is newest start first (Autumn ladder, Winter league, Summer cup, Spring test) with each status chip, Winter league completed; Create season is enabled | The list and one open place used. |
| owner: 2. filters | Open shows only Autumn ladder, Finished the other two, All again | The status filter reaches the server. |
| owner: 3. ongoing detail | opens in place with Cancel season and no Edit; Back returns | Actions follow the status. |
| owner: 4. finalised detail | the frozen note and no action | Final seasons are read-only. |
| owner: 5. create form | the stat list and rule are read-only with the tip; with a name entered, Back asks "Leave without saving?" (Keep editing keeps the draft), another segment pill asks too, another group tab goes through the page's unsaved-changes dialog worded for the season and Check unsaved changes stays and blinks the form, Discard then Leave returns to the list; a start in the past shows its line and disables Create; a last day beyond 31 days is cut to the limit; the no-overlap hint is shown; valid dates and Manual are accepted | The form rules, the 31-day limit, the read-only decision and the leave guard. |
| owner: 6. created | the new season opens scheduled and manual with Edit and Cancel season; the group now has 2 open seasons: Create is disabled with the hint | The limit. |
| owner: 7. overlap | editing into the ongoing season refuses with `These dates overlap with season "Autumn ladder"` and keeps the draft | The coded overlap line naming the season. |
| owner: 8. edit | a change that does not overlap is saved and the season shows again | The edit path. |
| owner: 9. cancel | Cancel season asks first (Keep the season changes nothing), confirming cancels it, and Create is enabled again | Cancel and the freed place. |
| member | the list is readable, there is no Create season, and the detail has no action | The reader's view. |

`group-statistics` (step 1) and `leaderboard` (step 1) now expect the third pill, Seasons.

### `e2e/flows/group-season-sessions.spec.ts` (CLIENT-SESSION-67, 3 `test()`s)

A season's detail: the **Sessions** section and Finalise now (`design-reference-season.html`). `mockOwnedGroup` has "Autumn ladder" (ongoing, AUTO, four sessions in it and one outside), "Winter league" (completed, MANUAL, with "Late rally" still ongoing) and the finalised "Summer cup"; `mockGroup` (a member) has "Friday ladder". The mock handlers are `e2e/mocks/handlers/groups.ts`: the season's sessions list, the link call, finalise.

| Test / step | What it does | Why it exists |
|---|---|---|
| owner, ongoing season: 1. the list | four sessions, newest first ("Ladder night" scheduled on top), the AUTO hint, Remove on each, the cancelled session not listed | The sessions in an AUTO season. |
| owner, ongoing season: 2. Remove | asks first and says the games come out of the numbers at once; confirming takes the session out of the list | The unlink flow. |
| owner, ongoing season: 3. no finalise | an ongoing season has no Finalise now | Finalise is for a completed season. |
| owner, completed season: 1. the warning | names the unfinished session ("Late rally"), says finalising now leaves it out; Wait hides it | The early-finalise warning. |
| owner, completed season: 2. finalise | Finalise now says what it does, then the season is finalised: the note says the numbers are frozen, no Finalise now | The finalise flow. |
| owner, completed season: 3. read-only | the finalised season lists its sessions without Remove | A frozen season. |
| member | one session in the list, no Remove, no Finalise now | The reader's view. |

### `e2e/flows/group-season-statistics.spec.ts` (CLIENT-SESSION-68, 56, 2 `test()`s)

A season's **Statistics** and **Leaderboard** pills (`design-reference-season.html`). The detail opens on Statistics with the pills Statistics | Leaderboard | Sessions. `mockOwnedGroup` has "Autumn ladder" (ongoing, from the group's ranks: three members, a board with arrows, Build now), "Summer cup" (finalised from the group's ranks: the final board with Started) and "Winter league" (completed, nothing counted); `mockGroup` has "Friday ladder". Handlers: `e2e/mocks/handlers/seasonStats.ts`. The width of the page makes the board cards, so the spec reads the card's "Started: #N" and the hidden table's header by count.

| Test / step | What it does | Why it exists |
|---|---|---|
| owner: 1. Statistics | the pills, the 24-hour note and the season's members | The default pill. |
| owner: 2. a member | opens in place; its Head-to-head section names "Season: Autumn ladder", lists 4 opponents and has no partner part (CLIENT-SESSION-56); goes back | The member detail through the season's endpoint and the season's head-to-head. |
| owner: 3. Leaderboard | when it was built, the arrows since the last build, no Started column | An ongoing season's board. |
| owner: 4. Pairs | the pairs board of the season | The kind switch. |
| owner: 5. Build now | builds the season's board, then the countdown disables the button | The season's own refresh and cooldown. |
| owner: 6. Sessions | the Sessions pill still shows the sessions section | CLIENT-SESSION-67's section moved under a pill. |
| owner: 7. a finalised season | the final board: no 24-hour note, "Final board, ranked …", the Started column, "Started: #4" and "#1", none for the subject with no initial rank, no Build now | `initRank` only on a finalised season that started from the group's ranks. |
| owner: 8. nothing counted | "Nothing counted yet" and "No board yet." | The empty states, not errors. |
| member | the numbers and the board, no Build now | The reader's view. |

`group-season-sessions` (step 1 of each test) now opens the **Sessions** pill first.

### `e2e/flows/session-season-area.spec.ts` (CLIENT-SESSION-67, 2 `test()`s)

The season area of a group session's detail, the left side of the one row of buttons of its bottom bar (`design-reference-season.html`, "Session footer"). The owner of `mockOwnedGroup` opens "Ladder night" from the group's Today's session shortcut; the mock says it is in the ongoing AUTO season "Autumn ladder".

| Test / step | What it does | Why it exists |
|---|---|---|
| remove and add back: 1. in the season | Remove from season with the season name beside it, on the left, on the same line as Cancel session | The area and the one-row footer. |
| remove and add back: 2. confirm | Remove asks first and says the games come out of the numbers at once; Keep it changes nothing | The confirmation. |
| remove and add back: 3. removed | confirming turns the button into Re-add to season (an AUTO season) | The AUTO unlink. |
| remove and add back: 4. re-added | Re-add to season puts it back at once | The re-link. |
| a cancelled session | after the host cancels the session, Add to season is disabled and its tip says a cancelled session cannot be added, shown on hover | The disabled button and its tip (the no-season and draft tips are Vitest's). |

### `e2e/flows/group-geo.spec.ts` (CLIENT-GROUP-GEO-1, 3 `test()`s)

A group's country and region (B25). `mockOwnedGroup` ("Weekend Tennis Ladder", Pickleball, the test user owns it) and `mockGroup` ("Friday Night Football", Badminton, a member) are both in Vietnam, Hanoi; the reference mock has Vietnam (Hanoi, Ho Chi Minh City) and Singapore (no regions). The default test profile has no country, so the pre-fill test routes `GET /api/users/me` itself.

| Test / step | What it does | Why it exists |
|---|---|---|
| create: 1. form | the Create group form shows the active sport, the profile's country and region and the pre-fill hint; another country clears the region and Create waits for a new one | Pre-fill, both required, region follows the country. |
| create: 2. header | the new group is selected and the header shows " · Vietnam, Hanoi" | The place under the group name. |
| owner: 1-2 | the header shows the place; General has a Location part with the saved pair and Save and Undo disabled | Display and the clean state. |
| owner: 3 | Undo asks first and puts the saved region back | Undo. |
| owner: 4 | a country with no region cannot be saved (both or neither) | The pair rule. |
| owner: 5 | an unsaved location asks when leaving; Check unsaved changes stays and exactly one field (the Region) blinks | The leave guard and the blink of the changed field. |
| owner: 6 | a refused region (`REGION_UNKNOWN`) shows its coded line under the part and keeps the draft | Coded error copy. |
| owner: 7 | Save sends the pair, the header follows, the part is clean and leaving is free | The save path. |
| member | the header shows the place; General shows it as text, with no selects and no Save | The reader's view. |

`feed-groups-journey` (steps 6 and the failed create) and `group-errors` (create with a taken name) now pick a country and region through `fillCreateGroupGeo` (the default profile has none) and expect the Sport select pre-filled; `group-settings` finds the Permission Save and Undo inside the Permission footer (`permission-footer`), because the Location part has a Save of its own.

### `e2e/visual/app-leaderboard.spec.ts` (CLIENT-SESSION-42, `visual-regression` project, 6 `test()`s)

`groups — leaderboard @ <w>px` → `group-leaderboard-<w>.png` (full page) and `profile — place board modal @ <w>px` → `profile-place-board-<w>.png` (dialog-scoped), at 375, 768, 1280. New baselines, generated on Linux (BASELINE-UPDATE-1).

### CLIENT-SESSION-42: specs reworked because the "All" sport pill is gone

`feed-groups-journey`, `home-feed-journey`, `group-invitations`, `group-errors`, `group-statistics`, `group-statistics-setting`, `group-settings`, `group-recurrence-form`, `group-members`, `group-session-shortcut`, `group-sessions-tab`, `post-tags`, `session-share`, `a11y` and the visual `app-groups` / `app-sport-reactivate`: a page now opens on Badminton, so they pick the Pickleball pill first (`pickSportPill`), the counts are the Badminton view's, the create-group modal has no Sport select, and the deactivated-sport group nudge restores a saved Pickleball view instead of clicking the muted pill.

### `e2e/visual/app-group-statistics.spec.ts` (CLIENT-SESSION-65, `visual-regression` project, 3 `test()`s)

Full page: `groups — statistics tab @ <w>px` → `group-statistics-<w>.png` (375, 768, 1280). The group's Members list with 20 of 24 members; the "Updated" time is masked. New baselines, generated on Linux (BASELINE-UPDATE-1).

### `e2e/visual/app-profile-statistics.spec.ts` (CLIENT-SESSION-41, `visual-regression` project, 3 `test()`s)

Full page like `app-profile.spec.ts`: `profile — statistics @ <w>px` → `profile-statistics-<w>.png` (375, 768, 1280). Badminton's Statistics tab with every card drawn (totals, places, 20 of 25 partners, 20 of 45 games); the "Updated" time is masked (it is the browser's local time). New baselines, generated by `client-visual`.

### `e2e/visual/app-session-results.spec.ts` (CLIENT-GL-38, `visual-regression` project, 6 `test()`s)

Dialog-scoped, same shape as `app-session-detail-modal.spec.ts` below, at 375, 768 and 1280px. The fixture "Sunday pickup run" is made ONGOING by `overrides.resultsOngoing` with two logged records (`overrides.resultsRecords`, seed `seedResultsRecordsOnNextLoad`); the mock record schema is the badminton one.

| Test | Baseline | What it shows |
|---|---|---|
| `session results — section @ <w>px` | `session-results-section-<w>.png` | The session detail with the Results section expanded: two record cards, winner (first team) on the left in the success tone, loser in the warning tone, Won / Lost in words, the Point scores. |
| `session results — dialog @ <w>px` | `session-results-dialog-<w>.png` | The "Update results" dialog on the two saved records (#1, #2, each with the red X) and the empty placeholder row (#3, no action), Save disabled. |

New baselines: generated by the `client-visual` workflow, not on Windows (see `BASELINE-UPDATE-1`).

### `e2e/visual/app-session-detail-modal.spec.ts` (CLIENT-SESSION-12 / CLIENT-SESSION-17, `visual-regression` project)

Dialog-scoped (`page.getByRole('dialog')`, not full-page — same reasoning as `app-post-modal.spec.ts`,
the dimmed backdrop is already covered by Matches/Home Feed/Groups' own full-page specs).
Parameterized: 3 breakpoints × 8 states = **24 test instances**, `session detail modal — ${state} @ ${width}px`.

| State | Setup | Expects |
|---|---|---|
| `not-joined` | `mockDiscoverableSession` ("Weekend 5-a-side"), View details | "Join" button visible. **CLIENT-SESSION-17:** the fixture now carries `attributes` (two `#ref` values + one own node), so this state also frames the read-only "Session detail" summary — its 3 baselines were regenerated via `/updatebaseline` (2026-09-09) and are current |
| `already-joined` | `mockGroupSession` ("Friday 5-a-side" — **CLIENT-SESSION-23:** seeded JOINED for mockUser; was joined live via the card's Join button first), View details | "Leave" button visible. Its 375px baseline was flagged by `client-ci` (2026-09-23) as a border/corner antialiasing drift (~0.25% of pixels, no content change) unrelated to any code on that PR — regenerated via `/updatebaseline` (2026-09-23). **CLIENT-SESSION-23** changes how this state is reached (seeded, not joined live), not what the dialog shows, so it is not expected to change — confirm at the next `update-baselines` run |
| `invited` | `mockInvitedSession` ("Tuesday drop-in", **new fixture** — mockUser's own pre-seeded `INVITED` row), View details | "Accept" and "Decline" buttons visible |
| `requested` | `mockRequestedSession` ("Wednesday scrimmage", **new fixture** — mockUser's own pre-seeded `REQUESTED` row), View details | "Cancel" button visible. **CLIENT-SESSION-30:** "Waiting for host approval." now sits to its left, and every state shows the approval-mode label + 24h time — all 24 baselines change, regenerate via `update-baselines` |
| `approval-queue` | Pickleball pill first (CLIENT-SESSION-23), then `mockOwnedGroupSession` ("Ladder night" — 2 pre-seeded `REQUESTED` rows from other users, mockUser is group owner), View details | "Waiting for approval" region + "Alex Chen" visible |
| `discussion` | Pickleball pill first (CLIENT-SESSION-23 — /matches defaults to Badminton), then `mockSession` ("Sunday pickup run" — pre-seeded with one user comment and, since CLIENT-SESSION-13, one `SESSION_SYSTEM` entry), View details | "Discussion" region + the seeded comment text visible + the system entry ("Priya Shah joined the session") explicitly asserted, so a fixture regression can't silently produce a baseline missing the row the case exists to cover |
| `cancelled` | Pickleball pill → `region` "History" → expand "Aug 7, 2026 (1)" → `mockCancelledSession` ("Monday night run", **new fixture**, pre-set `status: 'CANCELLED'`; **CLIENT-SESSION-23:** a History row now, not an Upcoming card), View details | Cancel reason text visible, no "Join" button (`canJoinOrLeave` gate) |
| `preparing` | **CLIENT-SESSION-23** — `mockPreparingSession` ("Court booking pending", Badminton, `PREPARING`, mockUser is the creator/`canManage`, neither location nor fee set), View details | `region` "Complete session setup" visible naming "Location and Fee", with the favorites-dropdown "Choose location" button and the fee checkboxes — the coverage gap CLIENT-SESSION-21 left (this state and the `PREPARING` status colour had Storybook/Vitest only). All 3 baselines are new, so they fail until the `update-baselines` dispatch generates them |

**3 new MSW fixtures** (`mockInvitedSession`/`mockUserInvitedRow`, `mockRequestedSession`/
`mockUserRequestedRow`, `mockCancelledSession`) added purely as seed data, same "pre-seed the
other side, no second live identity to act as" precedent as `mockSessionJoinRequest` — this mock
has no way for mockUser to organically become `INVITED`/`REQUESTED` (every session mockUser could
join has `autoApprove: true`, and mockUser is never anyone else's invitee), and
`SessionDetailModal`'s Cancel session button was removed entirely (CLIENT-SESSION-10), so there is
no live UI path left to reach `CANCELLED` from a fresh `SCHEDULED` session either.

Every instance: freezes the clock (same instant as every other visual spec) → blurs the active
element before screenshotting (`(document.activeElement as HTMLElement | null)?.blur()` — found
necessary live: a focused text input's blinking caret caused a real ~0.01-ratio pixel diff between
otherwise-identical consecutive local runs, on top of the already-known Windows font-rendering
noise) → waits for `document.fonts.ready` → dialog screenshot compared against
`e2e/visual/__screenshots__/session-detail-{state}-{width}.png`. Same known-Windows-noise caveat as
`app-home-feed.spec.ts` above.

### `e2e/visual/app-discover-panel.spec.ts` + `app-discover-modal.spec.ts` (CLIENT-SESSION-31, `visual-regression` project)

The Discover surfaces' first visual coverage (CLIENT-SESSION-22 had recorded "no spec exists for the Matches page's
Discover panel"), written against the UI as CLIENT-SESSION-29/30 left it. Both freeze the clock at the same instant as
every other visual spec, blur the active element and `settle(page)` (fonts **and** every `<img>` — see below) before
each screenshot. **36 test instances** (3 breakpoints × 12 states).

**`app-discover-panel.spec.ts`** — 8 states × 3, scoped to `region "Discover sessions"` on `/matches` (Badminton is the
default pill, and owns both the discoverable and the requested fixtures):

| State | Setup | Expects |
|---|---|---|
| `default` | Load `/matches` | "Weekend 5-a-side" (Today section) and the "Requested sessions" region both visible |
| `multi-date` | Date popover → tick "Tomorrow" → Escape (safe here: no Dialog on this page) | "Date (2)" trigger, a collapsed "Tomorrow (1)" section, counts/section loading finished |
| `empty` | Search `zzz-no-match` | "No sessions to discover on Today." |
| `load-more` | `seedDiscoverVolumeOnNextLoad(mockSessionId)` | First 10 cards + "Load more" |
| `requested` (`discover-requested-{w}.png`) | Load `/matches` | `region "Requested sessions"` alone — "Wednesday scrimmage" with View details / Cancel |
| `date-popover` / `time-popover` / `location-popover` | Open each by click | Popover framed together with the region via `clipAround` |

**`app-discover-modal.spec.ts`** — 4 states × 3, scoped to `dialog "Discover today session"`. Reached like
`home-feed-journey.spec.ts` does: `seedEmptyUpcomingMatchesOnNextLoad` (the rail's "Join a match" CTA only renders when
upcoming is empty) → Badminton pill → "Join a match". States: `default` (flat list + "Discover more" footer), `empty`
("No sessions to discover today."), `time-popover`, `location-popover`. No Date pill (the modal is today-only), so no
date-popover state; popovers are opened by click (Escape dismissal inside the modal — CLIENT-SESSION-27 — is covered by
`home-feed-journey.spec.ts`, not needed for screenshots).

**Why the helpers exist (`discoverClip.ts`):**
- `clipAround(page, container, popover)` — a Discover popover portals outside its region (to `<body>` on the panel;
  into the dialog's Content node in the modal, where it can overhang). It returns a page-coordinate clip of the union, so
  the baseline holds the popover *and* its trigger without dragging rail/top-bar chrome in. The scroll offset is added
  *before* the union (opening a popover can scroll the page; clamping first cropped the container's top).
- `settle(page)` — also waits for `<img>` load. A sport icon still in flight is a blank circle; the first local frames
  differed run to run because of it.
- `pinDiscoverCountsToDate(page, '2026-07-07')` — the mock computes `/discover/counts`' default window from the *real*
  clock while these specs freeze the browser's, so "today" was never in it and every header read "Today (0)" above a visible
  card. Pinning the request's `date` to the frozen day makes the mock echo it. (The panel specs' `beforeEach`.)
- The popover tests `waitForPanelLoaded` before measuring: the clip is measured once, and the region was still growing as
  cards landed (565px vs 592px tall) — this failed 2 of 72 runs under `--repeat-each=2` before the wait was added.

**Verified locally (Windows, frames deleted afterwards — never committed):** `--update-snapshots` → all 36 frames viewed;
re-run without the flag `--repeat-each=4` → 144/144 green (same-machine determinism); a deliberate class change in
`DiscoverResultsList` ("No more to load." colour) failed both the panel and modal `default` specs, then reverted. Real
baselines come from the `update-baselines` dispatch → `/updatebaseline`, same as every other visual spec.
**Executed 2026-09-24:** the dispatch's 36 `discover-*` baselines (plus CLIENT-SESSION-23's `session-detail-preparing-*`) are committed and current; `discover-modal-location-popover-375` records a known clipped popover (CLIENT-SESSION-32).

### `e2e/visual/app-create-session-modal.spec.ts` (CLIENT-SESSION-12 / CLIENT-SESSION-17, `visual-regression` project)

Dialog-scoped, same shape as `app-session-detail-modal.spec.ts` above. Parameterized: 3 breakpoints
× 4 states = **12 test instances**, `create session modal — ${state} @ ${width}px`.

| State | Setup | Expects |
|---|---|---|
| `default` | Open "Create session" | Sport field visible, empty form |
| `location-chosen` | Open, select Pickleball, LocationPicker search "Riverside" → pick `mockLocation`, fill title/duration/open-slot | Chosen location name visible |
| `no-sport-profiles` | `seedZeroSportProfilesOnNextLoad(mockSessionId)` before `seedAuthenticatedSession`, close MatchesPage's own auto-prompted "Add a sport" dialog first (not the state under test), then open Create session | "add a sport first" gate text visible (`CreateSessionModal`'s own internal empty-profile prompt, distinct from the page-level auto-prompt). Same as `already-joined` above — its 375px baseline was flagged by `client-ci` (2026-09-23) as border/corner antialiasing drift unrelated to any code on that PR, regenerated via `/updatebaseline` (2026-09-23) and is current |
| `session-detail-ref` (**new, CLIENT-SESSION-17**) | Open, select **Badminton** (Pickleball has no session schema), expand "Session detail" | The two `#ref` controls render — a `LIST` multi-select with the profile-derived checkboxes (`Yonex Astrox 99` visible) and a `SINGLE` control in its "Nothing on your profile to pick from" empty state |

Same clock-freeze / blur-before-screenshot / `document.fonts.ready` sequence and known-Windows-noise
caveat as `app-session-detail-modal.spec.ts` above. **CLIENT-SESSION-15 added the "Session detail"
session-attributes section to this modal but touched none of the first 3 baselines — the fixed-height
dialog only frames "Session basic information"; "Session detail" is below the `overflow-y-auto`
fold. CLIENT-SESSION-17 adds the `session-detail-ref` state. Clicking the "Session detail" toggle only
scrolls the toggle itself into view, so the state then calls `scrollIntoViewIfNeeded()` on the
lower (`SINGLE`) `#ref` control's empty-state hint to bring both expanded controls into frame —
same "`toBeVisible()` passes below the fold" reason as `app-notification-bell.spec.ts`'s
`with-load-more` state. Its 3 baselines (`create-session-session-detail-ref-{375,768,1280}.png`)
were generated by an `update-baselines` dispatch and applied via `/updatebaseline` (2026-09-09);
the other 9 stayed byte-identical.**

### `e2e/visual/app-notification-bell.spec.ts` (CLIENT-NOTIF-2, `visual-regression` project)

Dialog-scoped (`page.getByRole('dialog')`), same shape as `app-post-modal.spec.ts`/
`app-session-detail-modal.spec.ts` above — Radix's `Popover.Content` (the bell dropdown's underlying
primitive) also renders `role="dialog"` in the DOM, so the same crop approach carries over from a
`Dialog` unchanged. Parameterized: 3 breakpoints × 3 states = **9 test instances**,
`notification bell — ${state} @ ${width}px`.

| State | Setup | Expects |
|---|---|---|
| `empty` | `seedEmptyNotificationsOnNextLoad(mockSessionId)` (new MSW override, `notificationsEmpty`) before `seedAuthenticatedSession`, then click the bell | "You're all caught up." visible |
| `populated` | Default fixture (`defaultNotificationsState`, 2 unread + 5 read — was 2 + 1 before CLIENT-NOTIF-3 added two session types, then 2 + 3; CLIENT-NOTIF-5 added the two `user.friend_request.*` rows), click the bell | Aggregated-actor notification text visible |
| `with-load-more` | `seedPaginatedNotificationsOnNextLoad(mockSessionId)` (new fixture, 11 items — one more than the page size of 10) before seeding auth, click the bell, scroll the row list's internal scroll container so "Load more" clears the fold | "Load more" button visible |

Curated down from `NotificationBell`'s full 6 Storybook stories (user decision at pickup): `loading`/
`error` are transient states already covered by Storybook, and no other visual-regression spec in
this suite baselines a loading/error state either.

Same clock-freeze (all three fixtures' notification timestamps are in 2026-08, after the frozen
instant — `formatRelativeTime`'s negative-diff handling renders "just now" deterministically, same
accepted behavior `app-post-modal.spec.ts` documents for its own timestamps) / blur-before-screenshot
/ `document.fonts.ready` sequence and known-Windows-noise caveat as the specs above. Screenshots
compared against `e2e/visual/__screenshots__/notification-bell-{state}-{width}.png`.

### `e2e/visual/app-profile.spec.ts` (PROFILE-7, `visual-regression` project)

Full-page (not dialog-scoped, matching `app-groups.spec.ts`'s reasoning — this is a page), except the
`edit-profile-modal` state (dialog-scoped, matching `app-session-detail-modal.spec.ts`'s reasoning).
Parameterized: 3 breakpoints × 4 states = **12 test instances**, `profile — ${state} @ ${width}px`.

| State | Setup | Expects |
|---|---|---|
| `posts` | `seedAuthenticatedSession(page, '/profile')`, default landing tab | Posts tab selected, first article visible (`mockPost`/`mockGroupPost`, both mockUser's own, both Badminton — mockUser's first sport profile) |
| `memories` | Posts tab → Memories tab | "Memories" heading visible (`ComingSoonPage` placeholder — no backend concept exists yet) |
| `settings` | Posts tab → Settings tab | "Skill level" select visible (the per-sport profile editor, PROFILE-4/SPORT-2) — clean (non-dirty) state, Save stays disabled, so no PUT mutation handler is exercised |
| `edit-profile-modal` | Click "Edit profile" (`ProfileHeader`) | Dialog-scoped, "Avatar URL" field visible (**ACCOUNT-1:** narrowed to avatar/cover, so this baseline legitimately changed) — never submitted, so no PUT mutation handler is exercised either |

**Real MSW gap found and fixed at pickup** (this ticket is the first to run the real `/profile` page
through Playwright — `PROFILE-8`, the E2E functional ticket, is still `TODO`): `GET /api/posts/mine`
didn't exist in `feed.ts` at all (added, filtered by `userId === mockUser.id`, placed before the
`:postId` catch-all — same literal-segment-first ordering rule as every other route there), and
`friends.ts`'s `GET /api/users/:userId` only ever returned the narrow `FriendUser` shape (fine for
looking up *other* users, but missing `firstName`/`lastName`/`username`/`city`/`country`/`createdAt`/
etc. that `useMyProfile`/`ProfileHeader`/`EditProfileModal` need for the caller's own profile) — now
special-cases the caller's own id to return a new `mockMyProfile` fixture (full `UserResponse`),
falling through to the existing narrow directory for every other id.

**Two real bugs found and fixed along the way, not just test-infra gaps:**
1. **Nested `<main>` landmark** — `MemoriesTab` mounts `ComingSoonPage` (whose only call site this now
   is, router-level usage having been removed since PROFILE-6) inside `ProfilePage`'s own `<main>`.
   `ComingSoonPage` no longer renders its own `<main>` (a `<div>` now) — invalid document structure
   otherwise (axe: `landmark-main-is-top-level`).
2. **Composer overflow at 375px** (`profile page @ 375px — no horizontal overflow` in `a11y.spec.ts`
   caught this) — `CreatePostForm`'s Photo/Location/Tag-sport/Post action row doesn't fit one line
   once a left tab rail (`ProfileTabs`, `w-37.5`) eats into a narrow viewport's width; the same
   pre-existing bug is reachable on the already-shipped Groups page too (`GroupTabs` is the same
   width), just never caught there since no overflow assertion was ever added for it. Fixed with the
   same `overflow-x-auto`/`shrink-0` idiom `NavTabs` already established (HF-8): the icon-button group
   scrolls within itself instead of pushing the Post button off-canvas or the page overflowing
   sideways. Verified via a stash/pop isolation that this fix causes no diff in Home Feed's or
   Groups' own already-committed baselines beyond pre-existing local Windows font-rendering noise
   (reproduced identically with the fix reverted) — not touched.

Every instance: freezes the clock (same instant as every other visual spec, for consistency — this
page renders no clock-sensitive content beyond the same `formatRelativeTime` negative-diff "just now"
every other spec's mockUser-authored fixtures already show) → waits for `document.fonts.ready` →
(`edit-profile-modal` only) blurs the autofocused field first, same `CLIENT-SESSION-12` reasoning →
screenshot compared against `e2e/visual/__screenshots__/profile-{state}-{width}.png`. Same
known-Windows-noise caveat as every spec above: `pnpm test:visual` on a Windows host diffs these
wholesale on font-rendering noise — the committed baselines are Linux-rendered via the `client-visual`
`update-baselines` dispatch. All 12 were CI-current as of SPORT-7 (which regenerated the 3
`profile-settings-*` for schema v3's collapsible groups + nested `Rackets` sub-group; the other 9
were confirmed byte-identical against that same artifact) — **CLIENT-REF-3 changed all 12 again,
regenerated and applied (2026-09-29)**: `ProfileHeader`'s handle line dropped the `city` fallback
(`@jordanlee · Riverside` → `@jordanlee`, since `mockMyProfile.regionId` is `null`), which shows on
every tab, and `edit-profile-modal`'s own 3 additionally changed shape — City replaced by
Country/Region/Language (`GeoLocaleFields`). SHA-256-verified against the `update-baselines`
artifact: exactly these 12 (plus 3 more in `app-sport-reactivate.spec.ts`'s own entry below, missed
in the original estimate — same root cause) changed; every other baseline in this repo came back
byte-identical.

### `e2e/visual/app-sport-reactivate.spec.ts` (SPORT-12, `visual-regression` project)

SPORT-10 shipped its deactivate/reactivate chrome with no `visual-regression` coverage at all
(deliberately — same "file the harness as its own follow-up" pattern as CLIENT-NOTIF-2 /
CLIENT-SESSION-12 / GRP-10 / FEED-11). One new file rather than folding into `app-profile.spec.ts`
— these 7 states span 3 pages (Profile / Home Feed / Groups), same "own file for a cross-page
surface" precedent as `app-session-detail-modal.spec.ts` / `app-notification-bell.spec.ts`.
Parameterized: 3 breakpoints × 7 states = **21 test instances**, all *new* baselines — the 3
`profile-settings-*` baselines SPORT-10 itself changed are not this spec's concern (already
regenerated on SPORT-10's own branch, commit `1fb1cf1`).

| State | Scope | Setup | Expects |
|---|---|---|---|
| `profile settings — inactive (read-only)` | full page (`/profile`) | Pickleball soft-deleted, click its muted pill | "Pickleball profile: Inactive" switch + disabled "Skill level" visible |
| `sport status confirm dialog — deactivate` | dialog | `/profile` Settings tab, click Badminton's Active toggle | the "hidden from your active sports" keep-your-data note visible |
| `sport status confirm dialog — reactivate` | dialog | Pickleball soft-deleted, muted pill → Inactive toggle click | "Welcome back to Pickleball!" visible |
| `reactivate nudge dialog — sport-pill` | dialog | Home Feed, Pickleball soft-deleted, click muted pill | "This sport profile is down…" visible |
| `reactivate nudge dialog — group` | dialog | Groups, Pickleball soft-deleted, open "Weekend Tennis Ladder" (Pickleball group) | the group-flavoured prompt visible |
| `sport switcher — muted pill, plain` | `role=group name="Sport filter"` | Home Feed, Pickleball soft-deleted | muted Pickleball pill visible, unselected |
| `sport switcher — muted pill, as active filter` | same | above → click pill → nudge → **Later** | pill still muted, now `aria-pressed=true` |

Every trigger flow is copied verbatim from the already-passing SPORT-10 e2e functional specs
(`feed-groups-journey.spec.ts`, `matches-journey.spec.ts`, `profile-journey.spec.ts`) — same
`seedSoftDeletedSportProfileOnNextLoad` fixture (defaults to Pickleball), same selectors, a
screenshot added at each proven checkpoint instead of a functional assertion. Neither dialog has a
focusable text input or autofocus (`onOpenAutoFocus` prevented on both), so unlike
`app-session-detail-modal.spec.ts` there's no blinking-caret flake source to blur away. Clock frozen
at the same instant as every other visual spec, `document.fonts.ready` awaited, screenshots compared
against `e2e/visual/__screenshots__/{profile-settings-inactive,sport-status-confirm-deactivate,
sport-status-confirm-reactivate,reactivate-nudge-sport-pill,reactivate-nudge-group,
sport-switcher-muted-plain,sport-switcher-muted-selected}-{width}.png`. Same known-Windows-noise
caveat as every spec above — Linux-rendered via the `client-visual` `update-baselines` dispatch.

**CLIENT-REF-3 (2026-09-29):** `profile-settings-inactive-{375,768,1280}.png` changed too — this
state screenshots `/profile` full-page, so it picks up the same `ProfileHeader` handle-line change
(`city` fallback dropped) as every state in `app-profile.spec.ts` above. Missed in that ticket's
original expectation estimate (only `app-profile.spec.ts` was checked), caught by the `update-
baselines` artifact's own SHA-256 diff and confirmed same root cause; regenerated and applied. The
other 6 states in this file (all dialog- or component-scoped, no `ProfileHeader`) came back
byte-identical.

---

### `e2e/flows/complete-profile.spec.ts` (AUTH-16, 5 `test()`s)

The "complete your profile" dialog. The mock profile (`mockMyProfile`) has no country, like a first-time social user, so these specs sign in with `signIn(page, 'user', { completeProfileDialog: 'show' })`; every other spec gets the dialog skipped for the session by `signIn` itself (it calls `skipCompleteProfileDialog`, which seeds `complete-profile-storage` for the mock user), otherwise it would cover every page; a spec that builds its own Keycloak redirect instead of calling `signIn` must call `skipCompleteProfileDialog(page)` itself before `page.goto` (AUTH-20: `/register` and the stored-locale test). Reference data (Vietnam with two regions, Singapore with none) and the profile save are the stateful MSW handlers. After a save the app may switch to the saved language (Vietnam pre-fills Vietnamese), so the checks that follow use the nameless `dialog` role.

| Test | What it checks |
|---|---|
| asked, with the notice | A user with no country sees the dialog, the zone notice ("discover the sport community in your area", "change it any time in Account Settings") and Skip for now |
| save | Save is disabled until a country is chosen; Vietnam + Ho Chi Minh City post `countryId` 1 and `regionId` 102, the dialog closes, and with the skip flag cleared (a new session) a reload does not ask again |
| skip | Skip for now hides it across a page change and a reload in the same session |
| country only | A country saved without a region (Vietnam has regions) is posted without `regionId` and not asked about again in the same session |
| country without regions | Singapore leaves Region disabled and completes the profile |

### `e2e/keycloak/redirect.spec.ts` (AUTH-15, AUTH-16, A38, AUTH-21, A41, A42: 17 `test()`s, own config `playwright.keycloak.config.ts`)

Real Keycloak 26.4 with the committed realm and the SportConnect theme JAR; the client is the real one on :5175, `/api/*` is the mock server. `beforeAll` allows the :5175 origin on the e2e Keycloak's `sportconnect-web` client, creates a user, and adds placeholder Google / Facebook / Zalo providers (all through the admin API, in the throwaway container only).

| Test | What it checks |
|---|---|
| deep link to the themed page | `/groups` redirects with an S256 request; the page is the theme (heading, tagline, three provider buttons, the client's `surface-0` background) |
| no asset 404 | the illustration, CSS and JS are served from the theme resources (the `earthSrc` fix) |
| sign in | a real sign-in returns through `/auth/callback` to the deep link `/groups` |
| wrong password | the themed alert "Invalid username or password" in the card |
| register | `/register` sends `prompt=create`, shows the themed form with **no username field** (email as username); AUTH-16: the zone block replaces the plain Latitude / Longitude boxes, its country and region lists come from the mock reference API across origins (CORS), the chosen Vietnam / Ho Chi Minh City are read back through the admin API as the user attributes `countryId` = 1 and `regionId` = 102, and registering returns to the app |
| password policy | AUTH-16: the realm file's `length(8)` policy: a 7-character password shows "Invalid password: minimum length 8." and keeps Create an account disabled, 8 characters enables it |
| A38 first name required | The register form marks "First name *" (and not the last name) and keeps "Create an account" disabled until the first name is filled; the server's refusal of an empty one is `infra/scripts/verify-first-name-required.mjs`. |
| AUTH-21 clean text | Email, first name and last name ignore a leading space (typing in an empty field), are trimmed when left (`Lan   ` becomes `Lan`, a trailing-space email too), and a first name of only spaces ends empty and shows its required message (`#input-error-firstName`) once left. |
| AUTH-21 single option | With the reference API answering one country and one region (`page.route`), the country and then the region are pre-filled; clearing the country stays cleared. |
| A41 unparseable phone | An email with the phone `555-0100` is refused by Keycloak on the register page with "That phone number doesn’t look right. Check it and try again." and stays on the form (no account). |
| A42 retry after a refusal | An existing email is refused, then the email is cleared and a parseable phone alone is typed with the passwords again: the Create button is enabled and the account registers (the old email is no longer posted back as the username) and the app opens signed in. |
| A42 button after a refusal | With neither email nor phone the form is refused with "Enter an email address or a valid phone number."; typing only an email (the phone keeps its server error mark) leaves the Create button enabled. |
| register without a zone | AUTH-16: clearing the pre-filled country and registering still works; the user has no `countryId` / `regionId` attributes |
| forgot password | the themed reset page, with the back link |
| vi: sign-in page | `ui_locales=vi` opens the page in Vietnamese (A24 finding 3, verified) |
| vi: server message | a wrong password is answered in Vietnamese by Keycloak itself (`messages_vi.properties`) |
| vi: register | Vietnamese heading and profile-attribute labels, and the zone block ("Quốc gia", "Khu vực") |

### `e2e/theme/auth-theme-a11y.spec.ts` (AUTH-15, `theme` project, 70 `test()`s)

Walks every story in the built theme Storybook's `index.json` (17 today, so a new theme story is covered automatically). Per story: at 375 / 768 / 1280 px no horizontal overflow and axe reports zero critical/serious violations, plus the same checks in Vietnamese at 375 px (17 × 4 = 68). Plus: login Tab order (language links, username, forgot-password link, password, show-password, submit, the three providers) and register (every field reachable by Tab). It replaces the `/login`, `/register`, `/forgot-password` and `/reset-password` rows AUTH-14 removed from `a11y.spec.ts`. First run found a real issue: Keycloakify's stock OTP, recovery-code and logout-confirm pages hard-code `tabindex > 0`; `Template` now strips it.

### `e2e/visual/auth-theme.spec.ts` (AUTH-15, `visual-regression` project, 84 test instances)

One baseline per theme story per breakpoint in English (26 × 3 = 78 today, A38 added `RegisterFirstNameRequired`) plus login and register in Vietnamese (2 × 3 = 6), named `auth-theme-<story>-<width>.png` / `auth-theme-<story>-vi-<width>.png`, captured from the static theme Storybook. All 81 are Linux-rendered and committed (created by AUTH-19, 2026-10-22); a new theme story adds 3 files to the next dispatch. Generated only by the `update-baselines` dispatch (Linux); the spec fails loudly, never skips, when the theme Storybook is not built.
## 7. Adding a new spec — checklist

- Import `{ test, expect }` from `../mocks/test.ts`, not `@playwright/test` directly, if the spec needs
  the mock backend.
- Need an authenticated session? `seedAuthenticatedSession(page, targetPath?)` from `fixtures.ts`.
- Need a non-default data state (empty feed, an error, expired session, zero sport profiles, a big
  paginated feed)? Use the matching `seed*OnNextLoad`/`simulate*OnNextLoad` helper — these need
  `mockSessionId` (destructure it from the test fixture), not `page`.
- Adding a genuinely new override case? Add a flag to `overrides.ts`'s `SessionOverrides`, wire the
  check into the relevant handler, add an admin route dispatch in `mockServer.ts`, add a `fixtures.ts`
  helper — follow the existing ones as the template.
- Adding new stateful mock data? Use `createSessionStore`, never a module-level `let` (see §2).
- Visual-regression spec touching a new page? Freeze the clock before the first navigation if the page
  renders any relative timestamp.

### `e2e/visual/auth-screens.spec.ts` — removed by AUTH-14, replaced by `auth-theme.spec.ts` (AUTH-15)

The 21 AUTH-13 baselines (`auth-login-*`, `auth-register-*`, `auth-forgot-password-*`, `auth-reset-password-*`, each at 375/768/1280) covered client screens that no longer exist. AUTH-15 baselines the Keycloakify theme pages instead (Storybook captures on the Linux runner).

### `e2e/visual/account-settings.spec.ts` (AUTH-13 scope change, `visual-regression` project)

3 breakpoints × 4 states = **12 test instances** (the 4th, `email row`, added by AUTH-19), opened the same way as `account-settings-unsaved.spec.ts` (avatar menu → "Account settings"). Element-scoped shots, as the sport status confirm dialogs.

| State | Setup | Baseline |
|---|---|---|
| account settings modal — default | open the modal; wait for the Language select to be pre-filled (async detection — without this the shot flaked by 10 px) and for network idle | `account-settings-default-{width}.png` |
| account settings modal — email row (AUTH-19) | as `default`, then the `Email` heading is scrolled to the top of the modal's scroll area (the modal scrolls inside a 72vh box, so `default` stops in the Contact section and never shows the email row ACCOUNT-7 added); shows the email, the Verified badge, Change email, the password and deactivate sections and the footer | `account-settings-email-{width}.png` |
| change password dialog | "Change password" in the modal; shoots the stacked `Change your password` dialog, empty | `account-settings-change-password-{width}.png` |
| deactivate dialog | "Deactivate account" in the modal; shoots the stacked `Deactivate your account?` dialog, empty | `account-settings-deactivate-{width}.png` |

All 12 baselines are Linux-rendered and committed and current (the 6 ACCOUNT-6 dialog ones were regenerated and the 3 `email row` ones created by AUTH-19, 2026-10-22; `default` is unchanged since AUTH-13). Error / validation states and the unsaved-changes prompt are out of scope. Related docs: `client/docs/MVP/AUTH-13_AUTH_SCREENS_VISUAL_REGRESSION.md`.
