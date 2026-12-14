# BASELINE-UPDATE-5 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-14)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-10, at the close of [BASELINE-UPDATE-4](BASELINE-UPDATE-4_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-6` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| **none** (derived 2026-12-10 from the diff) | CLIENT-SESSION-81 | No visual spec types a record command or an `@` into the session comment box, so the players list, the "Not found" row and the multi-line `:add` box are never drawn; the post modal's comment box has `commandWords` off and the same classes; the new locale keys, the token refresh and the games parser draw nothing. |
| `groups-owner-posts`, `groups-member-posts`, `groups-members-tab`, `groups-settings-tab`, `groups-settings-tab-open`, `groups-chat-tab` (`app-groups`), `group-statistics`, `group-leaderboard` (all at 375, 768, 1280: 24 images) | CLIENT-GROUP-FUND-1 | The group tab bar gains a Fund tab (the owned group's fund was never set up and its owner sees the tab; the member group's fund is on); the two Settings images also gain the collapsed "Group fund" section before Leave. Derived 2026-12-11 from the visual specs that open a group; `groups-discovery` and the sport-reactivate images draw no group tabs. |
| **none** (derived 2026-12-11 from the visual specs) | CLIENT-GROUP-FUND-1 | `ChoiceDialog` now opens centered in the viewport by default (owner, 2026-12-11); no visual spec opens a group-settings confirmation (the only dialog images are the Leaderboards window and the account and sport dialogs, which do not use it). |
| **none** (derived 2026-12-11 from the visual specs) | CLIENT-GROUP-FUND-2 | The Fund tab gains the history button, the two creation buttons and the two task sections, but no visual spec opens the Fund tab (the visual group specs draw the other tabs); the tab bar is unchanged. |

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

| **none** (derived 2026-12-12 from the visual specs) | CLIENT-GROUP-FUND-3 | Nine new notification texts (`enums:notifications.*`) and three error copies, drawn only for a `GROUP` row the default notification fixture does not hold (`app-notification-bell.spec.ts` renders the default rows); the group-fund seed is used by the functional `notification-bell.spec.ts` only. |

## Re-derived 2026-12-14 (picked up for the group-fund release)

Checked `git diff e68ce91..master -- client/` (`e68ce91` is the BASELINE-UPDATE-4 baseline commit) against every `client/e2e/visual/*.spec.ts`. The client changes since then are CLIENT-SESSION-81, CLIENT-GROUP-FUND-1 to 3 and the e2e-only spec fix `51cb456`; the B29, B30, B31 and B21 commits touched only `client/docs`, and `aac5a8c` only the `package.json` version. The shared files not named in the table draw nothing on a baselined page: `AppShell` (a notification click handler), `MentionInput` and `SessionCommentComposer` (only in a `:add` text), `apiClient` (token renewal), `useUserGroups` (a refactor). The mock changes (`fixtures.ts`, `mockServer.ts`, `groups.ts`) only add fund data and the fund notification seed; the locale changes only add keys. **The expected set stands: 24 images, all from CLIENT-GROUP-FUND-1 (8 surfaces at 375, 768 and 1280); every other baseline must come back byte-identical.**

## Executed 2026-12-14 (the first half)

`client-visual` was dispatched on `master` with `update-baselines=true`; the artifact was applied with `/updatebaseline` on this branch as `c9beb00`. SHA-256 against the committed set: 264 baselines, 237 byte-identical, 27 different, 0 new, 0 missing. **The 24 expected images changed** (`group-leaderboard`, `group-statistics`, `groups-chat-tab`, `groups-member-posts`, `groups-members-tab`, `groups-owner-posts`, `groups-settings-tab`, `groups-settings-tab-open`, each at 375, 768 and 1280) and were applied; the human check of one breakpoint per surface showed the new Fund tab everywhere and the collapsed "Group fund" section before Leave Group in the two Settings images, with nothing unrelated drifted.

**3 images differed that the derivation did not predict, and were not applied** (owner, 2026-12-14): `session-detail-preparing-768` and `-1280` (245,758 pixels each, the whole body, the known 1px scroll variance, not applied in BASELINE-UPDATE-3 either) and `session-detail-approval-queue-375` (3,423 pixels in the footer: the season name "Autumn ladder" wrapped under the "Remove from season" button instead of beside it, the divider 41px higher; no commit since the last baselines touched that component, so it looks like render timing). Also seen: in `groups-chat-tab-375` the Fund chip is drawn with a hover background (the pointer lands where Chat was before the Fund tab loaded). **Still to do:** the run of `client-visual` without the box on this branch; if it fails on these three or on `groups-chat-tab-375`, fix the spec (set the scroll position; wait for the Fund tab before clicking) and re-run, then close the ticket.

