# FEED-17 · Group posts and the profile Posts tab load by a newest/older cursor

**Status:** `DONE` (2026-12-07, with post-impl B10, one release)
**Type:** Enhancement
**Depends on:** `FEED-15` (the cursor hook shape), post-impl `B10` (same release)
**Server counterpart:** `post-impl` B10
**Filed:** 2026-12-06, owner, while building FEED-13 / FEED-16: "the group post load and profile feed loading need to be adapted as the home feed".

## What it does
- `useGroupFeed` and `useMyPosts` read their lists with `topId` / `bottomId` like `usePersonalFeed` (FEED-15): "load more" and the scroll sentinel send the largest and smallest loaded id, new posts come first, nothing repeated or skipped, ids as strings. The cache updaters (create, like, delete, comment) and their tests move to the cursor page shape; `getNextFeedCursor` is reused.
- The group page and the profile Posts tab keep their other behaviour (the profile tab's sport pill filter stays on the client; B10 has no `sportId` parameter).
- MSW handlers for the two endpoints answer the cursor shape; one e2e step per surface; Vitest for both hooks.

**Out of scope:** hashtag results and broadcasts (V1 C12).

## Implementation summary (2026-12-07)

- `useGroupFeed` and `useMyPosts` are `useInfiniteQuery`s shaped like `usePersonalFeed`: `CursorApiResponse<Post>`, `initialPageParam: null as FeedCursor | null`, `getNextFeedCursor` over all loaded pages, `size` 20, query keys unchanged. `useGroupsPageData`, `usePostsTabData` and the cache updaters (create, like, delete) needed no change: they flatten `pages` and already tolerate a page without counters.
- MSW (`e2e/mocks/handlers/feed.ts`): `/posts/group/:groupId` and `/posts/mine` answer through `cursorFeedResponse` (the same id-ordered newer-then-older logic as `/posts/feed`); the unused `pagedFeedResponse` is removed.
- Tests: `useGroupFeed.test` and `useMyPosts.test` (first load sends no cursor; load more sends the largest and smallest loaded id; stops on `hasMore: false`); `PostsTab.test` (load more sends the markers while the sport pill still filters on the client); `useGroupsPageData.test`, `ProfilePage.test`, `ProfilePage.stories` fixtures moved to cursor pages. Mutation check: removing the cursor params from `useMyPosts` fails both load-more tests.
- E2E (one spec per surface): `e2e/flows/profile-post-cursor.spec.ts` (21 own posts; the 21st, Pickleball, only arrives on the second cursor page, so the Pickleball pill is empty until Load more) and `e2e/flows/group-post-cursor.spec.ts` (new fixture `buildPaginatedGroupFeed`, admin route `seed-paginated-group-feed`, helper `seedPaginatedGroupFeedOnNextLoad`: 21 posts in "Friday Night Football"; open the group, 20 render, Load more brings the oldest by cursor, 21 in all, no repeat). Mutation check: removing the cursor params from `useGroupFeed` fails the group spec. `profile-journey` and `feed-groups-journey` re-run green.
- i18n: no new strings (`POST_FEED_CURSOR_INVALID` already has en/vi copy; the I18N-4 census rows of both surfaces are unchanged).
- Visual baselines: no markup change, nothing added to BASELINE-UPDATE-2.
- Release: `documentation/release-notes/CLIENT.md` has the line and the rollback note (needs server >= the release with B10).
