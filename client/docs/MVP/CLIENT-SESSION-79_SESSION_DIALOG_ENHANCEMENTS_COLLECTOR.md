# CLIENT-SESSION-79 · Session dialog enhancements (collector)

**Status:** `TODO`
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
