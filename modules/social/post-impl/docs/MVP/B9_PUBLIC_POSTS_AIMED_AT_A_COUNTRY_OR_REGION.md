# B9 · Public posts aimed at a country or region

**Status:** `DONE` (2026-12-06, server only; client FEED-13 / FEED-16 wait for the owner's review)
**Type:** New Feature
**Depends on:** `B8` (the feed query and cursor), `C11` (ids), reference-api (`ReferenceService`) and sport-api (profile check)
**Client counterpart:** `client` FEED-16 (with FEED-13 for the sport on a post)
**Review gate:** this fixes the data model: stop and review with the owner before FEED-16 builds on it.
**Filed:** 2026-12-06, owner, `/feature` "feed region and country": an author can aim a public post at a community (a country or a region), and a reader's feed includes the public posts aimed at theirs.

## What it does

- **Data:** two nullable columns on `posts`, `target_country_id` and `target_region_id` (plain ids of the reference domain, no FK, like `users` and `groups`), a Liquibase migration, the H2 mirror in `server/src/test/resources/schema.sql`, and a partial index on `(target_country_id, target_region_id, id DESC)` for active public `USER_FEED` posts. No new table: it is two values read with the post. Existing posts stay empty and never appear as community posts.
- **Write (`CreatePostRequest`, `PostResponse`: `targetCountryId`, `targetRegionId`):** coded errors, each with an en/vi entry on the client (FEED-16): a region needs its country, and the pair must be valid (`ReferenceService.requireValidSelection`; a country alone is allowed); a target is allowed only on a public `USER_FEED` post that has a sport; a `USER_FEED` post's sport must be one the author has an active profile for (same precedent as group creation, `sport-api`; this adds a `post-impl` dependency on `sport-api`). The server stores what it is sent and never fills a target itself, so a cleared target stays cleared (the client pre-fills from the author's profile). The target is set at creation; editing it is out of scope.
- **Read (`GET /api/posts/feed`, B8):** new params `countryId`, `regionId`. No `countryId` means no community posts (so the Groups page "All" view is unchanged). With a community, the feed adds active public `USER_FEED` posts that have a sport and a target country equal to `countryId`, and a target region that is null (aimed at the whole country) or equals `regionId`. A reader in a region sees posts for their region plus country-wide ones; a reader with a country only sees country-wide ones. Sport filter and cursor as B8.

## Notes
- Account lifecycle: write and read already need a signed-in, active caller; no new gap. Community posts of a deactivated author display as friends' do.
- A home post with a sport and a pre-filled target is visible to strangers; there is no report or block feature yet (the `post_reports` table is not wired). Say so in the release notes.
- No notification use case; no new client-mirrored enum (the new error codes need en/vi entries).

**Out of scope:** editing a post's target, a filter for friends only, moderation, group posts in communities, backfilling old posts.

**Tests:** migration and write validation (each coded error, through the real pipeline); an integration test for every read rule (region, country-wide, another region hidden, sportless hidden, non-public hidden, no `countryId` returns no community post); the Spock specs for the query parameters. Index use is checked with `EXPLAIN` on the dev database.

## Implementation summary (2026-12-06)

**Design as built (no divergence from the approved plan):**
- Migration `V123__posts_community_target.sql`: `posts.target_country_id`, `posts.target_region_id` (nullable, no FK) and the partial index `idx_posts_community (target_country_id, target_region_id, id DESC)` on active public sport-tagged `USER_FEED` posts with a target. H2 mirror in `server/src/test/resources/schema.sql`.
- Write (`PostServiceImpl.createPost`, `requireValidSportAndTarget`): a `USER_FEED` post that names a sport needs `UserSportProfileService.hasActiveProfileForActiveSport` (`POST_SPORT_PROFILE_REQUIRED`); a target is allowed only on a public `USER_FEED` post with a sport (`POST_TARGET_NOT_ALLOWED`); the pair goes through `ReferenceService.requireValidSelection`. `updatePost` runs the sport check when the sport changes and cannot change the target. New `post-impl` dependencies: `reference-api`, `sport-api` (no cycle).
- Read (`GET /api/posts/feed`): `countryId`, `regionId`; no country and no region = no community source; a region alone shows only the posts aimed at that region (owner, 2026-12-06: a region alone is valid, it first was a coded 400). The community source is one more `OR` branch of the B8 query (`:filterCommunity`, `:communityCountryId`, `:communityRegionId`, no null binding).
- Codes registered in `ERROR_CODES.md`; en/vi copy in `client/src/locales/{en,vi}/errors.json` with a test.

