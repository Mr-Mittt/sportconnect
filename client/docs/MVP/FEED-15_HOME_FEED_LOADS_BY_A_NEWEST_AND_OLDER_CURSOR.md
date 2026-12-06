# FEED-15 · Home feed loads by a newest/older cursor

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** `FEED-14`; post-impl `B8` (same release)
**Filed:** 2026-12-06, owner, `/feature` "feed region and country": continue loading the newest feed without page numbers.

## What it does

`usePersonalFeed(sportId)` calls `GET /api/posts/feed` with `topId`, `bottomId`, `size` and `sportId`. The two markers are computed from **all loaded pages** (the largest and the smallest post id, compared as `BigInt`, never as numbers) and sent on every "load more": the server returns the posts newer than the top first (closest to the top first), then older ones, so when 10 posts arrived while reading, the next page is those 10 plus 10 older ones, with nothing repeated or skipped. They appear below the page already shown, where the reader is scrolling. The sport pill goes to the server as `sportId` and into the query key; sportless posts stay visible under every pill (the server keeps them). `hasNextPage` follows `hasMore`. The Groups page "All" view uses the same hook with no sport. Cache updaters for create, like, delete and comment (`useCreatePost`, ...) are adapted to the new page shape. Update the MSW handlers, the page-shape types and the tests; no new user-visible text.

**Out of scope:** a "new posts" banner or polling, unread markers, the other lists.

**Tests:** Vitest for the marker computation (no new, 10 new, 30 new, none older) and for the cache updaters; the affected e2e specs (feed and groups journeys). Visual baselines that change are listed in the open baseline ticket.
