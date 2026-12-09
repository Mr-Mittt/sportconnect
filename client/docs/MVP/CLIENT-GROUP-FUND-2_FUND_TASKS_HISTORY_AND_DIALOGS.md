# CLIENT-GROUP-FUND-2 · Group fund: tasks, history and dialogs

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B30 (group-impl), CLIENT-GROUP-FUND-1
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). Design: [`GROUP_FUND_DESIGN.md`](../../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md).

The Fund tab's content for an enabled fund: the balance and the **history** (verified entries, every member, paged, shows who, amount, message and date; a verified decline is marked "no money"); the Treasurer's dialogs (create an InFlow: a member multi-select that can include themself, amount, optional message, deadline prefilled with the end of the current month; record an expense with a required message); the member's request dialog (amount, optional message, deadline; the assignee is the Treasurer and is shown, not chosen); two collapsible sections **"Your tasks"** (I am the assignee: mark done, decline, with an optional message) and **"Your requests"** (I am the author: edit while open, remind, cancel with an optional message, verify after done or declined with a message, reject), each with a status filter (open and done by default). Actions in a three-dot row menu with icon and label, like CLIENT-SESSION-79. Disabled fund: nothing here (the tab shows the note, CLIENT-GROUP-FUND-1). en and vi copy for every string and for every `GROUP_FUND_*` code B30 returns; hand-mirrored task, kind and action enums (CLIENT-NOTIF-4).

**Out of scope:** notifications (CLIENT-GROUP-FUND-3), receipts, export, split options, an owner-wide view of other people's tasks (a task is visible only to its author and assignee).

**Tests:** Vitest for each dialog's validation (amount range, required expense message, the Treasurer in the InFlow list) and each row's actions per role and status; a Playwright flow with MSW for a full cycle (request, done, verify) and the filters; mutation checks; update `client/docs/E2E_OVERVIEW.md`; visual baselines derived at pickup.
