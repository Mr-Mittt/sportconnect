# B8 · Home feed by creation order with a newest/older cursor

**Status:** `TODO`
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
