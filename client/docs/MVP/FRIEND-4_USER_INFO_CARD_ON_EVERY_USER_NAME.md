# FRIEND-4 · User info card on every user name

**Status:** `TODO`
**Type:** New Feature · **Depends on:** U36 (user module)
**Filed:** 2026-12-21, owner request: wherever a user's name shows, it should open a small profile card with friend actions.

A shared `<UserName>` component replaces the plain name text wherever a user is shown: post author and @tags, comment and reply authors, session thread, players and participants, group members, notifications, leaderboard. It renders a link-styled name. Hovering it for 3 seconds or clicking it opens a small popover at the pointer (a click opens it at once and does not navigate; a tap opens it on touch devices).

The card shows the cover, avatar, full name, @username, bio and sport pills (all from `UserInfoResponse` via the existing `useUserInfo`) and one action area driven by U36's relationship: NONE → "Add friend"; PENDING_SENT → "Cancel request"; PENDING_RECEIVED → "Accept" and "Decline"; FRIENDS → "Chat" (opens the existing 1:1 chat, as on /friends). The actions reuse the existing friend hooks (send, accept, decline, cancel) and invalidate the relationship and friends caches, so FRIEND-3's "chat not ready after accept" case is covered here.

The caller's own name opens the card with no actions. A deactivated user's card shows the real name and no actions (display rule); a deactivated caller cannot reach it (the access gate). Errors use the existing `friendErrors` coded copy.

Localization: all new copy in en and vi in the same ticket. Keyboard: the name is focusable, Enter/Space opens the card, Escape closes it; the card has an accessible name.

**Out of scope:** a public profile page or "View profile" link, unfriend/block from the card, prefetching the relationship before the card opens, backend changes (U36).

**Tests:** Vitest per relationship state and per action (each fails without the feature); open by 3 s hover, by click and by keyboard; MSW handler for the relationship endpoint; Playwright for one surface (post author → send request); a Storybook story per state; an I18N-4 census row only if a form shows a raw server error.
