# CLIENT-GROUP-FUND-1 · Group fund: the Fund tab and the Settings section

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B29 (group-impl)
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). Design: [`GROUP_FUND_DESIGN.md`](../../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md).

A `fund` tab in `GroupTabs` (new `GroupTabKey`): **every member sees it when the fund is enabled; when it is disabled only an owner or admin sees it**, with a "currently disabled" note and a button that goes to the Settings tab's fund section; a member never sees a disabled fund. A Settings section "Group fund": the on/off switch (owner or admin; **a confirmation when turning it off**), the Treasurer picker (owner only, members of the group, shown on the first enable and as "Change Treasurer" after, with a confirmation that says open tasks move to the new person), and the opening balance field on the first enable. The tab shows the fund's state and balance (the tasks are CLIENT-GROUP-FUND-2). Hand-mirrored types for the state response; en and vi copy for every new string and an `errors:codes` entry for every `GROUP_FUND_*` code B29 returns (I18N-4 census row if a form shows a raw server error); the shared `EmptyHint` rule for empty states.

**Out of scope:** the task dialogs and lists (CLIENT-GROUP-FUND-2), notifications and the leave and remove error copy (CLIENT-GROUP-FUND-3), money formatting beyond VND.

**Tests:** Vitest for the tab visibility rule per role and per fund state, the settings section (switch confirmation, Treasurer picker rules) and the hooks; mutation check on the visibility rule; scoped Playwright with MSW; update `client/docs/E2E_OVERVIEW.md`; Storybook stories; visual baselines: derive the expected set at pickup (the BASELINE-UPDATE rule).
