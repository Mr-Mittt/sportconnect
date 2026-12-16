# CLIENT-MOBILE-SUPPORT-3 · Small-screen headers, tab rows and a Profile item in the Account menu

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** none (CLIENT-MEDIA-1 and CLIENT-MEDIA-2, which gave the profile and group headers their current layout, are merged and released)
**Filed:** 2026-12-16, from the owner's check of the released app (box 0.4.0, server 0.8.0, client 0.7.0) on a small screen right after the media release. It folds in the open point 2 of [CLIENT-MOBILE-SUPPORT-1](CLIENT-MOBILE-SUPPORT-1_MOBILE_VIEWPORT_SUPPORT.md) (group tabs as a horizontal row), drops its point 3 (the main navigator "looks good now", owner, 2026-12-16) and asks for a recheck of its point 1.

## What this ticket is

The profile and group headers, and the rows of pills and tabs above and below them, take too much of a small screen. **"Small screen" means below `md` (under 768 px)**, the same breakpoint as the `AppShell` padding and the centered dialogs (owner, 2026-12-16); from `md` up nothing changes except the Account menu item. Users: every signed-in user; the group points are visible to every member.

**Below `md`:**
1. **Header avatars are 40×40** in `ProfileHeader` and `GroupCoverBanner` (120 px today, overlapping the cover). How far the avatar overlaps the cover at the new size is decided at pickup.
2. **The info block moves under the avatar**: the profile's name, `@username` and location, the group's name, members and place.
3. **Profile: the "Edit profile" button shows its icon only.** It keeps its accessible name (`aria-label`, the existing en/vi text), so no new string.
4. **The group pills are on one line and scroll horizontally** (no wrapping); the selected pill is scrolled into view.
5. **The group tabs and the profile tabs are on one line and scroll horizontally**, every tab with its icon and label (decided 2026-12-16; this replaces point 2 of CLIENT-MOBILE-SUPPORT-1, where only the selected tab had a label); the selected tab is scrolled into view.
6. **Gaps:** between the group pills and the group cover `mb-4` becomes `mb-1` (`GroupsPage`); the banner's own `mb-3.5` becomes `mb-1` (`GroupCoverBanner`).
7. **The right rail is hidden on the group Chat tab** (it holds the "Next session" section, the Upcoming sessions card and the leaderboard card). The other group tabs keep their right rail.
7b. **The chat frame fills the viewport height and the page does not scroll.** The frame's height is the viewport height minus what sits above it (the TopBar, the main nav, the group pills, the header and the tabs), measured in `dvh` so the browser's address bar and on-screen keyboard do not push it out of the screen. The message list scrolls inside the frame and the composer stays at the bottom. CLIENT-MOBILE-SUPPORT-2 already pinned the Friends chat composer to the bottom, so the same approach is reused (check it at pickup). If the screen is too short for the chrome (a phone in landscape), the frame keeps a minimum height and the page scrolls as a fallback.
8. **Recheck at pickup** the points CLIENT-MOBILE-SUPPORT-1 recorded as done early: `px-1` on the `AppShell` root below `md`, no `py-4` on `<main>`, dialogs centered below `md`.

**On every viewport:**
9. **The Account dropdown (the TopBar avatar menu) gets a "Profile" item** that opens `/profile`, reachable by keyboard, with en and vi text (reuse the existing "Profile" nav string if the namespace allows). Its place in the menu is decided at pickup.

**Edge cases:** a selected pill or tab that is out of view when the page loads (it is scrolled into view); a long list of groups or tabs (it scrolls, never wraps and never makes the page scroll sideways); exactly 767 and 768 px (below `md` changes, from `md` nothing does); a very short screen in landscape (the minimum-height fallback of 7b); the on-screen keyboard open on the Chat tab (the composer stays visible and the frame shrinks instead of the page scrolling); an empty or loading chat (the frame keeps the same height); a deactivated user has no session, so the Profile item needs nothing new. No new endpoint, no notification, no mirrored enum, no cross-domain concept. i18n: the one new string is the Profile menu item (en and vi in the same ticket); no form shows a server error, so no I18N-4 census row.

**Out of scope:** the desktop layout (from `md` up) apart from the menu item; the native app; the `NavTabs` margin and padding (dropped); the items of CLIENT-MOBILE-SUPPORT-2; any new collected mobile point (it goes to CLIENT-MOBILE-SUPPORT-1).

**Tests (at pickup):** e2e at 375 px: the header avatars measure 40×40, "Edit profile" has an accessible name and no visible text, the pill row and both tab rows stay on one line and scroll (and the selected one is visible), the Chat tab has no right rail while the other tabs keep it, on the Chat tab `document.scrollHeight` equals the viewport height (no page scroll), the message list scrolls and the composer is in view, and no other page scrolls sideways; at 768 px and 1280 px the layout is unchanged; the Profile item opens `/profile` at 375 and 1280 by mouse and by keyboard. Component tests for the changed pieces, a Storybook story per narrow state. The baselines that change (the `groups-*` and `profile-*` shots at 375, `group-statistics`, `group-leaderboard`, and any spec that opens the Account menu) are added to the open `BASELINE-UPDATE-7` table when the ticket is built.
