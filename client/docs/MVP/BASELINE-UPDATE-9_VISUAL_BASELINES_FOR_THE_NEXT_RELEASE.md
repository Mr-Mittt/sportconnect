# BASELINE-UPDATE-9 · Update the visual baselines for the next release

**Status:** `DONE` (2026-12-24)
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-18, at the close of [BASELINE-UPDATE-8](BASELINE-UPDATE-8_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-10` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| _none expected_ | CLIENT-SESSION-82 | The reset row sits inside the collapsed "Statistics and leaderboard" section (hidden in `groups-settings-tab*`), and the mocks' default group has no reset, so the "Counting from" label and the notice do not draw in `group-statistics` or `group-leaderboard`. No baseline expected to change. |
| _none expected_ | FRIEND-4 | A user name is now a `<button>` carrying the same text classes in every baselined surface (post and comment authors, mention chips, roster and attendee names, group members, boards, records), and its card opens only on a click or a 1 s mouse hover, which no visual spec does. Watch `app-post-modal`, `app-session-detail-modal`, `app-groups` (members) and `app-leaderboard`: a changed pixel means the button added padding, a focus ring or a different text colour, which is a defect to fix, not a baseline to regenerate. |
| `group-leaderboard-375.png`, `group-leaderboard-768.png`, `group-leaderboard-1280.png`, `profile-place-board-375.png`, `profile-place-board-768.png`, `profile-place-board-1280.png` | CLIENT-SESSION-83 | The first kind pill reads "Players" instead of "Single" (`KindPills`, in the group board and in the place board modal); the pill is a little wider. Nothing else on those pages changes. Every other baseline must come back byte-identical (the season rule, the ranking title in Settings and the "Ranked by" popup are not drawn by any visual spec). |
| _none expected_ | CLIENT-GROUP-UI-2 | The History's day rows and Today's default list change only on the group Sessions tab, which no visual spec draws (`app-groups` switches the group session lists off with `seedEmptyGroupSessionsOnNextLoad` and the Sessions tab is not screenshotted); the removed `emptyDate` text was shown only on an opened empty day. |
| `group-statistics`, `group-leaderboard`, `profile-statistics`, `profile-posts`, `profile-memories`, `profile-settings`, `profile-settings-inactive`, `home-feed-default`, `home-feed-pickleball`, `home-feed-empty`, `groups-discovery`, `groups-owner-posts`, `groups-member-posts`, `groups-members-tab`, `groups-settings-tab`, `groups-settings-tab-open`, `groups-chat-tab`, each at 375, 768 and 1280 (51 files) | CLIENT-FEEDBACK-1 | Every full-page screenshot draws the shell: from 768 up the nav row gains a "Feedback" button at its right end; at 375 the TopBar gains an icon button right of the sport slot. Dialog, popover and element screenshots (clipped or locator-based) do not draw the shell and are unchanged. |
| `discover-panel-date-popover`, `discover-panel-time-popover`, `discover-panel-location-popover`, `discover-modal-default`, `discover-modal-empty`, `discover-modal-time-popover`, `discover-modal-location-popover` (each at 375, 768 and 1280) | CLIENT-SESSION-85 | The Matches page gains a "Remind me" pill beside "Create session" in the header row the three `discover-panel-*-popover` specs capture full page; the "Join a match" Discover dialog gains a footer (a "Remind me" button and the hint "Not found? Set a reminder." left of "Find session for another date?"), inside what the two `discover-modal-*` dialog screenshots capture and behind the two full-page modal popover ones. The other `discover-panel-*` baselines (the panel region only), `discover-requested-*`, the create-session, session-detail and results dialogs are unchanged. |
| every baseline that draws the TopBar: all full-page shell baselines (`home-feed-*`, `groups-*`, `profile-*`, `group-statistics`, `group-leaderboard`, the matches pages and the full-page `discover-*` ones) at 375, 768 and 1280, plus `discover-panel-load-more-375` (the sticky bar overlays its element capture) | SPORT-20 | The search icon (a button that did nothing) is removed from the right-hand group of the TopBar, so the bell and avatar sit further right and the group is narrower. Derived, not run. The region line itself draws nothing in a baseline (the fixture user has no region; no visual spec seeds one) and the wordmark keeps its size. Dialog-only and clipped shots (`groups-chat-tab-375`, the `discover-panel-*-popover` ones, which clip below the bar) do not draw the bar. |
| _none yet_ | | The client tickets after the next client release each add their row when they land. |

## Executed (2026-12-24)

- **Dry run:** the whole visual project with `--update-snapshots` on Windows finished all 264 specs (11.8 min, images restored with `git checkout`).
- **First artifact** (before the SPORT-20 follow-up that removed the TopBar search icon): 66 changed, 201 identical; not applied, because the follow-up changed the same files again.
- **Second artifact** (after it, branch `feature/a26-region-community-count`, commit `d013afb`): applied with `/updatebaseline` in `9b2a08e`. SHA-256: **66 changed**, 201 byte-identical, 0 new, 0 missing; after applying, the whole directory matches the artifact. Human check: `home-feed-default-1280` and `profile-statistics-375` show no search icon, the Feedback entry (nav row at 1280, icon beside the sport dropdown at 375), bell and avatar; the old and new `discover-panel-load-more-375` differ only by the Feedback icon.
- **In the expectation (56):** the shell baselines of CLIENT-FEEDBACK-1 (51 files; every row of the table that draws the TopBar), `profile-place-board` x3 (CLIENT-SESSION-83), and the `discover-modal-*` dialogs x12 (CLIENT-SESSION-85) are inside the 66.
- **Not predicted, applied (1):** `discover-panel-load-more-375`: the element capture is taller than the viewport and the sticky bar overlays it, so it shows the Feedback icon (CLIENT-FEEDBACK-1) like the other 375 shell shots.
- **Predicted but byte-identical (10):** the nine `discover-panel-{date,time,location}-popover-*` (the clip starts below the bar and the header row, so the "Remind me" pill is outside it; the popover content is unchanged) and `groups-chat-tab-375` (the chat dialog covers the bar). These two rows over-predicted.
- **Closed (2026-12-24):** the `client-visual` run without `update-baselines` on the branch is green (owner's word). [BASELINE-UPDATE-10](BASELINE-UPDATE-10_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md) is filed.
- **E2E:** none of this ticket's own changes touch specs; the visual dry run (264 specs) passed.
- **Visual-regression expectation:** none open; the baselines on the branch are the regenerated set (66 files changed versus before the artifact).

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

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