**Benchmark (`infra/scripts/bench-home-feed-community-plan.sh`, PostgreSQL 16, 500,000 posts, 70% of public sport-tagged posts aimed at communities, warm cache):** one query with the community `OR` branch is about 0.06 to 0.16 ms for heavy, medium and light readers in a large community, and 0.5 to 0.9 ms for a small one, with or without the index. Splitting into one query per source was not needed. The index matters for an empty community: 10 to 12 ms without it, 1 to 2 ms with it (the community branch alone 26 ms against 0.01 ms). That is why it ships. Index build 110 to 134 ms.

**Re-benchmark after the region-only change (2026-12-07, same script, 500,000 posts, PostgreSQL 16, warm cache):** the first benchmark modelled the condition with a country always present. The script now also runs the exact shape the application sends (a prepared statement with bind parameters: country 0 = no country condition, region 0 = matches no region), once with a forced custom plan and once with a forced generic plan (what PostgreSQL may pick after a few executions), with and without `idx_posts_community`, for a heavy, a medium and a light reader. Results: a country with a region, and a country alone, take 0.05 to 0.14 ms for every reader under both plan modes (the `$7 = 0` test costs nothing); a region alone in a mid-sized region takes 0.05 ms (heavy), 0.5 to 0.8 ms (medium) and 1.1 to 1.3 ms (light); the feed with no community, as before B9, takes up to 5.8 ms for a light reader under a generic plan. The worst case is a region alone with no post at all, read by a light reader: 7 to 8 ms with a generic plan and 11 to 12 ms with a custom plan, because the partial index leads with the country and cannot serve a region alone, so the query walks the primary key until it finds 21 rows. A small region (about 5,000 posts of the country) is 1.4 to 1.6 ms. `idx_posts_community` neither helps nor hurts the region-alone reads. Decision: no change (no second index, no query split); worst case about 12 ms for a rare read. Watch it if regions ever get a heavy Home use; a region-leading partial index `(target_region_id, id DESC)` is the next step and is not worth its write cost today.

**IT changes report:**
- New `server/src/test/java/com/sportconnect/integration/PostCommunityIntegrationTest.java` (real MockMvc, real post, reference and sport wiring, H2): read rules (own region plus country-wide shown, other region and other country hidden, country only shows country-wide, no country shows none, sportless / friends / private / inactive posts never shown, post with no target never shown, sport filter applies, cursor paging, a region alone shows that region only), write rules (target stored and answered and then read back through the feed, no target stored as none, sport without profile refused, target on friends-only or sportless post refused, bad country/region pairs refused with the reference codes, nothing saved on any refusal).
- Updated `PostControllerIntegrationTest`: two `createPost` calls no longer send `sportId(1L)` (the author has no profile for it, which the new rule refuses).
- Spock: `PostServiceImplSpec` gained the B9 specs (each write rule, the update check, feed parameters) and the feed specs take the new arguments.
- Mutation check: removing the `public` condition from the community branch fails `aSportlessPostANonPublicPostAndAnInactivePostAreNeverCommunityPosts`.

**Not proven:** the plan and cost on a cold cache or with millions of posts; index use on the real PostgreSQL through the application (the benchmark ran the SQL, not the JPQL); two instances (nothing concurrent here).

**Release:** server notes (migration, new sport-profile rule, stranger visibility) and client copy lines are under `## Unreleased`. The server answer for a `USER_FEED` post with a sport the user has no profile for is new behaviour: the Home composer sends only `content` today, so it is compatible.

**Next:** stop for the owner's review of the data model, then FEED-13 and FEED-16 (client).
