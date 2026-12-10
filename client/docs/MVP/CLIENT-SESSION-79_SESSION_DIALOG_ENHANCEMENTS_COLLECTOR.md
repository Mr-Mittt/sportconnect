# CLIENT-SESSION-79 · Session dialog enhancements (collector)

**Status:** `DONE` (2026-12-10)
**Type:** Enhancement
**Depends on:** none
**Filed:** 2026-12-09, owner: a set of polish changes to the session detail dialog (thread, Result section, composer), filed as one collector.

Client only, no API change. Item 4 changes the SCHEDULED behaviour built in CLIENT-SESSION-57 (folded into CLIENT-SESSION-54). Five items in the session detail dialog:

1. **Collapse a run of system comments.** Two or more consecutive system comments in the thread show as one collapsed block. The block's label is the newest comment of the run plus a count of the comments collapsed (the newest one included). Clicking the block expands the run; **any scroll of the thread collapses it again**. A new system comment that arrives while the run is expanded or collapsed joins the run and becomes the label. A single system comment, and any user comment, is shown as today. en/vi texts for the count.
2. **Record row actions in a three-dot menu.** In the Result section, a game row's actions (the ones it has today) move into a vertical three-dot button that opens a dropdown menu, one item per action, each with an **icon and a label**. A row where the viewer has no action shows no button.
3. **Collapsed Result section of an `ONGOING` session.** While collapsed, the scoreboard stays but lists **only players who have at least one record**; players with none are hidden. Expanded, nothing changes (every player, as today). The empty-state hint rule of CLIENT-GL-38 (shown also while collapsed) stays.
4. **Result section of a `SCHEDULED` session has no scoreboard anywhere**: not in the section, not in the record dialog, even for a ranked game that has a score (a session that has not started counts nothing). Only the scoreboard is hidden; entering a score before the start is not changed here.
5. **Composer scroll.** When the session comment composer gets focus and sits in the lower half of the dialog, and the thread has enough comments to scroll, the dialog scrolls so the composer ends up near the middle. Nothing happens when there is nothing to scroll or the composer is already in the upper half. Check the virtual keyboard on a phone at pickup (it shrinks the viewport).

**Out of scope:** any server change; a scoreboard setting; blocking a score before the start (see item 4); collapsing runs of user comments.

**Tests:** Vitest for the run grouping (two or more, a new comment joining, the count, scroll collapsing it), the row menu (items, icons, labels, no button without an action), the collapsed ONGOING scoreboard rows versus expanded, no scoreboard for `SCHEDULED` in the section and the dialog, and the composer scroll rule; a mutation check on each; scoped Playwright with MSW for the thread and the menu; update `client/docs/E2E_OVERVIEW.md`; visual baselines: the Result section, the thread and the row menu change, so derive the expected set at pickup (BASELINE-UPDATE rule). en and vi copy for every new string.

## Scope changes (owner, 2026-12-10)

Answers at pickup: the collapsed-run label is the newest comment plus the collapsed count, e.g. "X has joined the session (+3)" (item 1); a run that is expanded stays expanded when a new system comment joins it (item 1); item 3 with no record shows no scoreboard, only the CLIENT-GL-38 empty hint; item 4 hides the scoreboard only (the record dialog too); the virtual-keyboard check of item 5 is not run on a real phone here.

Added (6 to 8 are new items; the heights are decided after the current values are told):

6. **Taller post and session modals.** Raise the fixed height of the post (comment) modal and the session detail modal. Current value: `fixedHeightVh={72}` on both (`CommentSection.tsx`, `SessionDetailModal.tsx`; shared default 60). The new value is the owner's decision after reading the current one.
7. **Wider modals on mid viewports.** From a 768 px to a 1280 px viewport the session modal and the post modal are 10% wider (current `max-w-[35rem]` = 560 px, so 616 px = 38.5rem). Below 768 and above 1280: unchanged.
8. **Session detail layout.**
   - Header: the location is a second line under the status + timestamp line.
   - Information section: the full (uncollapsed) detail layout is dropped. Collapsed shows nothing (not the summary). Expanded shows the summary data (what the collapsed state shows today).
   - Default: expanded while the viewer is not `JOINED`, collapsed otherwise.

