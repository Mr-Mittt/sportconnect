# BASELINE-UPDATE-10 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-31)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-24, at the close of [BASELINE-UPDATE-9](BASELINE-UPDATE-9_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-11` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `groups-owner-posts-375.png`, `groups-owner-posts-768.png`, `groups-owner-posts-1280.png` | CLIENT-MEDIA-4 | The Photo button is disabled while the Broadcast toggle is on and draws at half opacity (`app-groups.spec.ts` "owner-posts (Broadcast toggle on)"). Found by a failed `client-visual` run on 2026-12-28; the ticket's own line said no change. |
| `session-detail-discussion-{375,768,1280}.png`, `session-detail-preparing-{375,768,1280}.png`, `create-session-session-detail-ref-{375,768,1280}.png` | CLIENT-SESSION-87 | Derived, not run: each draws a standalone session whose only joined player is its host, in `PREPARING` or `SCHEDULED`, so the footer gains a "Cancel session" button (the discussion and preparing states are the host's own; the create-session one is the session just created). The group, cancelled, invited, requested and not-joined states are unchanged. |
| `groups-members-tab-375.png`, `groups-members-tab-768.png`, `groups-members-tab-1280.png` | CLIENT-UI-2 | Derived, not run: the names in the approval queue (a join request, an invitation awaiting approval) and in sent invitations are now the user-info-card button instead of plain text (`GroupMembersTab`). The text styling is the same as a member's name, so a byte-identical image is expected; listed because the element changed. No seeded text carries an address, so no feed, comment or chat baseline is expected to change. |

## Executed (2026-12-28, first batch)

`client-visual` run with `update-baselines=true`, artifact `visual-baselines` applied with `/updatebaseline` (commit `49de225`): SHA-256 confirmed exactly the 3 predicted files changed (`groups-owner-posts-375/768/1280.png`, CLIENT-MEDIA-4), the other 264 byte-identical, none new, none missing. Checked by eye at 1280: the Photo button is dimmed next to the active Broadcast toggle, nothing else moved. **Still open:** the run without the box (diff run must pass) and any client ticket that lands before the release adds its row first.

## Executed (2026-12-31, second batch)

`client-visual` run with `update-baselines=true`, artifact applied with `/updatebaseline` (commit `072f257`): SHA-256 confirmed 7 files changed (6 kept, see below), the other 260 byte-identical, none new, none missing. The 6 `session-detail-discussion-*` and `session-detail-preparing-*` files changed as predicted (CLIENT-SESSION-87; checked by eye: the "Cancel session" button is in the footer, nothing else moved). `groups-members-tab-*` came back byte-identical, as expected (CLIENT-UI-2); CLIENT-UI-3 changed no baseline, as derived. **Two differences from the derivation:** (1) `create-session-session-detail-ref-*` stayed byte-identical, so the derived row was wrong (most likely that dialog capture does not draw the footer). (2) `discover-panel-time-popover-1280.png` also changed and no ticket predicted it: the capture is 163 px shorter (618x525 instead of 618x688), nothing drawn differently; 375 and 768 unchanged. **Found afterwards:** the diff run failed on that same file, so it was a race, not a change. At 768px and up the Discover panel is stretched to the height of the "My sessions" panel beside it (`md:items-stretch`), and the popover specs measured it before that panel had loaded (688 px loaded, 525 px not). Fix `7eeeb61`: `waitForPanelLoaded` now also waits for the "My sessions" "Loading…" line to go and for the panel height to hold for 3 reads (`waitForStablePanelHeight`), and `discover-panel-time-popover-1280.png` is back to the committed 688 px image (the 525 px one from this batch is dropped; 6 files applied, not 7). A local run of the three 1280 popover states captured 688 px each; the diff run without the box is the check. **Diff run (2026-12-31, owner's word):** the `client-visual` run without the box passed on the branch after the spec fix, merged as PR #604 (`187f349`). **Closed 2026-12-31; the next ticket is [BASELINE-UPDATE-11](BASELINE-UPDATE-11_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).**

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
