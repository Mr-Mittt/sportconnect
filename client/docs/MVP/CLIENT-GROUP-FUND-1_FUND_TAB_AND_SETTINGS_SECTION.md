# CLIENT-GROUP-FUND-1 · Group fund: the Fund tab and the Settings section

**Status:** `DONE` (2026-12-11)
**Type:** New Feature
**Depends on:** B29 (group-impl)
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). Design: [`GROUP_FUND_DESIGN.md`](../../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md).

A `fund` tab in `GroupTabs` (new `GroupTabKey`): **every member sees it when the fund is enabled; when it is disabled only an owner or admin sees it**, with a "currently disabled" note and a button that goes to the Settings tab's fund section; a member never sees a disabled fund. A Settings section "Group fund": the on/off switch (owner or admin; **a confirmation when turning it off**), the Treasurer picker (owner or admin, members of the group, shown on the first enable and as "Change Treasurer" after, with a confirmation that says open tasks move to the new person), and the opening balance field on the first enable. The tab shows the fund's state and balance (the tasks are CLIENT-GROUP-FUND-2). Hand-mirrored types for the state response; en and vi copy for every new string and an `errors:codes` entry for every `GROUP_FUND_*` code B29 returns (I18N-4 census row if a form shows a raw server error); the shared `EmptyHint` rule for empty states.

**Out of scope:** the task dialogs and lists (CLIENT-GROUP-FUND-2), notifications and the leave and remove error copy (CLIENT-GROUP-FUND-3), money formatting beyond VND.

**Tests:** Vitest for the tab visibility rule per role and per fund state, the settings section (switch confirmation, Treasurer picker rules) and the hooks; mutation check on the visibility rule; scoped Playwright with MSW; update `client/docs/E2E_OVERVIEW.md`; Storybook stories; visual baselines: derive the expected set at pickup (the BASELINE-UPDATE rule).

**Scope clarifications (2026-12-11, owner, at pickup):** (1) The Treasurer picker lists **every member from the already-loaded members query** (`useGroupMembers`, one page of 100), split into "Group administrators" (owner first) and "Members", **the current user included and marked "(you)"** (a member may be Treasurer themself); a search box filters that list **on the client only**, no new server call. 100 covers every group today (DEFAULT 50, STANDARD 100, PREMIUM 500 members, and nothing changes a group's type yet); the cap is noted in the hook and server-side search is filed as CLIENT-GROUP-FUND-4. (2) The opening balance is a number field with a thousands-separated display and a **"₫" suffix only**: no "VND" text, no currency setting, the response's `currency` is ignored.

**Delta from B29 (2026-12-10):** the state response is `GET /api/groups/{groupId}/fund` with `{setUp, enabled, treasurerId, treasurerName, currency, openingBalance, balance, ownerOrAdmin, treasurer}` (the last two are the caller's own flags; Jackson names them `ownerOrAdmin` and `treasurer`, not `isTreasurer`). While the fund is **disabled** a plain member gets only `setUp`, `enabled: false` and `treasurer` (no Treasurer, no balance, no currency): the visibility rule can rest on that. `setUp = false` means the first enable is still to come (owner or admin, `treasurerId` required, `openingBalance` optional, 0 to 10^12); later switches are `PUT /fund {enabled}` (owner or admin) and a Treasurer change is `PUT /fund/treasurer {treasurerId}` (owner or admin). Codes this screen can show: `GROUP_ADMIN_REQUIRED`, `GROUP_MEMBER_REQUIRED`, `GROUP_NOT_FOUND`, `GROUP_MEMBER_NOT_FOUND` (the picked Treasurer is not an active member), `GROUP_FUND_TREASURER_REQUIRED` (400), `GROUP_FUND_NOT_SET_UP` (409).

## Implementation summary (2026-12-11, after the owner's UI review)

**Built** (`client/src/features/groups/fund/`): `types.ts`, `queryKeys.ts`, `hooks.ts`, `fundTabVisible.ts` (the one visibility rule), `openingBalance.ts`, `useGroupFundSetting.ts`, and `components/{TreasurerPicker,GroupFundSection,GroupFundTab}`. Wired into `GroupTabs` (`fund` key, `showFund`), `GroupSettingsTab` (collapsible "Group fund" section opened by a one-shot `fundFocus`), `groupsPageStore` and `GroupsPage`. en/vi copy, `errors:codes` for `GROUP_FUND_TREASURER_REQUIRED` and `GROUP_FUND_NOT_SET_UP`, I18N-4 census row, stories, MSW fund handlers.

**Owner's review changes:** the Treasurer picker is a dropdown with a typed search (word-start, accent-insensitive, Enter picks the first match, list drawn in the flow so a dialog does not cut it); the current Treasurer is left out of the Change Treasurer list, which shows "Current Treasurer: {name}"; every `ChoiceDialog` confirmation (and the change dialog) opens centered in the viewport; the balance is one line.

**Server follow-up found in the review (B29/B31 files, same branch):** the new Treasurer is notified (`group.fund.treasurer.assigned`: first enable, or a change that moved no task; never to the actor; a change that moved tasks keeps `transferred`), and the switch and Treasurer change write `GROUP_FUND_ON/OFF/TREASURER_CHANGED` group posts. Client en/vi texts for the three post codes are in `enums:systemEntries`. The notification text is added to CLIENT-GROUP-FUND-3.

**Tests:** `src/features/groups` + `src/app` + `src/shared/lib`: 145 files, 1565 tests green; `tsc -b` and eslint clean. Client mutation check 10 of 10 killed; server mutation check 6 of 6 killed (`GroupFundServiceImplSpec`); `GroupFundIntegrationTest`, `GroupFundTaskOutboxIntegrationTest` and `GroupEventsConsumerIntegrationTest` green.

**E2E:** `group-fund.spec.ts` (2 tests) green; full `e2e` project once with `--workers=2` (shared infrastructure touched): 308 of 310; `locale.spec.ts:187` (both runs) and `post-tags.spec.ts:139` failed under load and passed when rerun alone with `--workers=1`; none is touched by this ticket.

**Visual-regression expectation:** 24 images (group views of `app-groups`, `group-statistics`, `group-leaderboard` at 375/768/1280: the Fund tab, and the "Group fund" section in the two Settings images) in `BASELINE-UPDATE-5`; the centered confirmation changes no image (no visual spec opens one). Not run (policy).

**Not run:** the full `:server:test`, a browser walk against the real backend, two real instances, the visual project.