## Run without the box, 2026-12-14: 2 failed, 1 flaky (all in `app-session-detail-modal.spec.ts`)

Failed: `approval-queue` at 375 and `preparing` at 768; flaky: `preparing` at 1280. These are the three images the artifact differed on and that were not applied, so the cause is the spec, not the group fund.

- **`approval-queue` 375:** the mock builds the season dates from the real today (`Dec 4, 2026 – Jan 3, 2027` on 2026-12-14) and the spec hid them with `visibility: hidden`, which keeps their width, so the footer wrapped differently from one day to the next. Fix: `hideSeasonDates` pins the text to a fixed string before hiding it.
- **`preparing` 768 / 1280 (and 375):** the dialog body is an inner scroll container; a focus scroll leaves it scrolled (9px at 768 and 1280, 81px at 375) and the Players section grows by 17px ("Loading…" 64px, then the host row 81px) when the participants load, about 100 to 230ms after open, so the crop moved between runs (the CI diff was 11,075 pixels in one run and 245,758 in another: a moving element, not a fixed offset). Fix: the spec waits for the host row (`(host, you)`), then `settleDialogBody` waits until the body height has held for three reads and scrolls it back to the top.
- Checked locally (Windows, not a baseline): the six images of these two states came out byte-identical on three runs in a row; whether CI is now stable is what the next run shows.

**Next round:** the fix changes the images it touches, so they need regenerating: **expected `session-detail-preparing-{375,768,1280}` (the body now starts at the top) and `session-detail-approval-queue-375` (fixed dates text); `session-detail-approval-queue-{768,1280}` and every other baseline must stay byte-identical.** Run `client-visual` with `update-baselines=true` **on this branch** (it carries the spec fix), apply with `/updatebaseline`, then run it again without the box.

## Executed 2026-12-14 (second round, after the spec fix)

`client-visual` was dispatched on this branch with `update-baselines=true` after `8ac2fd2`; the artifact was applied as `cc7e460`. SHA-256 against the committed set: 264 baselines, **exactly the 4 predicted changed** (`session-detail-approval-queue-375`, `session-detail-preparing-{375,768,1280}`), the other 260 byte-identical. Human check: `approval-queue` 375 has the footer divider about 40px higher and the season label under the "Remove from season" button (the layout the fixed dates text gives every day); the three `preparing` images now start at the top of the body, so the "Still missing: location, fee, duration" notice that the spec asserts is finally in the picture (the old baselines were scrolled about 64px down and cut it off), all six sections and the loaded host row show, and the disabled "Mark it scheduled" button is in the footer; at 375 the host row is partly under the footer because the body scrolls. Before this round the run without the box failed on exactly these four (the old baselines against the fixed spec), with stable diffs (696 pixels for `approval-queue`, 8,901 to 11,209 for `preparing`), which is how the fix was confirmed to be deterministic.

**Still to do:** one run of `client-visual` without the box on this branch must pass (all 264); then close this ticket (Done row, `PROGRESS.md` line) and file `BASELINE-UPDATE-6`.

## Closed 2026-12-14

The group-fund release's visual baselines are current: **28 of 264 regenerated by CI** and applied in two batches. `c9beb00`: 24 for CLIENT-GROUP-FUND-1 (the Fund tab and the collapsed "Group fund" Settings section on 8 group surfaces at 375, 768 and 1280). `cc7e460`: 4 for the session detail modal made deterministic (`approval-queue` 375 and `preparing` 375, 768 and 1280). The other 236 are byte-identical. Both artifacts were checked by SHA-256 against the predicted set before anything was applied.

What this ticket also fixed (specs, no app code): the hidden season dates of the `approval-queue` state (pinned to a fixed text, `8ac2fd2`), the `preparing` body (waits for the participants, then scrolls to the top, `8ac2fd2`), and two e2e races the group fund work exposed in `group-fund.spec.ts` and `group-statistics.spec.ts` (`51cb456`, `d9fdc78`: an owner sees the Fund tab before setup, so its absence must never be asserted).

**Final check (owner's word, 2026-12-14):** the `client-visual` run without the box and the CI run on this branch both came back green.

`BASELINE-UPDATE-6` is filed for the next release.

## To close (owner steps, all done)

1. Run the `client-visual` workflow on `master` (it has every merged fund ticket) with `update-baselines=true`; download the `visual-baselines` artifact.
2. Give Claude its path: `/updatebaseline <path>` (on a feature branch, never `master`); it checks that only the 24 expected images changed.
3. Run `client-visual` once more without the box; it must pass.
4. Close this ticket (row to Done, `PROGRESS.md` line) and file `BASELINE-UPDATE-6`.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
