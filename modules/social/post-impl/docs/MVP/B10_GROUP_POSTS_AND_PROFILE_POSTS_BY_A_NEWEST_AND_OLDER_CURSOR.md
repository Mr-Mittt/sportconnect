# B10 · Group posts and a user's posts by a newest/older cursor

**Status:** `TODO`
**Type:** Enhancement (Architecture)
**Depends on:** `B8` (the `CursorPage` shape, the cursor rules and the size clamp), `C11` (Snowflake ids)
**Client counterpart:** `client` FEED-17
**Filed:** 2026-12-06, owner, while building FEED-13 / FEED-16: "the group post load and profile feed loading need to be adapted as the home feed". Narrows the V1 ticket `C12` (the other feed-shaped endpoints stay there).

## What it does

- `GET /api/posts/group/{groupId}` and `GET /api/posts/user/{userId}` (the profile Posts tab reads the caller's own through it) take `topId`, `bottomId` and `size` (default 20, at most 50) instead of `page` / `size`, order by post id newest first, and answer `{content, topId, bottomId, hasMore}` with the ids as strings, exactly like `GET /api/posts/feed` (B8): the posts newer than `topId` first (closest first), then older than `bottomId`. A cursor with one marker, or `topId` below `bottomId`, is `400 POST_FEED_CURSOR_INVALID` (same code, same rule).
- Same access rules as today (group posts: member only, `POST_GROUP_MEMBER_REQUIRED`; user posts: the post types and visibility the endpoint already filters). Only the paging and the ordering change; no count query.
- The sport filter of the profile tab (`sportId`) is read the way the feed reads it, if the profile tab asks for it server-side (decide at pickup with FEED-17; today the tab filters on the client).

## Consumer census to run at pickup (CLAUDE.md § API Change Discipline)
`GET /api/posts/group/{groupId}`: `useGroupFeed`, `useGroupsPageData`, MSW `e2e/mocks/handlers/feed.ts`; `GET /api/posts/user/{userId}`: `useMyPosts`, `usePostsTabData`, MSW. Every `Page<PostResponse>` shape reader moves in FEED-17, in the same release. Account lifecycle: callers are already signed-in and active; no new gap.

**Out of scope:** `/mine`, `/broadcast`, `/hashtag/{tag}` (they stay in C12), a compound cursor.

**Tests:** Spock for the paging, an integration test for the paging with posts created between loads, and for the member gate on group posts.
