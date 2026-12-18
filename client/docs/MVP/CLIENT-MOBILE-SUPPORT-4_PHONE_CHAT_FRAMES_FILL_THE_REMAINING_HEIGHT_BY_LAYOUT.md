# CLIENT-MOBILE-SUPPORT-4 · Phone chat as a dialog that follows the visible screen

**Status:** `TODO` (built on `fix/group-chat-mobile-layout`; close it after the owner checks it on a real iPhone)
**Type:** Bug Fix / Enhancement · **Depends on:** [CLIENT-MOBILE-SUPPORT-3](CLIENT-MOBILE-SUPPORT-3_SMALL_SCREEN_HEADERS_TAB_ROWS_AND_PROFILE_IN_THE_ACCOUNT_MENU.md) closing (it owns the group Chat tab frame this replaces)
**Filed:** 2026-12-17, from the owner's iPhone/Safari bug report on the group Chat tab (frame overlapping the tabs, the page stuck at the previous tab's scroll, endless page scroll while the composer is focused).

## What was decided

The first idea (a `100dvh` flex-column page shell, so the chat frame takes the remaining height) was tried in two page-scroll variants and dropped: on iOS Safari the on-screen keyboard covers the page without resizing the layout viewport (`innerHeight` and `dvh` do not change), so a frame sized by layout still ends under the keyboard and Safari scrolls the page to reach the focused field and does not undo it on Done. The page-scroll variant (composer `sticky` at the bottom) is kept as a git stash `REFERENCE: Variant A` for reference; locking page scroll was tried and was worse.

Chosen: below `md` the chat is a **dialog** (`PhoneChatSheet`, built on the app's `Dialog`: focus trap, Escape, page-scroll lock, close button) sized from `window.visualViewport` (height and offset), so the composer stays right above the keyboard and nothing above it needs measuring.

- Group Chat tab: opening the tab opens the dialog (title: group name); closing it returns to the Posts tab.
- Friends: a button "Open chat" under the profile opens it (title: the friend); picking another friend closes it. The fixed `calc(100dvh - 14rem)` / `calc(100dvh - 10rem)` offsets are gone.
- `md` and wider: unchanged (measured height + body scroll lock for the group tab, inline chat for Friends).
- Related: the group tab row centers the active tab when it can scroll that far (`useScrollSelectedIntoView(..., 'center')`).

## Out of scope

Other tabs, the right rail, the chat components themselves, `md` and wider.

## Tests

- Scoped Vitest: the Friends and Groups pages, `useScrollSelectedIntoView` (including the new centering case). jsdom counts as desktop, so the phone dialog path has no unit test yet.
- The keyboard behaviour is not provable in Playwright: real iPhone check by the owner.
- `src/shared` changed, so the full `e2e` project runs in CI. Expected baseline changes (Friends at 375 px: "Open chat" button instead of the chat frame; group Chat tab at 375 px: dialog) go in [BASELINE-UPDATE-8](BASELINE-UPDATE-8_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md); not regenerated here.
