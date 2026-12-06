# A20 · Home feed query plan check and index on realistic data

**Status:** `TODO`
**Type:** Enhancement (Architecture)
**Depends on:** `B8` (done)

**Filed:** 2026-12-06, owner ("yes, go ahead"), a gap left by B8: the feed now orders by `id` and no longer reads `last_interaction_at`, but the query plan on PostgreSQL was never checked (the dev table has about 460 rows, so `EXPLAIN` chose a sequential scan and proves nothing).

B8's three queries (`findFeedNewest`, `findFeedNewerThan`, `findFeedOlderThan`) select active posts from three sources (own, friends', matching groups') ordered by `id`, with a `sportId` filter and a limit. Load a copy of realistic volume (hundreds of thousands of posts, with a skewed author distribution), run `EXPLAIN (ANALYZE, BUFFERS)` on each query for a heavy user and a light user, and record the plans. If a query scans far more rows than it returns, add the index it needs (a Liquibase changeset, mirrored in `server/src/test/resources/schema.sql` if a test needs it). The old `idx_posts_feed (last_interaction_at DESC)` is no longer read by the feed: drop it only if nothing else reads it (grep `lastInteractionAt` in JPQL first), otherwise leave it and say so.

**Out of scope:** changing the feed rules, the other list endpoints, a cache for the feed.

**Tests:** none to write for the plan itself; if an index is added, the existing `PostFeedCursorIntegrationTest` must stay green. Record the `EXPLAIN` output in the summary.
