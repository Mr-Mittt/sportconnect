# BASELINE-UPDATE-2 · Update the visual baselines for the next release

**Status:** `TODO`
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-04, at the close of [BASELINE-UPDATE-1](BASELINE-UPDATE-1_VISUAL_BASELINES_FOR_THIS_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-3` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `home-feed-*` states that list posts (every width except `empty`), `groups-owner-posts-*` and `groups-member-posts-*` | FEED-15 | Derived, not run: the mock `/api/posts/feed` now orders by post id, newest first (like the server), so the seeded posts (ids 1 to 4) show in a different order than before. No component changed. |
| `home-feed-*` states (the composer toolbar now shows the sport chip and the location chip), `groups-owner-posts-*` and `groups-member-posts-*` (the group composer loses its Location and Tag sport buttons) | FEED-13, FEED-16 | Derived, not run: new chips and a removed pair of buttons in the composer card |
| Every page-level (`expect(page)`, full page) baseline of the signed-in shell: `home-feed-*`, `groups-*` (discovery, owner-posts, member-posts, members-tab, settings-tab, settings-tab-open, chat-tab), `group-statistics-*`, `group-leaderboard-*`, `profile-posts-*`, `profile-memories-*`, `profile-settings-*`, `profile-settings-inactive-*`, `profile-statistics-*`, and the page-level `discover-modal-*` / `discover-panel-*` popover states; plus the Keycloak login-theme states that show the product name: `auth-theme-login*`, `auth-theme-register*` (en and vi) | CLIENT-BRAND-1 | Derived, not run: the TopBar now reads "YourSport" instead of "SportHub" (a different word, so a different width of text, in every page that draws the shell), and the Keycloak login and register pages change their title, subtitle and "New to ..." line. The Santa hat is never in a baseline (the e2e server and the theme build run with the decoration off or outside the season, and the browser clock is frozen), so these change by the name only. The base favicon is not part of any screenshot. Element-clipped baselines (`notification-bell-*`, `post-modal-*`, `session-detail-*`, ...) do not draw the TopBar and must come back byte-identical; the diff run tells which of the page-level ones really moved. |
| every `*-375` baseline of a page with the sport pill row: `home-feed-*-375`, `groups-*-375`, `profile-*-375`, and the matches and session baselines taken at 375 with the pill row (`768` and `1280` do not change) | CLIENT-MOBILE-SUPPORT-2 | Derived, not run: below `md` the app shell side padding is `px-1` instead of `px-4` and the page area under the nav bar has no top or bottom `py-4` (so every signed-in-shell `*-375` baseline shifts, not only those with the pill row), the pill row is gone and an icon-only sport dropdown sits to the right of the app name in the top bar. No Friends baseline exists. |

## Learned in BASELINE-UPDATE-1

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`, as in `app-session-results.spec.ts`), and a view of the run alone does not prove it: move the mock date and compare.
- `session-detail-preparing-768` was scrolled 1px differently between two CI runs. The diff run passed; if it fails later, set the scroll position in the spec.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
