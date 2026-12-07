#!/usr/bin/env bash
# A20 (post-impl): the query plans of the home feed (B8) on PostgreSQL with a realistic volume of posts.
#
# What it does: starts a throwaway Postgres container (never the dev database), builds a `posts` table with the
# indexes that exist today, loads about POSTS rows with a skewed author distribution, then runs
# EXPLAIN (ANALYZE, BUFFERS) for the three feed queries (findFeedNewest, findFeedNewerThan, findFeedOlderThan)
# for a heavy user and a light user, once per index variant:
#   baseline   the indexes of today
#   user       + (user_id, id DESC)  WHERE is_active AND post_type = 'USER_FEED'
#   group      + (group_id, id DESC) WHERE is_active AND post_type = 'GROUP_POST'
#   both       both of them
# The container is removed at the end. Results go to the directory given as the first argument (default: ./bench-out).
#
# Usage: infra/scripts/bench-home-feed-plan.sh [out-dir] [rows]
# Needs: Docker and the image postgis/postgis:16-3.4 (the one the dev stack uses). No port is published: every command
# runs inside the container with docker exec, so it never touches the dev database or any port in PORTS.md.
set -euo pipefail

OUT="${1:-bench-out}"
POSTS="${2:-500000}"
NAME="sportconnect-a20-bench"
IMAGE="postgis/postgis:16-3.4"
mkdir -p "$OUT"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

docker run -d --name "$NAME" -e POSTGRES_PASSWORD=bench -e POSTGRES_DB=bench "$IMAGE" \
  -c shared_buffers=512MB -c work_mem=16MB >/dev/null
# The image starts a temporary server to run its init, stops it, then starts the real one: wait for the second
# "ready to accept connections" in the log, not just for the first pg_isready.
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
  location_name varchar(255),
  sport_id bigint,
  visibility varchar(20) NOT NULL DEFAULT 'public',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  group_id bigint,
  is_hidden boolean NOT NULL DEFAULT false,
  is_system_post boolean NOT NULL DEFAULT false,
  post_type varchar(30) NOT NULL DEFAULT 'USER_FEED',
  last_interaction_at timestamptz,
  broadcast_end_time timestamptz
);
-- the indexes of today (V004, V010, V016, V020, V023)
CREATE INDEX idx_posts_user_id ON posts(user_id);
CREATE INDEX idx_posts_sport_id ON posts(sport_id);
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_visibility ON posts(visibility);
CREATE INDEX idx_posts_group_id ON posts(group_id);
CREATE INDEX idx_posts_is_hidden ON posts(is_hidden);
CREATE INDEX idx_posts_post_type ON posts(post_type);
CREATE INDEX idx_posts_group_id_post_type ON posts(group_id, post_type) WHERE group_id IS NOT NULL;
CREATE INDEX idx_posts_feed ON posts(last_interaction_at DESC) WHERE is_active = true;
CREATE INDEX idx_posts_broadcast_active ON posts(group_id, broadcast_end_time) WHERE post_type = 'GROUP_BROADCAST';

-- 20,000 authors; author number = floor(20000 * r^3): a few authors write a lot, most write little.
-- 500 groups with the same skew. 70% user posts, 25% group posts, 5% other types. Ids rise with the row number, like Snowflake ids.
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
  SELECT n,
         floor(20000 * power(random(), 3))::int AS a,
         random() AS r_sport, random() AS r_vis, random() AS r_act, random() AS r_type, random() AS r_grp
  FROM generate_series(1, ${POSTS}) AS n
) t;
ANALYZE posts;
SQL

# Who is "heavy" and who is "light": counted from the data, not assumed.
HEAVY=$(psql_ -At -c "SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC LIMIT 1")
# friends of the heavy reader: the 200 most active other authors (the worst case: every friend writes a lot)
HEAVY_FRIENDS=$(psql_ -At -c "SELECT string_agg(user_id::text, ',') FROM (SELECT user_id FROM posts WHERE post_type='USER_FEED' AND user_id <> '$HEAVY' GROUP BY user_id ORDER BY count(*) DESC LIMIT 200) s")
HEAVY_GROUPS=$(psql_ -At -c "SELECT string_agg(group_id::text, ',') FROM (SELECT group_id FROM posts WHERE post_type='GROUP_POST' GROUP BY group_id ORDER BY count(*) DESC LIMIT 30) s")
# a typical reader: 5 friends and 2 groups taken from the middle of the activity ranking
LIGHT=$(psql_ -At -c "SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 5000 LIMIT 1")
LIGHT_FRIENDS=$(psql_ -At -c "SELECT string_agg(user_id::text, ',') FROM (SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 6000 LIMIT 5) s")
LIGHT_GROUPS=$(psql_ -At -c "SELECT string_agg(group_id::text, ',') FROM (SELECT group_id FROM posts WHERE post_type='GROUP_POST' GROUP BY group_id ORDER BY count(*) DESC OFFSET 100 LIMIT 2) s")
# a middle reader: 40 friends and 8 groups from the middle of the ranking (where the planner may switch plans)
MED=$(psql_ -At -c "SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 1500 LIMIT 1")
MED_FRIENDS=$(psql_ -At -c "SELECT string_agg(user_id::text, ',') FROM (SELECT user_id FROM posts WHERE post_type='USER_FEED' GROUP BY user_id ORDER BY count(*) DESC OFFSET 800 LIMIT 40) s")
MED_GROUPS=$(psql_ -At -c "SELECT string_agg(group_id::text, ',') FROM (SELECT group_id FROM posts WHERE post_type='GROUP_POST' GROUP BY group_id ORDER BY count(*) DESC OFFSET 40 LIMIT 8) s")
MAXID=$(psql_ -At -c "SELECT max(id) FROM posts")
MINID=$(psql_ -At -c "SELECT min(id) FROM posts")
TOP_NEAR=$((MAXID - 3000 * 1000))          # a reader whose top is 3,000 posts behind the newest
BOTTOM_MID=$(( (MAXID + MINID) / 2 ))      # a reader scrolled to the middle of the history
TOP_OLD=$((MINID + 1000 * 1000))           # a reader whose top is nearly the oldest post (a very long absence)

