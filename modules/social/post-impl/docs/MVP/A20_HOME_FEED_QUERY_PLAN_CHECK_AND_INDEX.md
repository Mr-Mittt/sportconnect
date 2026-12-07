# A20 · Home feed query plan check and index on realistic data

**Status:** `DONE` (2026-12-06)
**Type:** Enhancement (Architecture)
**Depends on:** `B8` (done)

**Filed:** 2026-12-06, owner ("yes, go ahead"), a gap left by B8: the feed now orders by `id` and no longer reads `last_interaction_at`, but the query plan on PostgreSQL was never checked (the dev table has about 460 rows, so `EXPLAIN` chose a sequential scan and proves nothing).

B8's three queries (`findFeedNewest`, `findFeedNewerThan`, `findFeedOlderThan`) select active posts from three sources (own, friends', matching groups') ordered by `id`, with a `sportId` filter and a limit. Load a copy of realistic volume (hundreds of thousands of posts, with a skewed author distribution), run `EXPLAIN (ANALYZE, BUFFERS)` on each query for a heavy user and a light user, and record the plans. If a query scans far more rows than it returns, add the index it needs (a Liquibase changeset, mirrored in `server/src/test/resources/schema.sql` if a test needs it). The old `idx_posts_feed (last_interaction_at DESC)` is no longer read by the feed: drop it only if nothing else reads it (grep `lastInteractionAt` in JPQL first), otherwise leave it and say so.

**Out of scope:** changing the feed rules, the other list endpoints, a cache for the feed.

**Tests:** none to write for the plan itself; if an index is added, the existing `PostFeedCursorIntegrationTest` must stay green. Record the `EXPLAIN` output in the summary.

## Implementation summary (2026-12-06)

**Result: no index added.** The three B8 feed queries are already fast on PostgreSQL at 500,000 posts, and neither candidate index changes a plan or helps. No migration, so no release note.

**How it was measured.** `infra/scripts/bench-home-feed-plan.sh` starts a throwaway `postgis/postgis:16-3.4` container (nothing published, the dev database is never touched), builds `posts` with the indexes of today, loads 500,000 rows (20,000 authors and 500 groups with a cubed-random skew, 70% user posts, 25% group posts, 5% other; 70/20/10 public/friends/private; 3% inactive; 15% without a sport; ids rise like Snowflake ids), runs `ANALYZE`, and runs `EXPLAIN (ANALYZE, BUFFERS)` for newest, newest with a sport, newer-than-top (close and a very long absence) and older-than-bottom, for three readers: heavy (the most active author, 200 friends who are the next most active authors, 30 busiest groups; the worst case for volume), medium (40 friends and 8 groups from the middle of the ranking) and light (5 friends, 2 groups). Variants: baseline, `(user_id, id DESC) WHERE is_active AND post_type='USER_FEED'`, `(group_id, id DESC) WHERE is_active AND post_type='GROUP_POST'`, and both. The table is 130 MB (64 MB heap).

**Plans (baseline).**
| Reader | Plan | Time | Buffers |
|---|---|---|---|
| heavy | backward scan of the primary key, filter on the way (about 60 to 190 rows skipped), stops at the limit | 0.04 to 0.06 ms | 7 to 9 hits |
| medium | bitmap OR of the user and group indexes, then top-N heapsort of the matching rows | 0.3 to 0.6 ms | a few hundred hits |
| light | the same bitmap plan over about 550 matching rows | 0.2 to 1.6 ms | about 600 hits |

**Candidate indexes.** The planner uses the new indexes in the bitmap step where they apply, but the plan shape stays bitmap + top-N sort (it never walks them in id order), and the times are within noise of the baseline for every reader and every query (for example light newest: baseline 1.55 ms, user 1.50, group 1.72, both 1.47; heavy stays at 0.04 to 0.08 ms in every variant). They add write cost and size for no gain, so none ships. Building one on this table took 90 to 200 ms (a short write lock; recorded in case a later ticket needs one).

**All measurements (ms, `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)`, one run each, 500,000 posts).**
| Reader | Query | Baseline | + user index | + group index | + both |
|---|---|---|---|---|---|
| heavy | newest | 0.053 | 0.055 | 0.061 | 0.061 |
| heavy | newest + sport | 0.061 | 0.057 | 0.053 | 0.082 |
| heavy | newer than top (3,000 behind) | 0.039 | 0.052 | 0.070 | 0.061 |
| heavy | older than bottom | 0.052 | 0.054 | 0.064 | 0.042 |
| heavy | newer than top (long absence) | 0.056 | 0.056 | 0.057 | 0.059 |
| medium | newest | 0.296 | 0.325 | 0.325 | 0.287 |
| medium | newest + sport | 0.597 | 0.631 | 0.646 | 0.721 |
| medium | newer than top (3,000 behind) | 0.481 | 0.408 | 0.383 | 0.346 |
| medium | older than bottom | 0.454 | 0.478 | 0.501 | 0.476 |
| medium | newer than top (long absence) | 0.451 | 0.543 | 0.451 | 0.442 |
| light | newest | 1.553 | 1.496 | 1.720 | 1.467 |
| light | newest + sport | 0.607 | 0.561 | 0.593 | 0.672 |
| light | newer than top (3,000 behind) | 0.178 | 0.496 | 0.629 | 0.052 |
| light | older than bottom | 0.469 | 0.702 | 0.334 | 0.338 |
| light | newer than top (long absence) | 0.631 | 0.467 | 0.479 | 0.541 |

No consistent direction: gaps below about 0.3 ms are single-run noise. Medium and light showed the same bitmap plus top-N sort in every variant; the heavy plan shape was checked by eye for the baseline only (its times match in all variants). Index build time on this table: 200 ms (user), 90 ms (group).

**`idx_posts_feed`.** Kept: `PostHashtagRepository` (the hashtag feed) still orders by `lastInteractionAt`, and the column is still written. It is not read by the home feed any more, but dropping it is not safe.

**What this does not prove.** The data is synthetic, and the table (130 MB) fits in `shared_buffers`, so every buffer was a hit: cold-cache reads were not measured. The cost of the bitmap plan grows with the number of posts of the reader's friends and groups, not with the page size; at much larger volume (millions of posts, readers with thousands of friends) it should be measured again with this script (second argument = rows). Two real instances do not matter here (read-only queries).

**Visual-regression expectation.** No client change, no baseline change.
