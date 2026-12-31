# BASELINE-UPDATE-11 · Update the visual baselines for the next release

**Status:** `TODO`
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-31, at the close of [BASELINE-UPDATE-10](BASELINE-UPDATE-10_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-12` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| none yet | | Every client ticket merged up to 2026-12-31 is covered by BASELINE-UPDATE-10 (CLIENT-UI-3 added no baseline row). |

## Learned in earlier baseline tickets

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`), and move the mock date to a fixed one.
- After Escape closes a Radix popover, focus returns to its trigger and draws a focus ring: wait for `toBeFocused()` before blurring (BASELINE-UPDATE-2, multi-date).
- `session-detail-preparing-768` and `-1280` have varied by 1px of scroll between runs; if it fails, set the scroll position in the spec.
- A spec that opens a shared link must sign in at Home first: `seedAuthenticatedSession(page, '/posts/ID')` does that.
- A group tab row that centers its active tab leaves the last tabs unchanged (centering clamps to the same scroll as before); only the middle tabs move (BASELINE-UPDATE-8).
- Derive the expected set from the specs' screenshot names and what each opens, not from component names. A clip taken below the header row (`clipAround(page, panel, popover)`) does not draw a pill added to that row, and a dialog that covers the bar hides a bar change (BASELINE-UPDATE-9). An element capture taller than the viewport at 375 includes the sticky bar.
- Windows cannot produce a valid baseline: the local `--update-snapshots` run is a dry run only, restore the images afterwards.
- A spec that waits for text a state may no longer draw (a collapsed section's summary) never finishes: hide only what is drawn (`count()` guard), BASELINE-UPDATE-4 dry run.
- A hidden (`visibility: hidden`) line still takes its width: when its text comes from the real date, pin the text to a fixed string first (BASELINE-UPDATE-5, `approval-queue` 375). A scrollable dialog body is not at the top by default: wait for its height to settle and set it to the top before the screenshot (`preparing`).
- A spec that waits for a field a ticket removed never finishes, and only the dry run shows it (BASELINE-UPDATE-6, `Avatar URL`): when a ticket replaces a field, grep `e2e/visual` for its label. The CI runner can also drift on surfaces nobody touched (10 of the 52 files in BASELINE-UPDATE-6): list the unpredicted ones apart in the commit and the ticket.
- A popover capture clipped with `clipAround` at 768px and up measures a Discover panel that is stretched to the "My sessions" panel beside it (`md:items-stretch`): wait for that panel to finish loading and for the height to hold (`waitForPanelLoaded`, `waitForStablePanelHeight`), or the baseline flips between two heights between runs (BASELINE-UPDATE-10, `discover-panel-time-popover-1280`: 525 or 688 px).
- Before deriving a baseline from a ticket, open the spec and check that the capture draws the changed element: a dialog capture that does not include the footer does not change when the footer does (`create-session-session-detail-ref-*` stayed byte-identical in BASELINE-UPDATE-10).
- An unpredicted changed file whose image is only a different size, nothing drawn differently, is a race in the spec, not a change: do not apply it, run the diff run first.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
