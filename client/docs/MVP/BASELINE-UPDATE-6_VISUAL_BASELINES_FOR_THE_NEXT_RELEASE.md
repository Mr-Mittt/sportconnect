# BASELINE-UPDATE-6 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-16)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-14, at the close of [BASELINE-UPDATE-5](BASELINE-UPDATE-5_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-7` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `profile-posts`, `profile-memories`, `profile-settings`, `profile-settings-inactive`, `profile-statistics` at 375/768/1280 (15), and `profile-edit-profile-modal` at 375/768/1280 (3) | CLIENT-MEDIA-1 | The profile header changed: 3:1 cover, 120 px avatar overlapping the cover, name + `@username · location` on one line with the bio under it; the Edit profile modal now has two picture fields (avatar, cover) instead of two URL inputs. The dialog-only shots (`account-settings-*`, `profile-place-board`) are unaffected. No friends baseline exists, so the friends page change (card frame, 3:1 cover, compact mode, merged Friends section) has none to regenerate. |
| `groups-owner-posts`, `groups-member-posts`, `groups-members-tab`, `groups-settings-tab`, `groups-settings-tab-open`, `groups-chat-tab` (`app-groups`), `group-statistics` (`app-group-statistics`) and `group-leaderboard` (`app-leaderboard`), each at 375/768/1280 (24) | CLIENT-MEDIA-2 | `GroupCoverBanner` takes the profile header layout: 3:1 cover, 120 px avatar over its bottom edge, name, members and place on one line. `groups-settings-tab-open` (General open, owner group) also shows the new Pictures block (owner/admin) above the place section. No visual spec opens the create-group dialog, so it has no baseline; `groups-discovery` is unchanged (no banner, and the mock groups have no avatar URL, so the circle and card fall back as before); the dialog-only shots (`reactivate-nudge-group`) do not draw the banner. Derived 2026-12-16 from the specs' screenshot names. |
| _none yet_ | | The client tickets still to come (CLIENT-GROUP-NOTIF-1, CLIENT-GROUP-FUND-4, CLIENT-GROUP-FUND-5, the group API key admin page) each add their row when they land. |

## Executed (2026-12-16)

- **Dry run first** (Windows, `--update-snapshots`, restored afterwards): it found that `app-profile` "edit profile modal" waited for the removed "Avatar URL" field, so the first `client-visual` run on `master` could not finish (3 failures, no artifact). Fixed in the spec (waits for the avatar field's Change button), `f77e184`.
- **Dispatch** `client-visual` with `update-baselines=true` on `feature/baseline-update-6-visual-baselines`; artifact applied with `/updatebaseline`: **52 of 264 changed, 212 byte-identical, 0 new, 0 missing** (SHA-256). Commit `8bb97de`.
- **The 42 predicted all changed** (the table above, 18 profile + 24 group) and nothing predicted stayed put. Checked by eye: profile and group headers share the cover + avatar layout, the Pictures block shows in `groups-settings-tab-open`, the edit modal shows the two upload fields.
- **10 not predicted, applied on the owner's decision (2026-12-16):** `account-settings-default` and `-email` (768, 1280), `sport-status-confirm-deactivate` (375, 1280), `sport-status-confirm-reactivate` (768, 1280), `profile-place-board` (768, 1280). No source change touches them (no change to account, leaderboard or Playwright since BASELINE-UPDATE-5). Pixel diff: 18 to 30 px in the dialog's corner for the account ones, 0.2 to 0.8% for the sport-status ones, and `profile-place-board` is 1 px shorter (title block above the tabs). Likely the `ubuntu-latest` runner's fonts or libraries (the workflow installs Chromium on it every run); not proven. No tolerance is configured, so a clean run would fail on them if they stayed.
- **Closed 2026-12-16:** the `client-visual` run without the box is green (owner's word) and the branch is merged (PR #545, `b14ad14`). Nothing flapped. [BASELINE-UPDATE-7](BASELINE-UPDATE-7_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md) filed.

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
