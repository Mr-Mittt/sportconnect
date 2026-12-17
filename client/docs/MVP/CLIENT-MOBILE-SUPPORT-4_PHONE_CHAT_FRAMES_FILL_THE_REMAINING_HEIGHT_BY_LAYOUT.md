# CLIENT-MOBILE-SUPPORT-4 · Phone chat frames take the remaining height by layout, not by fixed rem offsets

**Status:** `TODO`
**Type:** Enhancement (Architecture) · **Depends on:** [CLIENT-MOBILE-SUPPORT-3](CLIENT-MOBILE-SUPPORT-3_SMALL_SCREEN_HEADERS_TAB_ROWS_AND_PROFILE_IN_THE_ACCOUNT_MENU.md) closing (it owns the group Chat tab frame this replaces)
**Filed:** 2026-12-17, from the owner's iPhone/Safari bug report on the group Chat tab (frame overlapping the tabs, the page stuck at the previous tab's scroll, endless page scroll while the composer is focused). The interim fix on `fix/group-chat-mobile-layout` sizes the phone frame with `calc(100dvh - 10rem)` and the Friends page already uses `calc(100dvh - 14rem)` (CLIENT-MOBILE-SUPPORT-2). Both numbers are by-eye allowances for the top bar, nav, picker/tabs and padding, not measured, so a taller header pushes the composer below the fold.

## What

Below `md`, the Friends chat (`FriendsPage.tsx`, content column `h-[calc(100dvh-14rem)]`) and the group Chat tab (`GroupsPage.tsx`, card `max-md:h-[calc(100dvh-10rem)]`) stop subtracting a guessed rem offset from `100dvh`. The page shell becomes a flex column that is `100dvh` tall, with the page content as a `flex-1 min-h-0` child, and the chat frame takes whatever is left. The browser then gives the exact height whatever the header, picker, tabs and padding add up to, with no measuring and no per-page number.

Who: a normal user on a phone (Safari and Chrome), on `/friends` and on a group's Chat tab. Entry point: opening either screen; changing group or friend; the on-screen keyboard opening and closing; rotating the phone.

## Scope

- `AppShell` (the pinned `TopBar` + `NavTabs` block, sticky below `md` only while the screen is at least 32 rem tall) and the page wrappers of the two screens, so the remaining height reaches the chat frame as a flex child.
- Remove the `14rem` and `10rem` offsets; keep a minimum frame height so a very short screen (a phone on its side) scrolls the page instead of trapping the composer (today's `min-h-112` / `CHAT_BOX_MIN_HEIGHT_REM` behaviour).
- Keep the Friends rule that the profile panel keeps at most 40% and scrolls, and the chat takes the rest.

## Edge cases

- Phone on its side / very short screen: header unpinned, frame at its minimum, the page scrolls and the composer stays reachable.
- On-screen keyboard (iOS Safari): the frame follows the visible viewport (`dvh`); the page must not scroll without end while the composer is focused, nor keep the previous tab's scroll offset on opening Chat.
- A notice or error banner above the page content (height changes): the chat shrinks to fit, no overflow.
- Switching between group tabs, groups or friends keeps the frame stable (no flash of a wrong height).

## Out of scope

- `md` and wider: the Friends card (`md:h-[calc(100dvh-10.5rem)]`) and the group Chat tab's measured height + body scroll lock stay as they are; a layout-driven version of those is a separate decision.
- Other tabs and pages (Members, Posts, Settings), the right rail, and the chat components themselves.

## Tests

- Playwright at 375 px (and one short viewport, e.g. 375x420) for `/friends` and the group Chat tab: the composer is inside the viewport with no page scroll, the frame bottom meets the viewport bottom, and Chat opened after scrolling another tab starts with the page at the top.
- The on-screen keyboard case is not provable in Playwright: real iPhone check by the owner.
- `AppShell` is shared (`src/app`), so this ticket runs the full `e2e` project, not a subset.
- Visual baselines: list the expected changes in [BASELINE-UPDATE-8](BASELINE-UPDATE-8_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md) (Friends and group Chat at 375 px); do not regenerate them in this ticket.
