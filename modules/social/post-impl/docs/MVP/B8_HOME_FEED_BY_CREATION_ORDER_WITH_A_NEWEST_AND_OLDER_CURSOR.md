# B8 · Home feed by creation order with a newest/older cursor

**Status:** `DONE` (2026-12-06)
**Type:** Enhancement (Architecture)
**Depends on:** `C11` (post ids are Snowflake ids, so id order is creation order)
**Client counterpart:** `client` FEED-15
**Filed:** 2026-12-06, owner, `/feature` "feed region and country": load the newest feed and continue from where the reader is, without page numbers.

## What it does

`GET /api/posts/feed` stops using page/size and `lastInteractionAt`. It sorts by id descending (creation order) and takes a cursor the client holds: `topId` (the newest id it has) and `bottomId` (the oldest). Params: `topId`, `bottomId`, `size` (default 20), `sportId`. Response: `{content, topId, bottomId, hasMore}`, ids as strings.

- No cursor: the newest `size` posts.
- With a cursor: all posts with `id > topId` first, **closest to the top first** (ascending, up to `size`), then, if the page is not full, posts with `id < bottomId` descending. The page lists the newer ones newest first, then the older ones. `hasMore` is true when either side has more (fetch one extra). Nothing is repeated or skipped as long as the client sends back the markers of what it has loaded.
- `sportId` filter: `sport_id = :sportId OR sport_id IS NULL` (a post with no sport stays visible, as CLIENT-SESSION-42 decided on the client).
- Sources unchanged: own and friends' `USER_FEED` posts, `GROUP_POST` of the groups from `getGroupIdsBySportProfiles`. `last_interaction_at` stays in the table and is still written; the feed no longer reads it. No server-side "last seen".

**Also fixes a leak found while exploring:** the friends branch of `PostRepository.findPersonalizedFeed` has no visibility condition, so a friend's non-public post appears. Restrict it to `public` and `friends` (own posts: all). The post-impl `CLAUDE.md` still says friends-visibility posts never appear in a feed: correct it.

## Consumer census (before changing the contract)
`GET /api/posts/feed`: `usePersonalFeed` (Home Feed), `useGroupsPageData` (Groups page "All" view), the MSW handlers and e2e mocks, `usePersonalFeed.test.tsx`; cache updaters that read `pages[].content` (`useCreatePost`, like, delete, comment hooks). All updated by client FEED-15 in the same release. No other backend caller of `getPersonalizedFeed`; check at pickup.

## Account lifecycle
Read-only; the token filter already refuses a deactivated caller. Posts of a deactivated author still display (display rule, CLAUDE.md).

**Known limit:** an id is assigned before commit, so a post that commits after a larger id was already served is missed until the next refresh. Accepted.

**Out of scope:** the other list endpoints (C12), `Page` removal for the group feed, unread or last-seen markers, polling for new posts.

**Tests:** Spock for the page filling (no new, 10 new, 30 new, none older, exactly full); a `server` integration test with posts created between two loads (no gap, no repeat), the sport filter with a sportless post, and the friend-visibility leak. Index use on PostgreSQL is not provable on H2: run `EXPLAIN` on the dev database and note the result.

## Implementation summary (2026-12-06)

**Built.** `CursorPage<T>` in `modules/common` (ids written as JSON strings). `PostService.getPersonalizedFeed(callerId, topId, bottomId, sportId, size)` returns it. `PostRepository` has `findFeedNewest`, `findFeedNewerThan` (id ASC) and `findFeedOlderThan`, sharing one `FEED_SOURCES` text block; they take a `Pageable` limit only, so there is no count query. The service fills the page: no cursor gives the newest `size`; otherwise the newer block comes first (closest to the top, listed newest first), then older posts fill what is left; one extra row (or a one-row exists check) sets `hasMore`. Size is clamped to 1..50. A cursor with one marker, or `topId < bottomId`, is a 400 `POST_FEED_CURSOR_INVALID` (registered in `ERROR_CODES.md`, en/vi copy in the client). The friends branch now has `visibility IN ('public','friends')`: a friend's private post no longer shows.

**Design notes that differ from or add to the plan.** The queries bind `:filterBySport` (boolean) and `:sportId` (0 when absent) so no null is bound. The next markers are the max and min over the page and the markers sent.

**Verification.** Spock `PostServiceImplSpec` (feed cases: no cursor, empty, older only, 10 new, 30 new, exactly full, nothing more, sport filter, size clamp, invalid cursor). `./gradlew :modules:social:post-impl:test` and full `./gradlew :server:test` green. Mutation check: 5 mutants (drop the friends visibility, wrong order of the newer block, drop `OR sportId IS NULL`, no reverse, wrong bottom marker) all killed.

**IT changes.** New `server/src/test/java/com/sportconnect/integration/PostFeedCursorIntegrationTest.java` (7 tests, real MockMvc and DB): first load and markers; posts created between two loads (no repeat, no skip); 30 new posts (20 closest to the top first, then the rest); sport filter keeps sportless posts; a friend's private post is not shown; coded 400; an empty feed with null markers.

**Not proven.** Index use and cost on PostgreSQL (the dev table has about 460 rows and the planner chose a sequential scan); two real instances. The old index `idx_posts_feed (last_interaction_at DESC)` is no longer read by the feed.
