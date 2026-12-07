# BASELINE-UPDATE-2 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-08)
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
| `session-results-dialog-*` (possible, check in the artifact) | CLIENT-SESSION-75 | Derived, not run: the results dialog's player select was rebuilt (joined players, then "Other members", a name filter on long lists). With the mock's joined players only, the closed select probably looks the same, so an unchanged baseline is the likely outcome. |
| dialog baselines at `*-375` that open from Home, Groups, Profile or Friends (`discover-modal-*-375`, `session-detail-*-375`, `session-results-dialog-375`, and the like; possible, check in the artifact) | CLIENT-MOBILE-SUPPORT-1 (dialogs centered below `md`, done early) | Derived, not run: a dialog opened from an anchored page is centered below `md` instead of pinned under the pill row. Every dialog baseline is an element screenshot, so the position does not show; the image changes only where a dialog was taller than the space under the anchor (centered, it may use up to 85vh). Page-level baselines show no open dialog. An unchanged image is the likely outcome. |

## Spec changes made in this ticket (2026-12-07)

CLIENT-MOBILE-SUPPORT-2 hid the sport pill row below 768px (it is the TopBar dropdown there), so the visual specs that click a pill failed at 375px. `pickSportPill` in `e2e/mocks/fixtures.ts` now picks the pill from 768px up and the dropdown item below it; `app-discover-modal`, `app-session-detail-modal`, `app-session-results` and `app-sport-reactivate` use it. The two `sport-switcher-muted-*-375` baselines keep their names but show the open dropdown menu (there is no pill row at 375px), so they change for that reason too.

## Executed (2026-12-07)

- **Dry run:** the whole visual project with `--update-snapshots` on Windows finished all 264 specs (9.6 min, images restored). Two fixes came out of it: `pickSportPill` at 375px (above) and a first-run `discover panel — load-more @ 1280px` failure that was a port clash, not a spec problem.
- **Artifact:** `client-visual` dispatched with `update-baselines=true` on this branch; the `visual-baselines` artifact was applied with `/updatebaseline`. SHA-256 against the committed set: **144 changed** (51 at 375, 48 at 768, 45 at 1280), 0 new, 0 missing, **120 byte-identical**. Commit `4937cf3`.
- **In the expectation (102):** the signed-in shell, composer, groups, profile, discover and session baselines at 375 and the page-level baselines at 768 and 1280 (CLIENT-BRAND-1, CLIENT-MOBILE-SUPPORT-2, FEED-13/15/16), `auth-theme-login*` and `auth-theme-register*`. `session-results-dialog-*` stayed byte-identical (the CLIENT-SESSION-75 "possible" row did not materialize), and so did the dialog baselines of the centered-dialog change except where a page shift moved them.
- **Not in the expectation, applied with the owner's approval (42):**
  - 38 `auth-theme-*` at 768 and 1280 (config-totp, error-page, idp-review-profile, the link-account set, logout-confirm, otp, page-expired, recovery-codes, reset-password, select-authenticator, update-password, verify-email): every Keycloak page draws the same brand header, so "SportHub" became "YourSport" on all of them; checked on `auth-theme-otp-768` (only the header word differs). At 375 the header is not drawn, so those stay identical.
  - `notification-bell-populated-768` and `notification-bell-with-load-more-768`: the popover content is identical to the eye; only corner pixels behind the rounded corners differ (the page behind now has the YourSport shell).
  - `session-detail-preparing-768` and `-1280`: everything about 1px higher. This is the 1px scroll variation recorded below for BASELINE-UPDATE-1, possibly with CLIENT-SESSION-75's layout change; not proven which.
- **Expected but byte-identical (5):** `auth-theme-login-vi-375`, `auth-theme-register-375`, `auth-theme-register-vi-375`, `auth-theme-register-with-errors-375`, `auth-theme-register-zone-unavailable-375` (no product name is drawn at 375).
- **Human check:** `auth-theme-otp-768`, `notification-bell-populated-768`, `session-detail-preparing-768` (old against new), `auth-theme-login-375` and `auth-theme-login-vi-375` looked at: the intended brand change is visible and nothing unrelated moved.
- **First diff run: 2 failures, `discover panel — multi-date` at 375 and 768 (372 pixels each).** Cause, from the report's images: the step closes the Date popover with Escape, Radix returns focus to the "Date (2)" button (a focus ring), and the spec blurred the button right away, so the blur raced with the focus return. The baseline run kept the ring at 768 and not at 375; the diff run was the opposite at both. Fix in `app-discover-panel.spec.ts`: wait for the focus to land, then blur (no ring in any frame). The 375 and 1280 baselines were already ring-free; `discover-panel-multi-date-768.png` goes back to its pre-artifact image, which is byte-identical to the Linux render the diff run produced, so no new dispatch is needed. The net change is therefore 143 baselines, not 144.
- **Closed (2026-12-08):** the `client-visual` diff run on `master` after the merge of PR #506 (BASELINE-UPDATE-2 branch, `f2453d1`) is green (owner's word). The multi-date fix held, and `session-detail-preparing-768` did not need a scroll fix. `BASELINE-UPDATE-3` is filed.
- **E2E:** the ticket changes visual specs, two e2e helpers and one dialog rule; checked with the visual dry run (264 specs passed), `mobile-support-2.spec.ts` and the dialog unit test. The full e2e was not run here.
- **Visual-regression expectation:** none open; the baselines on `master` are the regenerated set (net 143 files changed versus before the artifact).

## Learned in BASELINE-UPDATE-1

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`, as in `app-session-results.spec.ts`), and a view of the run alone does not prove it: move the mock date and compare.
- `session-detail-preparing-768` was scrolled 1px differently between two CI runs. The diff run passed; if it fails later, set the scroll position in the spec.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
