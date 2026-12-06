# FEED-15 · Home feed loads by a newest/older cursor

**Status:** `DONE` (2026-12-06)
**Type:** Enhancement
**Depends on:** `FEED-14`; post-impl `B8` (same release)
**Filed:** 2026-12-06, owner, `/feature` "feed region and country": continue loading the newest feed without page numbers.

## What it does

`usePersonalFeed(sportId)` calls `GET /api/posts/feed` with `topId`, `bottomId`, `size` and `sportId`. The two markers are computed from **all loaded pages** (the largest and the smallest post id, compared as `BigInt`, never as numbers) and sent on every "load more": the server returns the posts newer than the top first (closest to the top first), then older ones, so when 10 posts arrived while reading, the next page is those 10 plus 10 older ones, with nothing repeated or skipped. They appear below the page already shown, where the reader is scrolling. The sport pill goes to the server as `sportId` and into the query key; sportless posts stay visible under every pill (the server keeps them). `hasNextPage` follows `hasMore`. The Groups page "All" view uses the same hook with no sport. Cache updaters for create, like, delete and comment (`useCreatePost`, ...) are adapted to the new page shape. Update the MSW handlers, the page-shape types and the tests; no new user-visible text.

**Out of scope:** a "new posts" banner or polling, unread markers, the other lists.

**Tests:** Vitest for the marker computation (no new, 10 new, 30 new, none older) and for the cache updaters; the affected e2e specs (feed and groups journeys). Visual baselines that change are listed in the open baseline ticket.

## Implementation summary (2026-12-06)

**Built.** `CursorPage<T>` type; `usePersonalFeed(sportId, enabled)` with `initialPageParam: null`, the cursor computed from every loaded page (`getNextFeedCursor`, ids compared with `BigInt` in `compareIds`), `flattenFeedPages` (drops a post that came back on two pages after a background refetch). The query key is `personalFeed(sportId)`; `personalFeeds()` is the prefix. `useHomeFeedData(activeSportId)` takes the Home pill (`HomeFeedPage` computes it before the hook); `useGroupsPageData` uses the hook with no sport. `useCreatePost` prepends a personal post into every cached sport feed; `optimisticFeedUpdates` work on both the classic page and the cursor page (counters only when the page has them). New en/vi copy for `POST_FEED_CURSOR_INVALID`. MSW `/api/posts/feed` now follows the cursor contract (order by id, `topId`/`bottomId`/`sportId`/`size`); the paginated fixture ids fall with age (`2000 - index`), so `post-deep-link` opens `/posts/1980`.

**Verification.** Vitest on the feed, home-feed, groups and `shared/lib` folders: all green after fixing the `useHomeFeedData` test helper. New tests: `pagination.test.ts` (BigInt ordering, markers across pages, dedupe), `usePersonalFeed.test.tsx` (rewritten: no cursor, sport, load more with 18-digit ids, disabled), create and delete on cursor pages, `useHomeFeedData` sends `sportId`. Full `e2e` project (shared mocks changed): 287 passed, 1 failed (`feed-groups-journey` step 9 expected all 21 Badminton posts at once; with the sport sent to the server the first page holds 20 and the last comes with Load more), spec adjusted, the file then passed 9 of 9. **client-ci then failed two tests:** (1) `feed-groups-journey` step 4 expected 21 articles after a create; that was the moment after the create prepends the post and before the refetch of page 0, which settles at the newest 20 (new post and 19 others) with Load more for the 20th, so a slower machine saw 20. Steps 4 and 9 now retry (click Load more when shown) until 21 stays (`expect(...).toPass`); the file passed 3 of 3 repeated, the CI timing itself was not reproduced. (2) `home-feed-journey` Escape test: the known flake HF-21, not fixed here; see the note in HF-21 (2 failures in 42 local runs on this branch, 0 in 10 on master).

**E2E.** `feed-groups-journey.spec.ts` (step 9), `post-deep-link.spec.ts` (post 1980); `E2E_OVERVIEW.md` row updated.

**Visual-regression expectation.** No component changed. The mock feed now orders by id, newest first, so the post order changes in `home-feed-*` states that list posts and in `groups-owner-posts-*` / `groups-member-posts-*`. Derived, not run; recorded in `BASELINE-UPDATE-2`.

**Not run.** The happy path against the real backend (the server half is covered by `PostFeedCursorIntegrationTest`).
