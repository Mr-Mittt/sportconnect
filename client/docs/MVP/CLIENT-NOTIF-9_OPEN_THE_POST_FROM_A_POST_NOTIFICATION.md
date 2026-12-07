# CLIENT-NOTIF-9 · Open the post from a post notification

**Status:** `DONE` (2026-12-07)
**Type:** Enhancement
**Depends on:** CLIENT-NOTIF-8 (the post notification types and their text), post-impl B7 and notification NTF-9 (the events and the `POST` entity)
**Filed:** 2026-12-07, out of CLIENT-NOTIF-8: a post notification (`post.like.created`, `post.comment.created`, `post.comment.replied`, `post.comment_like.created`) shows text only, because the click handler had no case for `entityType === 'POST'`. (CLIENT-NOTIF-8's note that only friend-request rows navigate was wrong: session rows open the session through `onViewSession`.)

A user who taps a post notification in the bell lands on the post. The route already exists: `/posts/:postId` (FEED-12) opens the post on Home. `onSelect` in `useNotificationBellData.ts` gets a third branch next to `SESSION` and `USER`: for `entityType === 'POST'` it closes the bell, marks the notification read (as today) and navigates to `/posts/<entityId>`. The post id is a Snowflake id and stays a string end to end (FEED-14): no `Number(...)`, unlike the session branch. The shell wires the new callback the way it wires `onViewSession` and `onViewFriendRequests`.

Edge cases to settle at pickup: the post was deleted or is no longer visible to the reader (the deep-link route's existing not-found and forbidden states must show, not a blank page: check what FEED-12 does); the reader is on `/posts/:otherId` already (the route must switch posts); a comment or reply notification could scroll to the comment (needs the comment id, which the notification does not carry: out of scope here, file separately if wanted).

**Out of scope:** scrolling to or highlighting the comment; carrying the comment id in the notification; session and season threads (their rows already open the session).

**Tests:** `useNotificationBellData` (a POST row calls the new callback with the id as a string, marks read, closes the bell), a Playwright flow in `notification-bell.spec.ts` (click a post notification, land on `/posts/<id>`), a story is not needed. Client-only: no baseline changes expected (no new rendered surface), say so in the summary.

## Implementation summary (2026-12-07)

**Built (client only):** `useNotificationBellData` takes a third callback `onViewPost(postId: string)` and calls it for `entityType === 'POST'` (after marking the notification read and closing the bell, as for the other types). `AppShell` wires it to `navigate('/posts/' + postId)`, the FEED-12 deep-link route. The id is passed on as the string it arrived as (a Snowflake id above `Number.MAX_SAFE_INTEGER`, FEED-14). The hook's doc comment lists the new branch.
**Edge cases:** a post that was deleted or is no longer visible is handled by the existing `/posts/:postId` route (unchanged by this ticket; not re-tested here). Landing from `/posts/<other>` is a plain route change, the same one the feed already makes between posts. Comment scrolling stays out of scope (the notification carries no comment id).

**Tests:** `useNotificationBellData.test.tsx` (a POST row calls `onViewPost` with a 19-digit id unchanged, marks read, closes the bell, calls neither of the other callbacks; the nine existing calls take the new argument). A new Playwright journey in `notification-bell.spec.ts` (click "Alice Nguyen liked your post", land on `/posts/1980`, the post's comment dialog opens; post 1980 is only reachable through the paginated feed fixture, so the route is shown not to need the feed). Mutation check: converting the id with `Number(...)` fails the unit test.
**Mocks:** a new `seed-post-like-notification` admin action in `e2e/mocks/mockServer.ts` and `seedPostLikeNotification` in `e2e/mocks/fixtures.ts`; the default notification fixture is untouched.
**Run:** `tsc -b`, `eslint` on the touched files, `vitest` on `src/features/notifications` (121 tests), and Playwright `notification-bell`, `post-deep-link` and `locale` specs (18 passed, `--workers=1`). **Not run locally:** the full `e2e` project (the diff touches `e2e/mocks/**` and `src/shared/**`, so `client-ci` runs it on the PR).
**Visual-regression expectation:** no baseline changes (no rendered surface changed, the bell fixture is the same). Nothing is added to BASELINE-UPDATE-2. **I18N-4 census:** no new text and no server error shown, no row to add.
