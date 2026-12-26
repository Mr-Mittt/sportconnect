# Post Module — Feature Backlog

**Version:** MVP v1  
**Module:** `modules/social/post-impl`  
**Last updated:** 2026-12-25

---

## How to use this file

- Pick the first `TODO` ticket in the implementation order
- Mark it `IN PROGRESS` at the start of the session
- Mark it `DONE` when implementation + tests are complete
- Use `/workon post mvp` to resume

---

## Open (TODO / IN PROGRESS)

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [A19](MVP/A19_REDIS_OUTAGE_DEGRADATION.md) | Redis outage must degrade, not fail — post/comment counters and preview cache fall back to the DB with a WARN | `TODO` |

---

## Done

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [A21](MVP/A21_PUBLIC_SPORTLESS_POST_READABLE_ONLY_BY_AUTHOR_AND_FRIENDS.md) | `PostGate`: a post with no sport is readable only by its author and friends, whatever its `visibility` says; copy-link and the crawler card fall back for those posts (client CLIENT-SHARE-4 filed) — done 2026-12-25 | `DONE` |
| 2 | [B13](MVP/B13_PICTURES_ON_POSTS.md) | Pictures on posts: `mediaIds` (max 10) on create and edit, public bucket when the post has a sport, private (author and friends, or group members) otherwise, move on a sport change, private pictures stripped for non-friends; **review gate**; depends on MEDIA-5 — done 2026-12-25, server only; client CLIENT-MEDIA-4 next | `DONE` |
| 3 | [B12](MVP/B12_SHARE_PREVIEW_PAGE_FOR_A_POST.md) | Share preview page for a post: Open Graph HTML for chat-app crawlers (author and the start of a public post's text), the same generic YourSport card for anything not public; `PUBLIC_BASE_URL` required in production; done 2026-12-08 | `DONE` |
| 4 | [B11](MVP/B11_PUBLIC_READ_OF_A_POST_AND_ITS_COMMENTS.md) | Public read of a post and its comments without a token (shared link): `GET /api/posts/{id}` and `/comments`, anonymous comments: newest 10 only, signed-in page size capped at 50, no coordinates for an anonymous caller; done 2026-12-08, owner review of the public surface open | `DONE` |
| 5 | [B7](MVP/B7_NOTIFICATION_OUTBOX_WIRING.md) | Notification outbox wiring — post liked/commented/replied, thread-participant fan-out | `DONE` |
| 6 | [B10](MVP/B10_GROUP_POSTS_AND_PROFILE_POSTS_BY_A_NEWEST_AND_OLDER_CURSOR.md) | Group posts and the caller's own posts (`/mine`) by a newest/older id cursor, one shared reader for the home feed, group and own posts — done 2026-12-07 with client FEED-17, one release | `DONE` |
| 7 | [B9](MVP/B9_PUBLIC_POSTS_AIMED_AT_A_COUNTRY_OR_REGION.md) | Public posts aimed at a country or region (two columns, sport-profile rule, community source in the home feed) — done 2026-12-06, server only; client FEED-13 / FEED-16 after the owner's review | `DONE` |
| 8 | [A20](MVP/A20_HOME_FEED_QUERY_PLAN_CHECK_AND_INDEX.md) | Home feed query plan check on 500,000 posts: no index needed (both candidates measured, no gain); script `infra/scripts/bench-home-feed-plan.sh` — done 2026-12-06 | `DONE` |
| 9 | [B8](MVP/B8_HOME_FEED_BY_CREATION_ORDER_WITH_A_NEWEST_AND_OLDER_CURSOR.md) | Home feed by creation order with a newest/older cursor (id cursor, `sportId` filter, friends' private posts no longer shown) — done 2026-12-06 with client FEED-15, one release | `DONE` |
| 10 | [C11](MVP/C11_MIGRATE_POST_IDS_TO_SNOWFLAKE_IDS.md) | Migrate Post ids to Snowflake IDs (posts only; comments and hashtags are V1 C13) — done 2026-12-06 with client FEED-14, one release | `DONE` |
| 11 | [A18](MVP/A18_ERROR_CODE_AUDIT.md) | **[Error handling · Phase B]** Error code audit for the post module — 22 `POST_*`/`COMMENT_*` codes, gate 404/403 coded, 400 → 403/409 status moves (2026-10-06) | `DONE` |
| 12 | [A14](MVP/A14_POST_RESOURCE_GATE.md) | Enforce post visibility/group-membership on single-item paths (getPostById, comments, likes) — not just list endpoints | `DONE` |
| 13 | [A16](MVP/A16_CONSUME_GROUP_IMPL_S_CANMANAGEPOSTS_INSTEAD_OF_COMPOSING.md) | Consume `group-impl`'s new `canManagePosts` instead of composing `isGroupOwner`/`isGroupAdmin` | `DONE` |
| 14 | [A17](MVP/A17_SESSION_POST.md) | `SESSION_POST` — post-impl side of SESSION-10's comment-thread reuse (`PostType`, `createSessionPost`, `PostGate` delegation to session-api) | `DONE` |
| 15 | [A15](MVP/A15_DROP_POST_CROSS_DOMAIN_FKS.md) | Drop DB-level FKs on post-impl tables' cross-domain columns (user_id chain, posts.group_id, and posts.sport_id — absorbs A13) | `DONE` |
| 16 | [A11](MVP/A11_BROADCAST_TIMEZONE_INVESTIGATION.md) | Broadcast-expiry timezone mismatch — investigated 2026-08-10, not reproducible, no code change | `DONE` |
| 17 | [A12](MVP/A12_REMOVE_POSTRESPONSE_SPORTNAME.md) | Revisit A9's `sportName` join — sports are static reference data, client may not need it server-resolved | `DONE` |
| 18 | [A10](MVP/A10_FIX_HASHTAG_ENDPOINT_500.md) | Fix `GET /api/posts/hashtag/{tag}` — always 500s (conflicting `ORDER BY`) | `DONE` |
| 19 | [A9](MVP/A9_POSTRESPONSE_MISSING_FIELDS.md) | Fix `PostResponse` never populating `userFullName`/`sportName`/`shareCount` | `DONE` |
| 20 | [A8](MVP/A8_SERVER_TEST_REDIS_TESTCONTAINERS.md) | `server:test` needs Redis — `PostControllerIntegrationTest.shouldCreatePost` fails without it | `DONE` |
| 21 | [A6](MVP/A6_FIX_N1_HASHTAG_LOOKUP.md) | Fix N+1 hashtag lookup in feed mappers | `DONE` |
| 22 | [A7](MVP/A7_FIX_N1_COMMENT_MAPPER.md) | Fix N+1 in CommentServiceImpl.getPostComments (cross-domain user lookup + per-comment replies query) | `DONE` |
| 23 | [A5](MVP/A5_FIX_CROSS_DOMAIN_VIOLATION.md) | Fix cross-domain violation in CommentServiceImpl (UserRepository/User → UserService) | `DONE` |
| 24 | [A3](MVP/A3_GROUP_POSTS_MEMBERSHIP_GATE.md) | Group posts membership gate | `DONE` |
| 25 | [A4](MVP/A4_COMMENT_FIXES.md) | Comment fixes (depth + post-active check) | `DONE` |
| 26 | [B2](MVP/B2_PERSONALIZED_FEED.md) | Personalized main feed | `DONE` |
| 27 | [B3](MVP/B3_REDIS_COUNTERS.md) | Redis like counters | `DONE` |
| 28 | [B6](MVP/B6_GROUP_BROADCAST_MANAGEMENT.md) | GROUP_BROADCAST management | `DONE` |
| 29 | [A1](MVP/A1_JWT_BASED_IDENTITY.md) | JWT-based identity | `DONE` |
| 30 | [A2](MVP/A2_FIX_POST_DELETE_PERMISSION.md) | Fix post delete permission (group owner/admin) | `DONE` |
| 31 | [B1](MVP/B1_FRIENDSHIP_SYSTEM.md) | Friendship system | `DONE` |
| 32 | [B4](MVP/B4_REDIS_COMMENT_PREVIEW_CACHE.md) | Redis comment preview cache | `DONE` |
| 33 | [B5](MVP/B5_HASHTAG_SERVICE.md) | Hashtag service | `DONE` |

---

**Note:** F1 (Frontend — personalized feed) moved to `client/docs/BACKLOG_MVP.md`.
