# BASELINE-UPDATE-3 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-09)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-08, at the close of [BASELINE-UPDATE-2](BASELINE-UPDATE-2_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-4` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `home-feed-default-{375,768,1280}`, `home-feed-pickleball-{375,768,1280}`, `groups-member-posts-{375,768,1280}`, `profile-posts-{375,768,1280}` (12 files) | [CLIENT-SHARE-2](CLIENT-SHARE-2_COPY_LINK_AND_OPEN_APP_LINKS_IN_THE_APP.md) | A Copy link icon joins the like and comment buttons on every post card. (`home-feed-empty` and `groups-owner-posts` have no card: the group has no post for the sport.) |
| `post-modal-empty-{375,768,1280}`, `post-modal-populated-{375,768,1280}`, `post-modal-draft-{375,768,1280}` (9 files) | CLIENT-SHARE-2 | A Copy link icon next to the like heart in the post window (the like button now sits in a flex row, same position). |
| `profile-place-board-{375,768,1280}` (3 files) | CLIENT-SHARE-2 | A Copy link icon beside the place name in the wider-boards window (`app-leaderboard` opens it from the Profile statistics). |
| **none** (checked 2026-12-08, derived from the diff since `client-v0.3.0`) | CLIENT-SHARE-2 / CLIENT-SHARE-1 | `session-detail-*`: the Share icon is the same button, now a menu trigger, and no spec opens the menu. The public shell, the "Login required" dialog and the not-available page have no spec (owner: not added here). Chat and comment link rendering, the MSW mock edits and the locale files draw nothing new. |

**Total expected: 24 files changed (8 names x 3 widths); every other baseline (about 240) must come back byte-identical.** (First derivation listed `groups-owner-posts` and missed `profile-place-board`; corrected once the artifact was classified.)

## Learned in earlier baseline tickets

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`), and move the mock date to prove it.
- After Escape closes a Radix popover, focus returns to its trigger and draws a focus ring: wait for `toBeFocused()` before blurring (BASELINE-UPDATE-2, multi-date).
- `session-detail-preparing-768` and `-1280` have varied by 1px of scroll between runs (a CI artifact differed on both in BASELINE-UPDATE-3; the committed images still passed the next run). If it fails, set the scroll position in the spec.
- A spec that opens a shared link must sign in at Home first: `seedAuthenticatedSession(page, '/posts/ID')` does that since CLIENT-SHARE-1.
- Derive the expected set from the specs' screenshot names and what each opens (grep the spec for the modal it clicks), not from component names: the first derivation here missed `profile-place-board` and wrongly listed `groups-owner-posts`.
- Windows cannot produce a valid baseline: the local `--update-snapshots` run is a dry run only, restore the images afterwards.

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.

## Dry run (2026-12-08)

Before dispatching `client-visual`, `app-home-feed`, `app-groups`, `app-profile`, `app-post-modal` and `app-session-detail-modal` were run locally with `--update-snapshots` (Windows images discarded afterwards). **`app-post-modal` could not finish its steps** (9 tests timed out): `openPostModal` used `seedAuthenticatedSession(page, '/posts/ID')`, which relied on the sign-in bounce a shared link no longer has (CLIENT-SHARE-1). Fixed once in the helper (`e2e/mocks/fixtures.ts`: a shared-link path signs in at Home first, then opens the link); the 9 then passed with the other specs (66 + 9 passed). Without this fix CI would have uploaded no artifact.

## Executed (2026-12-09)

`client-visual` was dispatched on `feature/baseline-update-3-visual-baselines` with `update-baselines=true`; the artifact was applied with `/updatebaseline`. SHA-256 against the committed set: 264 baselines, 26 differed, 238 byte-identical. **24 applied** (commit `07a185c`) and they are exactly the table above. The other 2, `session-detail-preparing-768` and `-1280`, differed by a 1px shift of the whole window body (the known scroll variance, now seen at 1280 too) and were deliberately **not** applied (owner's decision). Visual check of the new images: the link icon sits after the comment count on the post cards, next to the like heart in the post window, and beside the place name in the board window; nothing else moved.

**Verification:** the `client-visual` run without `update-baselines` passed (owner's word, 2026-12-09), `session-detail-preparing` included, and PR #511 was merged (`51f181c`). The 1px variance did not fail that run; if it does later, set the scroll position in the spec.

**E2E:** none to write; the `client-visual` runs are the check. The dry run (66 + 9 specs) also exposed the `seedAuthenticatedSession` shared-link fix above.

**Visual-regression expectation:** met: exactly the 24 files of the table changed.

**Next:** [BASELINE-UPDATE-4](BASELINE-UPDATE-4_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md) filed.
