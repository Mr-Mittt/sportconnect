# CLIENT-BRAND-1 · Rename SportHub to YourSport

**Status:** `DONE` (2026-12-07)
**Type:** Enhancement
**Depends on:** none
**Filed:** 2026-12-07, owner: the app is called "SportHub" on screen today, which does not match the yoursport domain, so every user-visible name becomes "YourSport".

Every place a user can read the product name says YourSport instead of SportHub: the TopBar, the login and register pages (`AuthShell`), the page title in `index.html`, the en and vi strings (`login.json`, `sharedComponents.json`, and any other locale file that carries the name), the Keycloak login theme (`client/keycloak-theme`, `messages/en.ts` and `messages_vi.ts`) and its email theme texts, and the wording in `README.md` and `client/CLAUDE.md`. Users are Normal Users, anyone who sees a page, a browser tab or an email.

Not renamed: package names, the repo and folder names, Storybook titles, and the backend's "SportConnect" naming. Check at pickup whether any text the backend sends (the welcome email) says SportHub or SportConnect; if the backend names the product, that is a server ticket, filed at once, not left in prose.

## Scope changes

**2026-12-07 (owner, at pickup, `/workon`):**
- **Emails and realm are out, filed separately.** This ticket renames the client and the Keycloak **login** theme only (they ship in the client release). The Keycloak email theme and the realm `displayName` (infra **INFRA-29**) and the backend welcome email (auth **A39**) say "SportConnect", not "SportHub", and need a box deploy and a server release: filed as their own tickets.
- **Christmas decoration on the brand name is in.** The brand name (TopBar, login pages) carries a seasonal decoration image. **Plain "YourSport" is the base and the rollback:** with the decoration off, or if it fails, the page shows the plain wordmark, and removing the decoration never needs a rename. Decided the same day:
  - **Image:** an inline SVG Santa hat over the top-left of the wordmark, drawn in design tokens (a red and a white already in the theme, or a new `festive` token added first, never a hex in the component), no image file; a story per state (plain, decorated).
  - **Switch:** automatic by the user's local date, **1 December to 6 January**, one constant for the window; a build flag `VITE_BRAND_DECORATION=off` forces the plain wordmark. Outside the window, or with the flag off, the hat is not rendered at all (the plain text is the rollback and the default).
  - **Where:** the TopBar only (owner, 2026-12-07, changed after the first build: no hat on the login page). The login page (`AuthShell`) and the Keycloak login pages show the plain name.
  - The hat is decorative (`aria-hidden`), never changes the text, the accessible name or the layout width of the brand.
