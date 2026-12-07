#!/usr/bin/env bash
# B9 (post-impl): the plan of the home feed with the community source (public posts aimed at a country or region)
# on PostgreSQL with a realistic volume of posts. Companion of bench-home-feed-plan.sh (A20): same throwaway container,
# same skewed data, plus posts.target_country_id / target_region_id and the community source.
#
# Question it answers: is one query with a fourth OR branch (the shape of B8) still fast when a country-wide community
# has hundreds of thousands of posts, or must each source run as its own LIMITed query and be merged in the service?
#
# Shapes, per reader (heavy / medium / light, each also in the big community: country 1, region 7):
#   single    one query, the four sources OR-ed, ORDER BY id DESC LIMIT 21 (what the B8 repository does, plus the community branch)
#   split     four queries, one per source, each ORDER BY id DESC LIMIT 21 (the service would merge the four lists)
# Variants: noindex (the indexes of today) and index (+ the B9 partial index on the target columns).
# Results go to the directory given as the first argument (default ./bench-out).
#
# Usage: infra/scripts/bench-home-feed-community-plan.sh [out-dir] [rows]
# Needs Docker and the image postgis/postgis:16-3.4. No port is published (docker exec only).
set -euo pipefail

OUT="${1:-bench-out}"
POSTS="${2:-500000}"
NAME="sportconnect-b9-bench"
IMAGE="postgis/postgis:16-3.4"
mkdir -p "$OUT"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

docker run -d --name "$NAME" -e POSTGRES_PASSWORD=bench -e POSTGRES_DB=bench "$IMAGE" \
  -c shared_buffers=512MB -c work_mem=16MB >/dev/null
for _ in $(seq 1 120); do
  [ "$(docker logs "$NAME" 2>&1 | grep -c 'ready to accept connections')" -ge 2 ] && break
  sleep 1
done
psql_() { docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U postgres -d bench "$@"; }

echo "== schema and data ($POSTS posts)"
psql_ -q <<SQL
CREATE TABLE posts (
  id bigint PRIMARY KEY,
  user_id uuid NOT NULL,
  content text,
  sport_id bigint,
  visibility varchar(20) NOT NULL DEFAULT 'public',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  group_id bigint,
  is_hidden boolean NOT NULL DEFAULT false,
  post_type varchar(30) NOT NULL DEFAULT 'USER_FEED',
  last_interaction_at timestamptz,
  target_country_id bigint,
  target_region_id bigint
);
CREATE INDEX idx_posts_user_id ON posts(user_id);
CREATE INDEX idx_posts_sport_id ON posts(sport_id);
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_visibility ON posts(visibility);
CREATE INDEX idx_posts_group_id ON posts(group_id);
CREATE INDEX idx_posts_post_type ON posts(post_type);
CREATE INDEX idx_posts_group_id_post_type ON posts(group_id, post_type) WHERE group_id IS NOT NULL;
CREATE INDEX idx_posts_feed ON posts(last_interaction_at DESC) WHERE is_active = true;

-- same distribution as the A20 script (20,000 skewed authors, 500 skewed groups, 70% user posts, 25% group posts)
INSERT INTO posts (id, user_id, content, sport_id, visibility, is_active, created_at, group_id, post_type, last_interaction_at)
SELECT
  122000000000000000 + n * 1000,
  md5('user' || a)::uuid,
  'post ' || n,
  CASE WHEN r_sport < 0.15 THEN NULL ELSE 1 + floor(r_sport * 5)::int % 5 END,
  CASE WHEN r_vis < 0.7 THEN 'public' WHEN r_vis < 0.9 THEN 'friends' ELSE 'private' END,
  r_act > 0.03,
  now() - ((${POSTS} - n) * interval '10 seconds'),
  CASE WHEN r_type >= 0.70 AND r_type < 0.95 THEN 1 + floor(500 * r_grp * r_grp * r_grp)::int END,
  CASE WHEN r_type < 0.70 THEN 'USER_FEED' WHEN r_type < 0.95 THEN 'GROUP_POST' WHEN r_type < 0.98 THEN 'SESSION_POST' ELSE 'GROUP_SYSTEM' END,
  CASE WHEN n % 3 = 0 THEN NULL ELSE now() - ((${POSTS} - n) * interval '7 seconds') END
FROM (
  SELECT n, floor(20000 * power(random(), 3))::int AS a,
         random() AS r_sport, random() AS r_vis, random() AS r_act, random() AS r_type, random() AS r_grp
  FROM generate_series(1, ${POSTS}) AS n
) t;

-- Targets: 70% of the public, active, sport-tagged user posts are aimed at a community (the worst case for the read).
-- 65% of those at country 1 (the big one: ~100k posts), the rest at countries 2 to 5. Within a country, 40% are country-wide
-- (no region) and 60% aimed at one of 30 regions (skewed, region 7 is mid-sized).
UPDATE posts SET
  target_country_id = c,
  target_region_id = CASE WHEN rr < 0.4 THEN NULL ELSE 1 + floor(30 * power(random(), 2))::int END