{
  echo "rows=$POSTS heavy=$HEAVY friends=200 groups=30 | light=$LIGHT friends=5 groups=2"
  psql_ -At -c "SELECT 'user_feed posts of the heavy reader: ' || count(*) FROM posts WHERE user_id='$HEAVY' AND post_type='USER_FEED'"
  psql_ -At -c "SELECT 'table size: ' || pg_size_pretty(pg_total_relation_size('posts')) || ', heap ' || pg_size_pretty(pg_relation_size('posts'))"
} | tee "$OUT/setup.txt"

# $1 caller, $2 friends, $3 groups, $4 label
run_queries() {
  local caller="$1" friends="$2" groups="$3" label="$4"
  local f="ARRAY['$(echo "$friends" | sed "s/,/','/g")']::uuid[]"
  local g="ARRAY[$groups]::bigint[]"
  local src="p.is_active = true AND (
    (p.user_id = '$caller' AND p.post_type = 'USER_FEED')
    OR (p.user_id = ANY($f) AND p.post_type = 'USER_FEED' AND p.visibility IN ('public','friends'))
    OR (p.group_id = ANY($g) AND p.post_type = 'GROUP_POST')
  )"
  local sport="AND (p.sport_id IS NULL OR p.sport_id = 3)"
  psql_ -q <<SQL
\\echo ---- $label newest (first load)
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE $src ORDER BY p.id DESC LIMIT 20;
\\echo ---- $label newest + sport filter
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE $src $sport ORDER BY p.id DESC LIMIT 20;
\\echo ---- $label newer than top (top 3000 posts behind)
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE $src AND p.id > $TOP_NEAR ORDER BY p.id ASC LIMIT 21;
\\echo ---- $label older than bottom (middle of history)
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE $src AND p.id < $BOTTOM_MID ORDER BY p.id DESC LIMIT 21;
\\echo ---- $label newer than top (top nearly the oldest post: a very long absence)
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT p.id FROM posts p WHERE $src AND p.id > $TOP_OLD ORDER BY p.id ASC LIMIT 21;
SQL
}

variant() {
  local name="$1"
  echo "== variant: $name"
  psql_ -q -c "ANALYZE posts;"
  {
    run_queries "$HEAVY" "$HEAVY_FRIENDS" "$HEAVY_GROUPS" "heavy"
    run_queries "$MED" "$MED_FRIENDS" "$MED_GROUPS" "medium"
    run_queries "$LIGHT" "$LIGHT_FRIENDS" "$LIGHT_GROUPS" "light"
  } > "$OUT/plan-$name.txt" 2>&1
  # one line per query: its label, execution time, and shared buffers read or hit
  awk '/^---- /{label=$0} /Execution Time/{print label " | " $0} /Buffers: shared/ && !seen[label]++ {print "      " $0}' "$OUT/plan-$name.txt" | tee "$OUT/summary-$name.txt"
}

variant baseline

psql_ -q -c "\\timing on" -c "CREATE INDEX idx_posts_feed_user ON posts (user_id, id DESC) WHERE is_active = true AND post_type = 'USER_FEED';" | tee "$OUT/build-user.txt"
variant user
psql_ -q -c "DROP INDEX idx_posts_feed_user;"

psql_ -q -c "\\timing on" -c "CREATE INDEX idx_posts_feed_group ON posts (group_id, id DESC) WHERE is_active = true AND post_type = 'GROUP_POST';" | tee "$OUT/build-group.txt"
variant group

psql_ -q -c "CREATE INDEX idx_posts_feed_user ON posts (user_id, id DESC) WHERE is_active = true AND post_type = 'USER_FEED';"
variant both

echo "== done, results in $OUT"
