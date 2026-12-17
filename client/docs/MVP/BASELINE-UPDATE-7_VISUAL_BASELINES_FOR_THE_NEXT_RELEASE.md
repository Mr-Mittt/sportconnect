# BASELINE-UPDATE-7 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-17)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-16, at the close of [BASELINE-UPDATE-6](BASELINE-UPDATE-6_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-8` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| **Every `*-375.png` baseline** of an app page (all pages sit under the shell): the 4 px gap below the header (`pb-1`) moves every page's content down, on top of the page-specific changes listed after it. 768 and 1280 should not change. Page-specific: `home-feed-default`, `home-feed-empty`, `home-feed-pickleball` (the hidden sport pill row no longer leaves a 16 px gap; also the groups and profile pages), the groups and profile surfaces (`groups-*`, `group-leaderboard`, `group-statistics`, `profile-*`) | CLIENT-MOBILE-SUPPORT-3 | Smaller headers (80 px avatar, info under it, icon-only Edit profile, tighter gaps), one-line scrolling pills and tabs, pinned top bar and nav, Chat tab without the rail and the shortcut, 4 px between header and page. Derived from the diff, not run: Windows cannot render baselines. |
| `account-settings-default-375/768/1280.png`, `account-settings-email-375/768/1280.png` (6 files; the change-password and deactivate states are separate dialogs and do not change) | ACCOUNT-8 | The First name label gains the required mark ("First name *"). Everything else in the modal is unchanged; every other baseline must come back byte-identical. |
| NEW: `auth-theme-register-first-name-required-375.png`, `-768.png`, `-1280.png` (3 files) | A38 | The new theme story `RegisterFirstNameRequired` (the register page with the first name marked required) adds one baseline per breakpoint; no existing baseline changes. Found while closing AUTH-21: A38's summary first said "no baselined surface touched", which was wrong for a new story. |
| `auth-theme-register-375/768/1280.png`, `auth-theme-register-vi-375/768/1280.png`, `auth-theme-register-with-errors-375/768/1280.png` (9 files) | AUTH-21 (found at apply time, not predicted) | The register page pre-fills a single country or region: Country shows "Vietnam" and Region is enabled, where the committed images showed a truncated "Select a cou..." and a disabled Region. AUTH-21 merged without listing these. |
| _none yet_ | | The client tickets still to come (CLIENT-GROUP-NOTIF-1, CLIENT-GROUP-FUND-4, CLIENT-GROUP-FUND-5, the group API key admin page) each add their row when they land. |

## Executed (2026-12-17)

`client-visual` run with `update-baselines=true`, artifact `visual-baselines (1).zip` (267 files) applied with `/updatebaseline` on `feature/BASELINE-UPDATE-7-visual-baselines`. SHA-256 against the committed 264: **56 changed or new, 211 byte-identical, 0 missing.**

- 40 app-page `*-375` baselines (CLIENT-MOBILE-SUPPORT-3); every 768 and 1280 app baseline came back identical, as predicted.
- 6 `account-settings-default/email` (ACCOUNT-8); the change-password and deactivate dialogs identical.
- 3 new `auth-theme-register-first-name-required-*` (A38).
- **9 unpredicted:** `auth-theme-register`, `-vi`, `-with-errors` at three widths, from AUTH-21 (Country pre-filled); listed apart from the predicted set, like the CI drift in BASELINE-UPDATE-6. A38's row above said no existing baseline changes; AUTH-21 is why that was not true.
- Eyeballed: `home-feed-default-375` (pinned header and nav, no gap under the hidden sport row), `account-settings-default-768` ("First name *"), `auth-theme-register-768`, `-with-errors-768` and `first-name-required-375`. The other surfaces were not opened.
- CI e2e failure on this branch, `account-settings-unsaved` U35 (found in the Playwright report): the test picked Vietnam, whose default language is `vi`; with no stored language the form switched the language when the languages list had loaded in time, Save sent it, the UI turned Vietnamese and the English dialog locator found nothing (pass or fail by timing; no code in this branch changed). Fixed in the spec (Singapore, no default language) and the rule got the tests it lacked: two hook tests (a hand-picked language and a stored one are kept), two modal tests (the default language is saved with the country; none for a country without one), one e2e. Mutation: removing the touched guard fails the two hook tests, removing the default-language apply fails the hook and modal tests. No baseline is affected.
- Closed 2026-12-17: the `client-visual` diff run passed on the fix commit (PR #554, merged), together with `client-ci` (the U35 spec fix included). The next release's baselines go in [BASELINE-UPDATE-8](BASELINE-UPDATE-8_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## Learned in earlier baseline tickets

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`), and move the mock date to a fixed one.
- After Escape closes a Radix popover, focus returns to its trigger and draws a focus ring: wait for `toBeFocused()` before blurring (BASELINE-UPDATE-2, multi-date).
- `session-detail-preparing-768` and `-1280` have varied by 1px of scroll between runs; if it fails, set the scroll position in the spec.
- A spec that opens a shared link must sign in at Home first: `seedAuthenticatedSession(page, '/posts/ID')` does that.
- Derive the expected set from the specs' screenshot names and what each opens, not from component names.
- Windows cannot produce a valid baseline: the local `--update-snapshots` run is a dry run only, restore the images afterwards.
- A spec that waits for text a state may no longer draw (a collapsed section's summary) never finishes: hide only what is drawn (`count()` guard), BASELINE-UPDATE-4 dry run.
- A hidden (`visibility: hidden`) line still takes its width: when its text comes from the real date, pin the text to a fixed string first (BASELINE-UPDATE-5, `approval-queue` 375). A scrollable dialog body is not at the top by default: wait for its height to settle and set it to the top before the screenshot (`preparing`).
- A spec that waits for a field a ticket removed never finishes, and only the dry run shows it (BASELINE-UPDATE-6, `Avatar URL`): when a ticket replaces a field, grep `e2e/visual` for its label. The CI runner can also drift on surfaces nobody touched (10 of the 52 files in BASELINE-UPDATE-6): list the unpredicted ones apart in the commit and the ticket.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