Decisions on items 6 to 8 (owner, 2026-12-10): item 6 height is **80** (`fixedHeightVh={80}`) for the post modal and the session detail modal; item 7 range is 768 px to 1280 px inclusive; item 8 applies to the read-only information section only, the host's editable sections of a `PREPARING` session are unchanged; every viewer who is not `JOINED` (host, left, logged out) starts expanded, only `JOINED` starts collapsed.

Plan decisions (owner, 2026-12-10): a ranked row's three-dot button carries a small amber dot while the game does not count yet; the header's location line (second line) carries the "Get directions" link and the address as a tooltip; a session with no location shows "Location pending" / "Địa điểm chưa xác định" (`detail.locationPending`); the composer scroll skips the focus the modal gives the composer on open. **Delta:** the collapsed run's `(+N)` counts the comments hidden behind the label, the newest one excluded (a run of 4 reads "(+3)"), unlike the filing text's "newest included".

## Scope changes, second round (owner, 2026-12-10)

9. **Proposal dialog as wide as the record dialog.** The propose-ranked dialog gets the record dialog's width; a double game shows its two players on two rows, as the record dialog does.
10. **Result row centered.** In the Result section a record row's `players - score - score - players` block is not centered because the row action takes a column on the right. Count the action as part of the right side, so the players' block is centered in the row.
11. **Replies in one block.** In a comment's thread all replies combine into one block; the reply avatar and the reply composer align vertically with the replies block.

12. **Replies from one person combine (owner, 2026-12-10).** In a comment's replies (displayed newest first), consecutive replies from the same user form one group with a single avatar. Each line of the group has its own `username · timestamp · heart` header over its text. Replies of the user written within 30 seconds of the first of them (the line's head) share one header: their texts are stacked under it, oldest first. The line's heart is the head reply's own like (the later replies of the line have no heart, so a burst cannot inflate likes); the head is the first reply written. A reply of the caller inside a merged line keeps its own delete in a small options button on its text line. Replies only; top-level comments are not grouped. Shared `CommentItem`, so post comments are affected too.

## Implementation summary (2026-12-10)

Client only, no API change. Items 1 to 13 (the first five are the filed collector; 6 to 12 were added at pickup; 13 is the last change asked for).

