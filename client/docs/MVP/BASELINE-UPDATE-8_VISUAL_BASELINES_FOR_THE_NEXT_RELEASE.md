# BASELINE-UPDATE-8 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-18)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-17, at the close of [BASELINE-UPDATE-7](BASELINE-UPDATE-7_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-9` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `groups-chat-tab-375`, `group-statistics-375`, `group-leaderboard-375` | CLIENT-MOBILE-SUPPORT-4 | Group Chat tab opens as a dialog on a phone; the group tab row centers the active tab (Statistics and Leaderboard sit mid-row). Applied 2026-12-18. Members and Settings tabs (last tabs) and Friends (no visual spec shows its chat) stay byte-identical. |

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

## Executed (2026-12-18)

- `client-visual` run with `update-baselines=true` on `master` (owner's word); artifact `visual-baselines.zip` applied with `/updatebaseline`: 267 baselines, SHA-256 compared against the committed set: 3 changed (the three above), 264 byte-identical, none new, none missing.
- Eyeball check: `groups-chat-tab-375` shows the dialog (title, X, messages, composer, Send); `group-statistics-375` shows the tab row scrolled with Statistics centered.
- Closed: the `client-visual` run without `update-baselines` on this branch is green (owner's word, 2026-12-18). [BASELINE-UPDATE-9](BASELINE-UPDATE-9_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md) is filed for the next release.
