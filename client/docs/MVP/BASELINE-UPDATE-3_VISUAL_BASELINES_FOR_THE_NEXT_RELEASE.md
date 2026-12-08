# BASELINE-UPDATE-3 · Update the visual baselines for the next release

**Status:** `TODO`
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-08, at the close of [BASELINE-UPDATE-2](BASELINE-UPDATE-2_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-4` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `home-feed-*`, `post-modal-*` (every width) and any spec showing a post card or the post window | [CLIENT-SHARE-2](CLIENT-SHARE-2_COPY_LINK_AND_OPEN_APP_LINKS_IN_THE_APP.md) | A link icon joins the like and comment buttons on the card, and the like heart in the window. |
| `session-detail-*` (every width) | CLIENT-SHARE-2 | The Players header's Share icon is now a menu trigger: same icon, same place; the menu closed changes nothing, so expected unchanged unless the spec opens it. |
| the board window specs (`wider-boards`, statistics) | CLIENT-SHARE-2 | A link icon beside the place name line. |
| none changed (no spec yet) | [CLIENT-SHARE-1](CLIENT-SHARE-1_PUBLIC_VIEW_OF_A_SHARED_POST_SESSION_AND_BOARD.md) | New states without a visual spec: the public shell with a shared post, session and board, the "Login required" dialog, the not-available page. Signed-in surfaces are unchanged. Add specs when this ticket is run if the owner wants them baselined. |

## Learned in earlier baseline tickets

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`), and move the mock date to prove it.
- After Escape closes a Radix popover, focus returns to its trigger and draws a focus ring: wait for `toBeFocused()` before blurring (BASELINE-UPDATE-2, multi-date).
- `session-detail-preparing-768` has varied by 1px of scroll between runs; if it fails, set the scroll position in the spec.
- Windows cannot produce a valid baseline: the local `--update-snapshots` run is a dry run only, restore the images afterwards.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