**What was built (as approved; one divergence, below)**
1. `systemRuns.ts` `groupSystemRuns` groups two or more consecutive `SESSION_SYSTEM` comments into a run (label: the newest by `createdAt`, plus `(+N)`, N = the comments behind it, the newest excluded; key: the oldest comment's id). `SessionCommentSection` keeps the opened runs; a `scroll` event of the `[data-thread-scroll]` body collapses them, except in the 300 ms after the click.
2. `RowActionsMenu` + `rowActions.tsx`: a vertical three-dot button with one item per action (icon and label), no button without an action; an amber dot on the button while a ranked game does not count yet. `RankedRowActions`, `ProposeRankedAction` (the unlabelled form) and the copy-id item feed it; the dialogs and the details popover stay mounted outside the menu. `CopyRecordIdButton` is deleted.
3. `SessionResultSection`: collapsed `ONGOING` (`recordedPlayersOnlyWhenCollapsed`) lists only players with a counted game; none left means no scoreboard, only the CLIENT-GL-38 hint.
4. `hideScoreboard` (`SCHEDULED`) in the section; `!rankedOnly` in `SessionResultDialog`.
5. `composerScroll.ts` `composerScrollDelta` + `onFocusCapture` on the composer wrapper; the focus the modal gives the composer on open is skipped.
6. 7. `fixedHeightVh` 72 to 80 on the session and post modals and the record dialog; `max-w-[35rem] md:max-w-[38.5rem] min-[1281px]:max-w-[35rem]` (the record and proposal dialogs the same minus 6 px).
8. Header: a location line (pin, name, "Get directions", address as tooltip, `detail.locationPending`); `InformationSection` shows nothing collapsed, the summary open, starts open unless `callerParticipation` is `JOINED`; the expanded label/value layout is deleted; the host's editable sections are unchanged.
9. `ProposeRankedDialog` as wide as the record dialog, a double game's players stacked.
10. `RecordCard`: three columns only; the action sits inside the right side's cell.
11. `CommentItem`: the open reply box and the replies are one block (no border, padding or gap between replies, a gap only under the composer).
12. `shared/lib/groupReplies.ts` + `CommentItem` (`followUps`, `hideAvatar`): consecutive replies of one user share an avatar; replies within 30 s of the first of a burst share one header, the head's like counts, later replies of the caller keep a delete in a small menu. Shared component: post comments too.
13. A map pin on the header's location line, no gap between the status line and it.
Also: the disabled "Edit" item is gone from the comment menu (no edit API exists: `PostController` and `SessionController` have no comment update).

**Divergence from the approved design:** the row menu was planned on the Radix `DropdownMenu`; its non-modal form and the dialogs' focus trap fought each other, so it is built on the app's `Popover` (which portals into the dialog). It has Tab and Escape, no arrow-key navigation. (The first test hang that pointed at the dropdown was in fact my own test helper calling itself; the Popover is kept because it is the repo's proven pattern for a menu inside a dialog.)

**Tests:** new `systemRuns.test.ts` (5), `composerScroll.test.ts` (3), `groupReplies.test.ts` (5), `CommentItemReplies.test.tsx` (6), plus cases in `SessionCommentSection` (runs 6, composer scroll 4), `SessionResultSection` (4), `SessionResultDialogRanked` (1), `SessionDetailModal` (3); `RankedRowActions`, `ProposeRankedAction`, `MatchesPage`, `CommentItem` and the old `SessionResultSection`/`SessionDetailModal` tests updated for the menu, the header and the Information default. Vitest: the full `src/features/session`, `src/shared/components`, `src/shared/lib` run had 12 failures, all in tests changed by this ticket and fixed; the edited and new files then ran green (one failure in my own new scoreboard test, fixed). Mutation check: 15 mutations of the key behaviours, 14 killed; 1 equivalent ("Information shows the summary while collapsed": the section passes no summary any more). One mutation (composer auto-focus) first survived a weak test, which was rewritten and then killed.

**E2E:** affected specs run, `--workers=1`: `session-ranked-games`, `session-results` (3 passed after moving their clicks into the row menu); `matches-journey`, `session-thread-tags`, `session-form-layout`, `session-visibility`, `session-share`, `post-community`, `post-tags`, `post-errors`, `post-deep-link`: 36 passed, 1 failed (`post-tags.spec.ts:139`, Escape over an unsent comment closes without asking). It fails intermittently with `CommentItem.tsx` and `CommentSection.tsx` put back to their committed versions too, so it is not from those two files; filed as **HF-30**. Full e2e: CI. `E2E_OVERVIEW.md` updated (the ranked-games and results steps). Not run: a clean `master` run of the flaky spec.

**Visual-regression expectation:** baselines `session-detail-*` (all states, 3 widths), `session-results-section-*`, `session-results-dialog-*` and `post-modal-*` change (taller and wider modals, the header, the Information default, the row menu, the replies block), plus any other visual spec opening the session detail or post modal (to confirm in `client-visual`); recorded in `BASELINE-UPDATE-4`; every other baseline must come back byte-identical. Not rendered here, so neither passed nor failed.

**UI review:** done by the owner in the browser on 2026-12-10 ("UI review ok"), after the replies-block and reply-grouping changes. **Not done:** the virtual-keyboard check of item 5 on a phone, the real backend (no API change, so MSW only), and Storybook stories for the new states (runs block, row menu, replies block, header location line).

**Consumer census:** `CommentItem` (shared): importers `CommentSection`, `SessionCommentSection`, season thread (`SessionSeasonArea`/season comments) and the public post page: compatible, new props optional. `RecordCard`: only `SessionResultSection`. `ProposeRankedAction` / `RankedRowActions`: `SessionResultSection` and `SessionResultDialog` (labelled form unchanged). `PopoverAnchor` is a new export.