FROM (SELECT id AS pid,
             CASE WHEN random() < 0.65 THEN 1 ELSE 2 + floor(random() * 4)::int END AS c,
             random() AS rr, random() AS pick
      FROM posts) s
WHERE posts.id = s.pid AND s.pick < 0.70
  AND posts.post_type = 'USER_FEED' AND posts.visibility = 'public' AND posts.is_active AND posts.sport_id IS NOT NULL;
ANALYZE posts;
SQL

HEAVY=$(psql_ -At -c "SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC LIMIT 1")
HEAVY_FRIENDS=$(psql_ -At -c "SELECT string_agg(user_id::text, ',') FROM (SELECT user_id FROM posts WHERE post_type='USER_FEED' AND user_id <> '$HEAVY' GROUP BY user_id ORDER BY count(*) DESC LIMIT 200) s")
HEAVY_GROUPS=$(psql_ -At -c "SELECT string_agg(group_id::text, ',') FROM (SELECT group_id FROM posts WHERE post_type='GROUP_POST' GROUP BY group_id ORDER BY count(*) DESC LIMIT 30) s")
MED=$(psql_ -At -c "SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 1500 LIMIT 1")
MED_FRIENDS=$(psql_ -At -c "SELECT string_agg(user_id::text, ',') FROM (SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 800 LIMIT 40) s")
MED_GROUPS=$(psql_ -At -c "SELECT string_agg(group_id::text, ',') FROM (SELECT group_id FROM posts WHERE post_type='GROUP_POST' GROUP BY group_id ORDER BY count(*) DESC OFFSET 40 LIMIT 8) s")
LIGHT=$(psql_ -At -c "SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 5000 LIMIT 1")
LIGHT_FRIENDS=$(psql_ -At -c "SELECT string_agg(user_id::text, ',') FROM (SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 6000 LIMIT 5) s")
LIGHT_GROUPS=$(psql_ -At -c "SELECT string_agg(group_id::text, ',') FROM (SELECT group_id FROM posts WHERE post_type='GROUP_POST' GROUP BY group_id ORDER BY count(*) DESC OFFSET 100 LIMIT 2) s")
CC=1; CR=7
MAXID=$(psql_ -At -c "SELECT max(id) FROM posts")
MINID=$(psql_ -At -c "SELECT min(id) FROM posts")
BOTTOM_MID=$(( (MAXID + MINID) / 2 ))
TOP_NEAR=$((MAXID - 3000 * 1000))

{
  echo "rows=$POSTS"
  psql_ -At -c "SELECT 'community posts (country 1, any region): ' || count(*) FROM posts WHERE target_country_id=1"
  psql_ -At -c "SELECT 'country 1 + region 7 or country-wide: ' || count(*) FROM posts WHERE target_country_id=1 AND (target_region_id IS NULL OR target_region_id=7)"
  psql_ -At -c "SELECT 'small community (country 5, region 29 or country-wide): ' || count(*) FROM posts WHERE target_country_id=5 AND (target_region_id IS NULL OR target_region_id=29)"
  psql_ -At -c "SELECT 'table size: ' || pg_size_pretty(pg_total_relation_size('posts'))"
} | tee "$OUT/setup.txt"

# $1 caller, $2 friends, $3 groups, $4 label, $5 community on/off
run_reader() {
  local caller="$1" friends="$2" groups="$3" label="$4" community="$5"
  local f="ARRAY['$(echo "$friends" | sed "s/,/','/g")']::uuid[]"
  local g="ARRAY[$groups]::bigint[]"
  local own="(p.user_id = '$caller' AND p.post_type = 'USER_FEED')"
  local fr="(p.user_id = ANY($f) AND p.post_type = 'USER_FEED' AND p.visibility IN ('public','friends'))"
  local gr="(p.group_id = ANY($g) AND p.post_type = 'GROUP_POST')"
  local co="(p.post_type = 'USER_FEED' AND p.visibility = 'public' AND p.sport_id IS NOT NULL AND p.target_country_id = $CC AND (p.target_region_id IS NULL OR p.target_region_id = $CR))"
  local or_all="$own OR $fr OR $gr"
  [ "$community" = "yes" ] && or_all="$or_all OR $co"
  local cur_none="" cur_older="AND p.id < $BOTTOM_MID" cur_newer="AND p.id > $TOP_NEAR"
  {
    echo "\echo #### $label single (one query, OR of the sources) newest"
    echo "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE p.is_active AND ($or_all) ORDER BY p.id DESC LIMIT 21;"
    echo "\echo #### $label single older"
    echo "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE p.is_active AND ($or_all) $cur_older ORDER BY p.id DESC LIMIT 21;"
    echo "\echo #### $label single newer"
    echo "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE p.is_active AND ($or_all) $cur_newer ORDER BY p.id ASC LIMIT 21;"
    local k=0
    for src in "$own" "$fr" "$gr" "$co"; do
      k=$((k + 1))
      [ "$k" = "4" ] && [ "$community" != "yes" ] && continue
      echo "\echo #### $label split source $k newest"
      echo "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE p.is_active AND $src ORDER BY p.id DESC LIMIT 21;"
      echo "\echo #### $label split source $k older"
      echo "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE p.is_active AND $src $cur_older ORDER BY p.id DESC LIMIT 21;"
    done
  } | psql_ -q
}

