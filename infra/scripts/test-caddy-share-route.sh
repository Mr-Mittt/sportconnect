#!/usr/bin/env bash
# INFRA-31: proves the share-preview route of infra/oracle/Caddyfile with the REAL Caddy image (caddy:2-alpine, the one
# the box runs) and two throwaway containers, no host port: a stand-in "sc-server" that answers the URI it was asked for,
# and a front Caddy built from the marked share-preview lines of the production Caddyfile plus a stand-in client page.
#
#   infra/scripts/test-caddy-share-route.sh        (needs Docker and the caddy:2-alpine image)
#
# Proves: the real Caddyfile validates; a preview user agent on exactly the four shared-link shapes is rewritten to
# /api/share{uri} (query kept) and proxied; people, search bots, Zalo's in-app browser and every other path keep the
# client page. Cannot prove: the real box, real crawlers (the Zalo pattern is a guess), a platform's preview cache.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
CADDYFILE="${CADDYFILE_UNDER_TEST:-$here/../oracle/Caddyfile}"
IMAGE="${CADDY_IMAGE:-caddy:2-alpine}"
suffix="$$"
net="sc-share-test-$suffix"
pass=0; fail=0
ok()  { pass=$((pass + 1)); printf '  ok    %s\n' "$1"; }
bad() { fail=$((fail + 1)); printf '  FAIL  %s\n' "$1"; }
cleanup() { docker rm -f "sc-server-$suffix" "sc-front-$suffix" >/dev/null 2>&1; docker network rm "$net" >/dev/null 2>&1; }
trap cleanup EXIT

# the marked lines, comments dropped
snippet="$(tr -d '\r' < "$CADDYFILE" | sed -n '/# BEGIN share-preview/,/# END share-preview/p' | grep -v '^[[:space:]]*#')"
[ -n "$snippet" ] || { echo "no share-preview block found in $CADDYFILE"; exit 1; }

# 1. the real file validates (Caddy reads it from stdin; nothing is served)
if tr -d '\r' < "$CADDYFILE" | docker run --rm -i "$IMAGE" sh -c 'cat > /tmp/Caddyfile && caddy validate --config /tmp/Caddyfile --adapter caddyfile' >/dev/null 2>&1; then
  ok "the production Caddyfile validates"
else
  bad "the production Caddyfile does not validate"
fi

docker network create "$net" >/dev/null || exit 1
api='{
	auto_https off
}
:8080 {
	respond "API:{uri}"
}'
front="{
	auto_https off
}
:8081 {
$snippet
	handle {
		respond \"CLIENT\"
	}
}"
docker run -d --name "sc-server-$suffix" --network "$net" --network-alias sc-server -e CF="$api" "$IMAGE" \
  sh -c 'printf "%s\n" "$CF" > /tmp/Caddyfile && exec caddy run --config /tmp/Caddyfile --adapter caddyfile' >/dev/null || exit 1
docker run -d --name "sc-front-$suffix" --network "$net" -e CF="$front" "$IMAGE" \
  sh -c 'printf "%s\n" "$CF" > /tmp/Caddyfile && exec caddy run --config /tmp/Caddyfile --adapter caddyfile' >/dev/null || exit 1
for i in 1 2 3 4 5 6 7 8 9 10; do
  docker exec "sc-front-$suffix" wget -qO- http://localhost:8081/ >/dev/null 2>&1 && break
  sleep 1
done

ask() { # ask <user agent> <path-and-query> -> the body
  docker exec "sc-front-$suffix" wget -qO- --header "User-Agent: $1" "http://localhost:8081$2" 2>/dev/null
}
expect() { # expect <label> <want> <user agent> <path>
  local got; got="$(ask "$3" "$4")"
  if [ "$got" = "$2" ]; then ok "$1"; else bad "$1  [wanted '$2', got '$got']"; fi
}

BROWSER='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
FB='facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'

expect "facebook, a post"                      "API:/api/share/posts/123"                         "$FB" /posts/123
expect "telegram, a session"                   "API:/api/share/sessions/5"                        "TelegramBot (like TwitterBot)" /sessions/5
expect "slack, a region board keeps its query" "API:/api/share/leaderboards/regions/7?sportId=3"  "Slackbot-LinkExpanding 1.0" "/leaderboards/regions/7?sportId=3"
expect "discord, a country board"              "API:/api/share/leaderboards/countries/84?sportId=1" "Mozilla/5.0 (compatible; Discordbot/2.0)" "/leaderboards/countries/84?sportId=1"
expect "whatsapp, a post"                      "API:/api/share/posts/9"                           "WhatsApp/2.23.20.0" /posts/9
expect "the user agent match ignores case"     "API:/api/share/posts/9"                           "FACEBOOKEXTERNALHIT/1.1" /posts/9
expect "a person gets the client page"         "CLIENT"  "$BROWSER" /posts/123
expect "a person, a board"                     "CLIENT"  "$BROWSER" "/leaderboards/regions/7?sportId=3"
expect "googlebot gets the client page"        "CLIENT"  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" /posts/123
expect "bingbot gets the client page"          "CLIENT"  "Mozilla/5.0 (compatible; bingbot/2.0)" /sessions/5
expect "zalo's in-app browser is not a bot"    "CLIENT"  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Zalo/23.12" /posts/123
expect "a post id that is not a number"        "CLIENT"  "$FB" /posts/abc
expect "a trailing slash"                      "CLIENT"  "$FB" /posts/123/
expect "a sub-path of a post"                  "CLIENT"  "$FB" /posts/123/comments
expect "a group is not shareable"              "CLIENT"  "$FB" /groups/1
expect "a group board is not shareable"        "CLIENT"  "$FB" /leaderboards/groups/1
expect "the feed path"                         "CLIENT"  "$FB" /posts

echo "share route: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
