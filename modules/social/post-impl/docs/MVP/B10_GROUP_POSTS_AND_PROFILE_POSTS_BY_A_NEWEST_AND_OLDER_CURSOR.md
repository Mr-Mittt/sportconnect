# B10 · Group posts and the caller's own posts by a newest/older cursor

**Status:** `DONE` (2026-12-07, with client FEED-17, one release)
**Type:** Enhancement (Architecture)
**Depends on:** `B8` (the `CursorPage` shape, the cursor rules and the size clamp), `C11` (Snowflake ids)
**Client counterpart:** `client` FEED-17
**Filed:** 2026-12-06, owner, while building FEED-13 / FEED-16: "the group post load and profile feed loading need to be adapted as the home feed". Narrows the V1 ticket `C12` (the other feed-shaped endpoints stay there).

## What it does

- `GET /api/posts/group/{groupId}` and `GET /api/posts/mine` (the profile Posts tab; there is no `/user/{userId}` endpoint, corrected 2026-12-06 at pickup) take `topId`, `bottomId` and `size` (default 20, at most 50) instead of `page` / `size`, order by post id newest first, and answer `{content, topId, bottomId, hasMore}` with the ids as strings, exactly like `GET /api/posts/feed` (B8): the posts newer than `topId` first (closest first), then older than `bottomId`. A cursor with one marker, or `topId` below `bottomId`, is `400 POST_FEED_CURSOR_INVALID` (same code, same rule).
- Same access rules as today (group posts: member only, `POST_GROUP_MEMBER_REQUIRED`; own posts: `USER_FEED` only, as today). Only the paging and the ordering change; no count query.
- The profile tab's sport pill keeps filtering on the client, as today (`Feed` filters the loaded posts); no `sportId` parameter here.

## Consumer census to run at pickup (CLAUDE.md § API Change Discipline)
`GET /api/posts/group/{groupId}`: `useGroupFeed`, `useGroupsPageData`, MSW `e2e/mocks/handlers/feed.ts`; `GET /api/posts/mine`: `useMyPosts`, `usePostsTabData`, MSW. Every `Page<PostResponse>` shape reader moves in FEED-17, in the same release. Account lifecycle: callers are already signed-in and active; no new gap.

**Out of scope:** `/broadcast`, `/hashtag/{tag}` (they stay in C12), a compound cursor, a server-side `sportId` on `/mine`.

**Tests:** Spock for the paging, an integration test for the paging with posts created between loads, and for the member gate on group posts.

## Implementation summary (2026-12-07)

**Design as built (no divergence from the approved plan):**
- `PostServiceImpl.loadCursorPage(callerId, topId, bottomId, size, newest, newerThan, olderThan)` is the one place a newest/older id cursor is read; `requireValidCursor` is its marker check (`POST_FEED_CURSOR_INVALID`). The home feed (B8), `getGroupPosts` and the new `getMyPosts` all call it with their own three fetchers, so they cannot drift apart. The B8 feed specs were not changed and still pass (the regression guard of the refactor).
- `PostRepository`: six new `@Query` reads ordered by `p.id` (`findOwnNewest/NewerThan/OlderThan` for `userId` + `USER_FEED`, `findGroupNewest/NewerThan/OlderThan` for `groupId`), all `isActive = true`; the two `Page` derived queries are gone. No count query.
- `PostService`: `getMyPosts(userId, topId, bottomId, size)` replaces `getUserPosts`; `getGroupPosts(groupId, callerId, topId, bottomId, size)` keeps the member gate first (`POST_GROUP_MEMBER_REQUIRED`) and returns `CursorPage<PostResponse>`.
- `PostController`: `/mine` and `/group/{groupId}` take `topId`, `bottomId`, `size` (default 20); no `page`, no `sort`. A breaking change, shipped with FEED-17.
- No migration (the primary key plus the existing `group_id` / `user_id` indexes serve the reads).

**Consumer census:** `PostController` and the `PostService` methods, `PostServiceImplSpec`: updated. `SuggestedGroupsIntegrationTest` and `PostErrorCodesIntegrationTest` (the 403 and the content assertions): compatible as-is, re-run green. Client `useGroupFeed`, `useMyPosts`, MSW `/posts/group` and `/posts/mine` and their tests: updated in FEED-17. Nothing outside post-impl calls either method.

**IT changes report:**
- New `server/src/test/java/com/sportconnect/integration/PostCursorFeedsIntegrationTest.java` (real MockMvc, H2): group paging with two posts created between loads (new ones first, then older; nothing lost or repeated, `hasMore` right on each page); post ids and markers are JSON strings; a non-member gets 403 `POST_GROUP_MEMBER_REQUIRED` with no data, an inactive group is refused; a bad cursor is 400 `POST_FEED_CURSOR_INVALID` on both endpoints; the group list shows only that group's active posts; `/mine` shows only the caller's active `USER_FEED` posts (not another user's, not group posts, not soft-deleted) and pages with a post created between loads.
- Spock: `PostServiceImplSpec` replaced the `getUserPosts` / `getGroupPosts` specs with cursor ones (no cursor, newer-then-older fill, type scope never GROUP_SYSTEM / SESSION_POST on any of the three reads, size clamp, one-marker and top-below-bottom refusals, member gate for a non-member, a null caller and a bad cursor from a member).

**Not proven:** index use and cost on PostgreSQL (no `EXPLAIN` was run: the reads are the `groupId` / `userId` filters with `ORDER BY id DESC LIMIT n`, the same shape as the B8 feed reads); two instances (nothing concurrent here).

**Release:** `documentation/release-notes/SERVER.md` has the line (new parameters, no `page`) and the rollback note: server and client ship together.
