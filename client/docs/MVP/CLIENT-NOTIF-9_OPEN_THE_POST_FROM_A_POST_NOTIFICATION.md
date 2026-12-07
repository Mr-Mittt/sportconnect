# CLIENT-NOTIF-9 · Open the post from a post notification

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** CLIENT-NOTIF-8 (the post notification types and their text), post-impl B7 and notification NTF-9 (the events and the `POST` entity)
**Filed:** 2026-12-07, out of CLIENT-NOTIF-8: a post notification (`post.like.created`, `post.comment.created`, `post.comment.replied`, `post.comment_like.created`) shows text only, because the click handler had no case for `entityType === 'POST'`. (CLIENT-NOTIF-8's note that only friend-request rows navigate was wrong: session rows open the session through `onViewSession`.)

A user who taps a post notification in the bell lands on the post. The route already exists: `/posts/:postId` (FEED-12) opens the post on Home. `onSelect` in `useNotificationBellData.ts` gets a third branch next to `SESSION` and `USER`: for `entityType === 'POST'` it closes the bell, marks the notification read (as today) and navigates to `/posts/<entityId>`. The post id is a Snowflake id and stays a string end to end (FEED-14): no `Number(...)`, unlike the session branch. The shell wires the new callback the way it wires `onViewSession` and `onViewFriendRequests`.

Edge cases to settle at pickup: the post was deleted or is no longer visible to the reader (the deep-link route's existing not-found and forbidden states must show, not a blank page: check what FEED-12 does); the reader is on `/posts/:otherId` already (the route must switch posts); a comment or reply notification could scroll to the comment (needs the comment id, which the notification does not carry: out of scope here, file separately if wanted).

**Out of scope:** scrolling to or highlighting the comment; carrying the comment id in the notification; session and season threads (their rows already open the session).

**Tests:** `useNotificationBellData` (a POST row calls the new callback with the id as a string, marks read, closes the bell), a Playwright flow in `notification-bell.spec.ts` (click a post notification, land on `/posts/<id>`), a story is not needed. Client-only: no baseline changes expected (no new rendered surface), say so in the summary.
