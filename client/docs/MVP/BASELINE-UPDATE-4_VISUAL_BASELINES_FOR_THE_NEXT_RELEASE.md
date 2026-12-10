# BASELINE-UPDATE-4 · Update the visual baselines for the next release

**Status:** `TODO`
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-09, at the close of [BASELINE-UPDATE-3](BASELINE-UPDATE-3_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-5` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `session-detail-*` (every state: already-joined, approval-queue, cancelled, discussion, invited, not-joined, preparing, requested; 375, 768, 1280), `session-results-section-*`, `session-results-dialog-*`, `post-modal-*` (draft, empty, populated; 375, 768, 1280). To confirm in the `client-visual` run: any other spec that opens the session detail or the post modal (`app-home-feed`, `app-groups`, `app-profile`, `app-discover-modal`, `app-notification-bell`) | CLIENT-SESSION-79 | The session detail and post modals are 80vh tall (were 72) and 10% wider from 768 to 1280 px; the session header has a location line with a pin, touching the status line; Information starts open for a viewer who is not JOINED (summary only); the Result rows carry a three-dot menu inside the right side (players block centred); runs of system comments collapse; replies form one block, replies of one person share an avatar and a header; the record dialog is taller and wider to follow. Derived from the diff, not rendered. |

## Learned in earlier baseline tickets

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`), and move the mock date to a fixed one.
- After Escape closes a Radix popover, focus returns to its trigger and draws a focus ring: wait for `toBeFocused()` before blurring (BASELINE-UPDATE-2, multi-date).
- `session-detail-preparing-768` and `-1280` have varied by 1px of scroll between runs; if it fails, set the scroll position in the spec.
- A spec that opens a shared link must sign in at Home first: `seedAuthenticatedSession(page, '/posts/ID')` does that.
- Derive the expected set from the specs' screenshot names and what each opens, not from component names.
- Windows cannot produce a valid baseline: the local `--update-snapshots` run is a dry run only, restore the images afterwards.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