# The exact shape the application sends after the region-only change (PostRepository.FEED_SOURCES, first page, no sport filter):
# a prepared statement with bind parameters, community country 0 meaning "no country condition" and region 0 matching no region.
# Hibernate/pgjdbc prepare server-side after a few executions and PostgreSQL then may pick a generic plan (the parameters unknown),
# which cannot use `$7 = 0` to skip the country: so each case runs with a custom plan and with a forced generic plan.
# $1 caller, $2 friends, $3 groups, $4 label
run_prepared() {
  local caller="$1" friends="$2" groups="$3" label="$4"
  local f="ARRAY['$(echo "$friends" | sed "s/,/','/g")']::uuid[]"
  local g="ARRAY[$groups]::bigint[]"
  local q="PREPARE feedq(uuid, uuid[], bigint[], boolean, bigint, boolean, bigint, bigint) AS SELECT p.id FROM posts p WHERE p.is_active AND ((p.user_id = \$1 AND p.post_type = 'USER_FEED') OR (p.user_id = ANY(\$2) AND p.post_type = 'USER_FEED' AND p.visibility IN ('public','friends')) OR (p.group_id = ANY(\$3) AND p.post_type = 'GROUP_POST') OR (\$6 = true AND p.post_type = 'USER_FEED' AND p.visibility = 'public' AND p.sport_id IS NOT NULL AND (\$7 = 0 OR p.target_country_id = \$7) AND (p.target_region_id = \$8 OR (\$7 <> 0 AND p.target_region_id IS NULL)))) AND (\$4 = false OR p.sport_id IS NULL OR p.sport_id = \$5) ORDER BY p.id DESC LIMIT 21;"
  {
    echo "$q"
    for mode in force_custom_plan force_generic_plan; do
      echo "SET plan_cache_mode = $mode;"
      # country + region (1, 7), the country alone (1, 0), a region alone: mid-sized (0, 7), small (0, 29) and with no post at all (0, 999), no community (filterCommunity false)
      for combo in "true 1 7 country+region" "true 1 0 country-only" "true 0 7 region-only" "true 0 29 region-only-small" "true 0 999 region-only-empty" "false 0 0 no-community"; do
        set -- $combo
        echo "\echo #### $label prepared $mode $4"
        echo "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE feedq('$caller', $f, $g, false, 0, $1, $2, $3);"
      done
    done
    echo "DEALLOCATE feedq;"
  } | psql_ -q
}

variant() {
  local name="$1"
  echo "== variant: $name"
  psql_ -q -c "ANALYZE posts;"
  {
    run_reader "$HEAVY" "$HEAVY_FRIENDS" "$HEAVY_GROUPS" "heavy+community" yes
    run_reader "$MED" "$MED_FRIENDS" "$MED_GROUPS" "medium+community" yes
    run_reader "$LIGHT" "$LIGHT_FRIENDS" "$LIGHT_GROUPS" "light+community" yes
    run_reader "$LIGHT" "$LIGHT_FRIENDS" "$LIGHT_GROUPS" "light-no-community" no
    # a small community (country 5, region 29: a few dozen posts) and one with no posts at all (country 99)
    CC=5; CR=29; run_reader "$LIGHT" "$LIGHT_FRIENDS" "$LIGHT_GROUPS" "light+small-community" yes
    CC=99; CR=1; run_reader "$LIGHT" "$LIGHT_FRIENDS" "$LIGHT_GROUPS" "light+empty-community" yes
    CC=5; CR=29; run_reader "$HEAVY" "$HEAVY_FRIENDS" "$HEAVY_GROUPS" "heavy+small-community" yes
    CC=1; CR=7
    run_prepared "$HEAVY" "$HEAVY_FRIENDS" "$HEAVY_GROUPS" "heavy"
    run_prepared "$MED" "$MED_FRIENDS" "$MED_GROUPS" "medium"
    run_prepared "$LIGHT" "$LIGHT_FRIENDS" "$LIGHT_GROUPS" "light"
  } > "$OUT/plan-$name.txt" 2>&1
  awk '/^####/{label=$0} /Execution Time/{print label " => " $3 " ms"}' "$OUT/plan-$name.txt" | sed 's/^#### //' | tee "$OUT/summary-$name.txt"
}

variant noindex

psql_ -q -c "\\timing on" -c "CREATE INDEX idx_posts_community ON posts (target_country_id, target_region_id, id DESC) WHERE is_active = true AND post_type = 'USER_FEED' AND visibility = 'public' AND sport_id IS NOT NULL AND target_country_id IS NOT NULL;" | tee "$OUT/build-index.txt"
variant index

echo "== done, results in $OUT"
