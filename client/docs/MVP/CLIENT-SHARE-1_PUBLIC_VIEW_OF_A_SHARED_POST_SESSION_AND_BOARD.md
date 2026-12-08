# CLIENT-SHARE-1 · Public view of a shared post, session and region or country board

**Status:** `DONE` (2026-12-08)
**Type:** New Feature
**Depends on:** B11 and SESSION-97 (the public reads). **Supersedes:** `ANON-1` (client V1). **Release with:** the rest of the chain.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

## What it does

- **Routes:** `/posts/:postId` stays; new `/sessions/:sessionId` and `/leaderboards/regions/:regionId` and `/leaderboards/countries/:countryId` (both with `?sportId=`). Each waits for the startup refresh check (`isBootstrapping`), then:
  - **signed in:** opens the item in the app as today (the item over Home, or the board modal);
  - **signed out:** renders a small `PublicShell` (the YourSport name, a Sign in button, an empty backdrop) with the **same** post window, session detail or board modal, read-only.
- **Login-required gate:** an `AnonymousGate` provider and a `useAuthGate()` hook wrap every action control of those three windows (like, comment, reply, join, share, menus, opening a member or profile). A tap opens a "Login required" dialog with a **Got it** button that goes to `/login` carrying the link, so after Keycloak sign-in the visitor returns to the same item (`returnTo` already exists). A call census of the three windows lists every control.
- Queries for data that is not public are not made for a stranger; that section says "Sign in to see" (the session discussion, for one).
- **Not available:** a `403` or `404` on the item shows one neutral page ("This post/session/board is not available", with Sign in for a stranger or Home for a signed-in user); it never says whether the item exists.
- **ANON-1:** marked superseded by this ticket (client V1 backlog) in the same change.
- **i18n:** en and vi keys for the shell, the dialog and the not-available page; add the row to the I18N-4 census table if a server error is shown.

**Visual baselines:** the public shell, the dialog and the not-available page are new states; add the expectation rows to `BASELINE-UPDATE-3`.

**Out of scope:** the Copy link action and in-app links (CLIENT-SHARE-2); group and season boards; any new write for a stranger; a custom page title per item.

**Tests:** Vitest for `useAuthGate`, the shell and the not-available page; Playwright: stranger opens a public post and a public session, taps Like and gets the dialog, Got it goes to login and back, a private item shows the neutral page, a signed-in user still opens the item over Home. Mutation-check the gate on one action control of each window.

**Release notes:** `CLIENT.md` (`Depends on` server >= the release carrying B11 and SESSION-97).

## Done (2026-12-08)

**Decisions at pickup (owner):** a stranger's board shows both Single and Pairs pills (the sport's result schema is signed-in only, so the default is Single; the title is the place, no sport name); a signed-in user opening a session or board link gets Home with the item over it; one commit for the whole ticket.

**Built**
- `shared/auth/useAuthGate.ts` (context + hook, a no-op pass-through for a signed-in user) and `AnonymousGate.tsx` (provider + the "Login required" dialog; **Got it** goes to `/login` with `state.from` = the link).
- `features/share/`: `PublicShell` (name + Sign in), `SharedItemRoute` (layout: waits for the bootstrap; signed in gives `AppShell`, signed out `PublicShell`) and `SharedItemBody`, `PublicPostPage`, `PublicSessionPage` (+ `publicSessionProps.ts`: the stub props), `PublicBoardPage` (+ `boardLink.ts`), `SharedItemUnavailable` (one neutral page for 403 and 404).
- Routes `/posts/:postId`, `/sessions/:sessionId`, `/leaderboards/regions/:regionId`, `/leaderboards/countries/:countryId` moved out of `ProtectedRoute` into `SharedItemRoute` (`router.tsx`). `AppShell` opens the session from `/sessions/:id` and goes Home on close.
- Gate on the controls: `CommentSection` (post like, composer becomes a "Sign in to comment" button, `commentsFooter` "Sign in to see more comments"), `CommentItem` (like, Reply), `SessionDetailModal` (heart shown to a stranger, "Sign in to see this." under the hidden discussion; Join/Leave/heart wired to the gate by the page), `useBoardKind` (no schema read for a stranger).
- Public data only: the stranger pages call just `GET /posts/{id}` + comments, `GET /sessions/{id}` + participants, and the board read (no authenticated query, so no 401 → refresh → sign-out loop).
- en/vi `share` namespace. I18N-4 census: no form shows a server error here, no row added.

**Tests:** Vitest 3 (gate) + 3 (`parseBoardLink`); the touched suites (`CommentSection`, `CommentItem`, `SessionDetailModal*`, `leaderboard`, `i18n`): 29 files, 379 passed. Playwright: `post-deep-link.spec.ts` rewritten (signed-in over Home, stranger reads and the gate, neutral page), new `shared-links.spec.ts` (5: session read + Join gate, unknown session, region board with both pills, board link without sport, signed-in session over Home), `post-errors.spec.ts` adjusted (a shared link no longer bounces through `/login`, so it signs in first), `auth-journey` and `home-feed-journey` re-run (14 passed). MSW: post read and comments, both board reads open without a token; a session read without a token has no `callerParticipation`. Mutations killed: gate `guard` passing the action through (2 Vitest tests fail), Join not gated on the session window (e2e fails). Not run: the full e2e project (CI), Storybook.

**Visual baselines:** no existing baselined surface was changed for a signed-in user, and no visual spec exists yet for the public shell, the dialog or the not-available page (listed in `BASELINE-UPDATE-3` as new states, to be added there).

**Known limits:** the post window shows no sport chip for a stranger (the sport catalogue is signed-in only); a stranger who closes a window lands on `/`, which sends them to the sign-in. The Sign in button of the shell is behind the open window. Not tested against the real server.

**Follow-up (owner, 2026-12-08):** the not-available page no longer has its own Sign in button for a stranger (the shell header already has one); only a signed-in user gets **Go to Home**. The `share:unavailable.signIn` key is removed.

**Fix after CI (2026-12-08):** `client-ci` failed `post-tags.spec.ts` ("opening a post keeps a half-written post"). Cause: moving `/posts/:postId` into its own layout route (`SharedItemRoute`) remounted `HomeFeedPage` when a post was opened from Home, losing the composer. Fix: one layout `AppLayout` (in `SharedItemRoute.tsx`) replaces `ProtectedRoute` + `AppShell` for every app page and the four shared-link routes (`handle={{ public: true }}`); signed out on a public route it is `PublicShell`, anywhere else it redirects to `/login` with the page, as `ProtectedRoute` did. `/` and the shared routes render the same `SharedItemBody`, so Home stays mounted. `/admin` keeps `ProtectedRoute`. Verified: `post-tags`, `post-deep-link`, `shared-links`, `auth-journey` specs (17 passed).
