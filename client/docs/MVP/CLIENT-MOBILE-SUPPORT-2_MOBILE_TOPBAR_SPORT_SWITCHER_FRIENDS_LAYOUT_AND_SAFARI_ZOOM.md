# CLIENT-MOBILE-SUPPORT-2 · Mobile: TopBar sport switcher, Friends layout and Safari input zoom

**Status:** `DONE` (2026-12-07)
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

## Implementation summary (2026-12-07)

Status `DONE`. Client only; no server, realm or contract change. Below `md` (768px, CLIENT-MOBILE-SUPPORT-1 has not moved it):

**Built:**
- **Safari zoom:** `maximum-scale=1` in the viewport meta of `client/index.html`. Pinch-zoom is off for everyone (owner's choice; the 16px-on-touch alternative stays open). The Keycloak login pages have their own HTML and are not changed.
- **Sport dropdown:** `SportSwitcher` hides its pill row below `md` when it is inside the shell and portals `SportDropdown` (icon-only, `h-8`, `aria-label` "Choose sport", a checkable menu naming every sport, muted deactivated sports that run `onInactiveSelect`, "Add sport" with its checking and disabled states) into an empty slot to the right of the brand name in `TopBar`. `AppShell` owns the slot node and offers it through `topBarSportSlot` (a context). The active sport and callbacks stay each page's own (`homeFeedStore`, `groupsPageStore`); nothing moved into a global store. Outside the shell (stories, tests) there is no slot and the pills show as before. All four pages that use `SportSwitcher` (Home, Groups, Profile, Matches) get it, including the Profile and Matches pages, which the ticket did not name (owner's assumption 2, 2026-12-07).
- **Friends:** `FriendPicker` (a full-width button showing the selected friend or "Select a friend", opening a popover with the unchanged `FriendRail`: search box, all sections, add mode; it does not take focus on open, and the page closes it when a person is picked). `FriendRail` got a `className` prop. The wide rail is `max-md:hidden`. Below `md` the Achievements section of `FriendProfilePanel` and the right rail (Upcoming, Leaderboard) are hidden, the panel stack is a viewport-height column (profile at most 40% and scrolling, the chat takes the rest) so the composer is at the bottom of the screen, and the row-to-column switch of the page moved from `sm` to `md`.
- **i18n:** `sharedComponents:sportSwitcher.mobileLabel`, `friends:picker.label` and `friends:picker.placeholder`, en and vi.

**Tests:** `SportDropdown.test.tsx` (slot portal, no slot no dropdown, hide class, choose, inactive, add and disabled), `FriendPicker.test.tsx`, `viewportMeta.test.ts`; stories `SportDropdown.stories.tsx` and `FriendPicker.stories.tsx`; e2e `e2e/flows/mobile-support-2.spec.ts` at 375px (sport dropdown filters Home; the picker, profile, hidden extras and composer inside the screen). Two existing specs that clicked the pill at 320/375px were updated (`home-feed-journey` Join-a-match popover: the page already opens on the first sport; `session-form-layout`: uses the dropdown below 768). Mutation check: 8 mutants (slot portal, hide class, choose, inactive select, disabled add, viewport meta, picker placeholder) all killed after one weak test and one bad mutation were fixed; the Friends `max-md` hides are proven by the e2e only. `tsc`, `eslint`, the friends and shared Vitest folders (81 files, 804 tests) and the affected Playwright specs (`a11y`, `friends-journey`, `home-feed-journey`, `session-form-layout`, `mobile-support-2`) passed. The full `e2e` project was **not** run locally (the diff touches `src/shared/**`; `client-ci` runs it on the PR).

**Not verified:** the real iOS Safari zoom and the on-screen keyboard with the pinned composer (need a real phone; for a phone on the LAN the Keycloak URL, the realm redirect URI and the server's issuer URI must use the PC's LAN address); the visual baselines.

**Visual-regression expectation:** every `*-375` baseline of a page with the sport pill row (`home-feed-*-375`, `groups-*-375`, `profile-*-375` including `profile-settings-*`, the matches and session baselines taken at 375 with the pill row) loses the row and gains the icon beside the title; `768` and `1280` do not change. No Friends baseline exists. Recorded in BASELINE-UPDATE-2.
