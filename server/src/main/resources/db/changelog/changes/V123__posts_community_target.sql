-- B9: a public post can be aimed at a community (a country, or a region of it).
--
-- Two nullable columns on posts, plain ids of the reference domain (no foreign key, like users and groups: the
-- domains stay separable). No new table: the pair is written once with the post and read with it. Old rows stay
-- NULL and never appear as community posts. The target is set at creation only; the write rules (public USER_FEED
-- post with a sport, valid country/region pair) are the service's, not the database's.
--
-- The partial index serves the community branch of the home feed (GET /api/posts/feed with countryId/regionId):
-- active, public, sport-tagged USER_FEED posts with a target country, newest id first. Measured with
-- infra/scripts/bench-home-feed-community-plan.sh on 500,000 posts: for a reader whose community is empty or tiny it
-- takes the feed query from 10 to 12 ms to 1 to 2 ms (the community branch alone from 26 ms to 0.01 ms); for a large
-- community it changes nothing (the query is about 0.1 ms either way). It is partial so it holds only the posts that can
-- be community posts.
--
-- Not CONCURRENTLY: Liquibase runs this in a transaction. Adding a nullable column is a catalog change in PostgreSQL 16,
-- and the index build took about 110 to 130 ms on 500,000 posts (a short write lock on posts), the same trade-off as V093.
ALTER TABLE posts ADD COLUMN target_country_id BIGINT;
ALTER TABLE posts ADD COLUMN target_region_id BIGINT;

CREATE INDEX idx_posts_community ON posts (target_country_id, target_region_id, id DESC)
    WHERE is_active = true AND post_type = 'USER_FEED' AND visibility = 'public'
      AND sport_id IS NOT NULL AND target_country_id IS NOT NULL;
