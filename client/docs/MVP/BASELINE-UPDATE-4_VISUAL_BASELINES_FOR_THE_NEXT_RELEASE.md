# BASELINE-UPDATE-4 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-10)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-09, at the close of [BASELINE-UPDATE-3](BASELINE-UPDATE-3_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-5` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `session-detail-{not-joined,already-joined,invited,requested,approval-queue,discussion,cancelled,preparing}-{375,768,1280}` (24), `session-results-{section,dialog}-{375,768,1280}` (6), `post-modal-{empty,populated,draft}-{375,768,1280}` (9): **39 files**. Derived 2026-12-10 from the specs' screenshot names: `app-home-feed`, `app-groups`, `app-profile`, `app-discover-modal`, `app-notification-bell` do not open the session detail or the post modal, so none of their baselines is expected to change | CLIENT-SESSION-79 | The session detail and post modals are 80vh tall (were 72) and 10% wider from 768 to 1280 px; the session header has a location line with a pin, touching the status line; Information starts open for a viewer who is not JOINED (summary only); the Result rows carry a three-dot menu inside the right side (players block centred); runs of system comments collapse; replies form one block, replies of one person share an avatar and a header; the record dialog is taller and wider to follow. |

**Also checked, no baseline change (2026-12-10):** CLIENT-SESSION-78 (the announcement card is behind a mock override that is off by default), B28 (mock sport stamp on a group post), HF-31, the `PopoverAnchor` export and the locale edits draw nothing in a baselined state.

**Total expected: 39 files changed; every other baseline (about 225) must come back byte-identical.**

## Dry run (2026-12-10)

`app-session-detail-modal`, `app-session-results` and `app-post-modal` were run locally with `--update-snapshots` (Windows images discarded). **`session-results-section` could not finish its steps** (3 timeouts): the spec hides the summary's `Duration:` and `Ends:` rows, but since CLIENT-SESSION-79 a JOINED viewer's Information starts collapsed with no summary, so those locators match nothing. Fixed in `e2e/visual/app-session-results.spec.ts` (hide only what is drawn); 6 passed. The five specs listed above also ran: 63 passed. Without the fix CI would have uploaded no artifact.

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

## Executed (2026-12-10)

`client-visual` was dispatched on `feature/baseline-update-4-visual-baselines` with `update-baselines=true`; the artifact was applied with `/updatebaseline`. SHA-256 against the committed set: 264 baselines, **39 differed, 225 byte-identical, none new or missing**. The 39 are exactly the table above, `session-detail-preparing-768` and `-1280` included (no 1px variance this time), so all 39 were applied (commit `e68ce91`). Visual check of the new images (1280): the location line with a pin under the status, Information collapsed for a joined viewer, the three-dot row menus in the Result section with system comments merged, the copy-link icon and grouped replies in the post window, the taller record dialog; nothing else moved.

**Verification:** the `client-visual` run without `update-baselines` on this branch passed (owner's word, 2026-12-10).

**E2E:** none to write; the `client-visual` runs are the check. The dry run fixed `app-session-results.spec.ts` (see above).

**Visual-regression expectation:** met: exactly the 39 files of the table changed.

**Next:** [BASELINE-UPDATE-5](BASELINE-UPDATE-5_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md) filed.