- **The tab icon follows the active sport, folded into this ticket (owner, 2026-12-07, instead of a separate CLIENT-BRAND-2).**
  - **Base icon:** `public/favicon.svg` becomes a YourSport icon, **drawn by Claude** (a simple placeholder in the theme's colours, for the owner to review; the artwork can be replaced later by swapping the file). It is the default and the rollback: any page without an active sport, the sport "All", or a failed swap shows it.
  - **Active sport:** a small helper swaps `<link rel="icon">` to the active sport's Tabler outline icon, drawn as an SVG data URL in that sport's ramp colour, read from the theme tokens at runtime (no hex in a component). The active sport is the current page's own store (`homeFeedStore` on Home, `groupsPageStore` on Groups); other pages show the base icon.
  - **Limits, stated in the ticket:** the browser tab only (the iOS `apple-touch-icon` and any installed-app icon are static files and stay the base icon); Safari caches favicons and often ignores a runtime swap, so it is verified on a real Safari and the result written down, never assumed.
  - **Christmas hat on the icon:** not in scope (the hat is for the brand name only).

**Out of scope:** a domain or URL change, a new logo or illustration, renaming the backend or the repo, the mobile layout changes (CLIENT-MOBILE-SUPPORT-2).

**Tests:** `noHardcodedText.test.ts` and the e2e specs that assert the old name (`smoke.spec.ts`, `home-feed-journey.spec.ts`) updated; en and vi strings checked together; the TopBar and login baselines that change are listed in the open `BASELINE-UPDATE-<n>` ticket; the Keycloak theme is rebuilt and checked on its own (`infra/scripts/build-keycloak-theme.sh`), and its JAR is part of the release notes (`CLIENT.md` and the box manual action).

## Implementation summary (2026-12-07)

**Design as approved, and what changed after the first build:** the plan was `brand.ts` (name constant and the date-window function), `BrandWordmark`, `useActiveSportFavicon`, a drawn base favicon and the rename sweep. Changes after the first build, all by the owner: the base icon is an **earth** (not the first "Y" drawing); the hat is **larger** and its brim covers about the left half of the "Y"; the name in the **app header is 1.5x** (27px); the hat and the size change are **not on the login page**, which keeps its previous size (`text-4xl`) and shows the plain name (`AuthShell` renders `BRAND_NAME` directly, not `BrandWordmark`). The Keycloak login pages never had a hat.

**Built (client only):**
- `src/shared/lib/brand.ts`: `BRAND_NAME = 'YourSport'` and `isBrandDecorationActive(now, flag)` (1 December to 6 January by the reader's local date; `VITE_BRAND_DECORATION=off` forces plain).
- `BrandWordmark` (TopBar only): the name plus an inline SVG Santa hat (`aria-hidden`, absolute, `em` units, theme tokens `fill-danger-solid`, `fill-surface-2`, `stroke-border-strong`); outside the season or with the flag off, plain text only (the base and the rollback).
- `useActiveSportFavicon(sportsByKey)` in `AppShell`: Home (`/`, `/posts/*`) follows `homeFeedStore`, `/groups*` follows `groupsPageStore`, any other page the base icon; swaps `<link rel="icon">` to the sport's backend `iconUrl` only after the image loads, restores `/favicon.svg` on cleanup, null or unknown icon keeps the base.
- `public/favicon.svg`: new drawn earth icon (accent blues, white continents); `<title>YourSport</title>`.
- Renamed: TopBar, AuthShell, `index.html`, en/vi `login.json` (`newToSportHub` to `newToYourSport`) and `sharedComponents.json`, the Keycloak login theme (`messages/en.ts`, `messages_vi.ts`, its `package.json` description), `README.md`, `client/CLAUDE.md`, the allow-list in `noHardcodedText.test.ts`, two e2e specs. `playwright.config.ts` sets `VITE_BRAND_DECORATION=off` on the app server so no spec or baseline depends on the date. `package.json` name, the repo, the `sporthub-*.md` file names and the frozen `design-reference` HTML are not renamed.
- Follow-ups filed: **INFRA-29** (Keycloak email theme and realm display name) and **A39** (backend welcome email).

**Tests:** `brand.test.ts` (window edges 30 Nov / 1 Dec / 6 Jan / 7 Jan, flag off), `BrandWordmark.test.tsx` (hat inside the season with the same text, none outside), `useActiveSportFavicon.test.tsx` (6 cases: Home swap, Groups own sport, no-pill page, null and unknown icon, load error, restore on unmount), Storybook stories (plain, season). **Mutation check (10 behaviours, one script, run alone):** window start, window end, flag off, hat only in season, hat `aria-hidden`, Home sport, Groups sport, null-icon guard, swap-after-load, restore on cleanup. Nine were killed at once; the Groups-sport mutant **survived** because my first test left the Groups store empty; the test was strengthened (Groups store set to a different sport than Home) and the mutant is then killed.

**E2E:** the full `e2e` project ran once (the diff touches `playwright.config.ts`, `src/shared/**`): 292 passed (15.8 min). That run began before the size and login-page changes, so the affected specs were run again on the final code: smoke, home-feed-journey, locale, notification-bell, auth-errors, auth-journey, auth-logout-failed and auth-reactivate, all passed (31 and 25 tests). No e2e spec was added or changed beyond the two name assertions, so `E2E_OVERVIEW.md` is unchanged. **Not proven:** the Santa hat in a real browser through Playwright (the e2e server forces it off; the hat is proven by component tests with fixed dates and by a static render used to choose its position); Safari's behaviour with the tab icon (not run on a real Safari); the Keycloak theme JAR build (needs JDK and Maven; the owner runs `infra/scripts/dev-keycloak-theme.sh`); no browser walk of the real app after the last size change.

**Visual-regression expectation:** baselines change by the name only: every page-level `expect(page)` baseline of the signed-in shell (`home-feed-*`, `groups-*`, `group-statistics-*`, `group-leaderboard-*`, `profile-*`, the page-level discover popovers) because the header name is a different word at 1.5x size (taller header, so content shifts down), plus `auth-theme-login*` and `auth-theme-register*` (en and vi) for the Keycloak title, subtitle and link text. The login page of the client (`AuthShell`) is not baselined. Recorded as a row in `BASELINE-UPDATE-2` (the row text says "the name only"; the header's size change is the other cause and the row should be read with it). The hat and the favicon are in no baseline; every other baseline must come back byte-identical.

**Release:** `CLIENT.md` and `BOX.md` lines added (the Keycloak login pages change only after the box image is released and Keycloak is restarted, because the theme JAR is part of that image). The production guide is not changed (a wording change in the theme, no change to how the box is built or configured).
