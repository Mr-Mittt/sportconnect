# B9 · Public posts aimed at a country or region

**Status:** `TODO`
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
