# CLIENT-MOBILE-SUPPORT-2 · Mobile: TopBar sport switcher, Friends layout and Safari input zoom

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** CLIENT-MOBILE-SUPPORT-1 (its pickup decides the target widths; until then "mobile" means below the `md` breakpoint, 768px)
**Filed:** 2026-12-07, owner, from using the app on a phone: Safari zooms in when an input gets focus, the sport pill row takes space, and the Friends page is too crowded. Filed as its own ticket because these are features with design decisions, not collector rows; CLIENT-MOBILE-SUPPORT-1 carries a pointer to it.

Below `md`, three things change; desktop stays as it is.

1. **Safari input zoom.** iOS zooms in on any input whose font is below 16px (ours are 14px). The owner chose to keep 14px and stop the zoom by adding `maximum-scale=1` to the viewport meta in `index.html`. **Trade-off to state at pickup:** this also disables pinch-zoom for everyone, which conflicts with the accessibility baseline in `client/CLAUDE.md`; the alternative, 16px inputs on touch widths only, stays open if the owner wants to revisit it. Verify on a real iOS Safari, not only an emulator.
2. **Sport switcher.** The sport-pill row on Home and Groups is removed. An icon-only dropdown sits at the right of the app title in the TopBar and drives the same per-page stores (`homeFeedStore`, `groupsPageStore`), so each page keeps its own active sport (CLAUDE.md, 2026-07-25). The trigger has an `aria-label`, is 32px high, shows the active sport's icon, and the list names each sport (a sport is never shown by colour alone).
3. **Friends page.** The friend rail (requests and the friends sections) becomes one dropdown with a search box inside, listing all sections. The profile panel hides Achievements, Upcoming and Leaderboard. The chat composer is pinned to the bottom of the screen and stays visible when the on-screen keyboard opens.

Edge cases: no search result uses `EmptyHint`; a pending request shows in the dropdown as it does in the rail today; the pinned composer must not cover the last message; a deactivated or unavailable friend behaves as in FRIEND-1. No server change, no new error code, no client-mirrored enum. New en and vi strings for the dropdown labels and the search placeholder (client ticket rule).

**Out of scope:** the native app, desktop layouts, the other CLIENT-MOBILE-SUPPORT-1 points (padding, group tabs, NavTabs scroll), changing the friend chat itself.

**Tests:** component tests and Storybook stories for the new dropdowns' states (closed, open, searching, empty, selected); an e2e check at 375px for each of the three changes; the visual baselines that change are listed in the open `BASELINE-UPDATE-<n>` ticket; keyboard and screen-reader pass for the icon-only trigger.
