#!/usr/bin/env bash
# INFRA-34: proves the dev object store of infra/docker-compose.dev.yml (the stand-in for Cloudflare R2) and that the
# production override keeps it off the box. Uses the real dev stack services `minio` and `minio-init` (host ports 9000 and
# 9001), starts them if they are not running and stops what it started.
#
#   infra/scripts/test-media-storage-dev.sh        (needs Docker and Node)
#
# Proves: the dev file has minio and minio-init, and dev + kc-prod.override.yml has neither (the box never starts them);
# minio-init makes both buckets and exits 0, and running it again leaves exactly one lifecycle rule per bucket; the live
# check infra/scripts/verify-media-storage.mjs passes against it; and that check can FAIL (an origin that is not allowed, a
# wrong secret, a private bucket made public); ports 9000 and 9001 are registered in infra/documentation/PORTS.md.
# Cannot prove: real R2, the Cloudflare cache, the box (see the production guide's section 19).
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
# Git Bash on Windows hands docker POSIX-style paths it cannot read: give it the Windows form when cygpath exists
winpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
DEV="$(winpath "$repo/infra/docker-compose.dev.yml")"
OVERRIDE="$repo/infra/oracle/kc-prod.override.yml"   # only read by grep here; docker gets winpath of it below
VERIFY="$here/verify-media-storage.mjs"
compose=(docker compose -f "$DEV")
pass=0; fail=0
ok()  { pass=$((pass + 1)); printf '  ok    %s\n' "$1"; }
bad() { fail=$((fail + 1)); printf '  FAIL  %s\n' "$1"; }
started=()
# mc inside the minio container, the alias `local` given by MC_HOST_local (an alias file would not persist there)
mc() { MSYS_NO_PATHCONV=1 "${compose[@]}" exec -T -e MC_HOST_local=http://minioadmin:minioadmin@localhost:9000 minio /opt/bitnami/minio-client/bin/mc "$@"; }
work="$(mktemp -d)"
cleanup() {
  # put the private bucket back as it must be, whatever failed
  mc anonymous set none local/sc-media-private >/dev/null 2>&1
  if [ "${#started[@]}" -gt 0 ]; then "${compose[@]}" stop "${started[@]}" >/dev/null 2>&1; fi
  rm -rf "$work"
}
trap cleanup EXIT

# 1. which services each file set starts
dev_services="$("${compose[@]}" config --services | sort | tr '\n' ' ')"
for v in $(grep -oE '\$\{[A-Z_]+:\?' "$OVERRIDE" | sed 's/\${//;s/:?//' | sort -u); do echo "$v=x"; done > "$work/dummy.env"
prod_services="$(docker compose --env-file "$(winpath "$work/dummy.env")" -f "$DEV" -f "$(winpath "$OVERRIDE")" config --services | sort | tr '\n' ' ')"
case "$dev_services" in *"minio "*"minio-init "*) ok "dev compose has minio and minio-init";; *) bad "dev compose lacks minio or minio-init ($dev_services)";; esac
case "$prod_services" in *minio*) bad "dev + production override still starts: $prod_services";; *) ok "dev + production override starts neither minio nor minio-init";; esac

# 2. start the two services if they are not already running, wait for the init to finish
running="$("${compose[@]}" ps --status running --services 2>/dev/null)"
echo "$running" | grep -qx minio || started+=(minio)
"${compose[@]}" up -d minio minio-init >/dev/null 2>&1 || { bad "docker compose up minio minio-init"; exit 1; }
init_state=""
for _ in $(seq 1 60); do
  init_state="$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$("${compose[@]}" ps -a -q minio-init)" 2>/dev/null)"
  case "$init_state" in "exited "*) break;; esac
  sleep 1
done
[ "$init_state" = "exited 0" ] && ok "minio-init exits 0" || bad "minio-init state: ${init_state:-unknown}"

for b in sc-media-public sc-media-private; do
  mc ls "local/$b" >/dev/null 2>&1 && ok "bucket $b exists" || bad "bucket $b is missing"
done

# 3. running the init again changes nothing: still one lifecycle rule per bucket
"${compose[@]}" start minio-init >/dev/null 2>&1
for _ in $(seq 1 60); do
  s="$(docker inspect -f '{{.State.Status}}' "$("${compose[@]}" ps -a -q minio-init)" 2>/dev/null)"; [ "$s" = "exited" ] && break; sleep 1
done
for b in sc-media-public sc-media-private; do
  rules="$(mc ilm rule ls "local/$b" --json 2>/dev/null)"
  n="$(grep -o '"ID":' <<<"$rules" | wc -l | tr -d ' ')"
  if [ "$n" = "1" ] && grep -q '"Prefix":"incoming/"' <<<"$rules" && grep -q '"Days":1[,}]' <<<"$rules"; then
    ok "second init run: $b has exactly one rule, incoming/ after 1 day"
  else
    bad "second init run: $b has $n lifecycle rules (want one: incoming/ after 1 day)"
  fi
done

# 4. the live check passes against the dev store
if out="$(node "$VERIFY" --dev 2>&1)"; then ok "verify-media-storage.mjs --dev passes"; else bad "verify-media-storage.mjs --dev failed"; echo "$out" | grep -E '^(FAIL|Missing)' | sed 's/^/        /'; fi

# 5. and it can fail
out="$(APP_ORIGIN=https://not-configured.example node "$VERIFY" --dev 2>&1)"
if grep -q '^FAIL  CORS' <<<"$out"; then ok "an origin that CORS does not allow is reported (FAIL CORS)"; else bad "a not-allowed app origin was not reported"; fi
out="$(MEDIA_R2_SECRET_ACCESS_KEY=wrong-secret node "$VERIFY" --dev 2>&1)"
if grep -q '^FAIL  the token reaches' <<<"$out"; then ok "a wrong secret is reported (FAIL the token reaches ...)"; else bad "a wrong secret was not reported"; fi
mc anonymous set download local/sc-media-private >/dev/null 2>&1
out="$(node "$VERIFY" --dev 2>&1)"
if grep -q '^FAIL  private bucket: an unsigned GET is refused' <<<"$out"; then ok "a private bucket made public is reported"; else bad "a public private-bucket was not reported"; fi
mc anonymous set none local/sc-media-private >/dev/null 2>&1

# 6. the ports are registered
for p in 9000 9001; do
  grep -q "^| $p |" "$repo/infra/documentation/PORTS.md" && ok "PORTS.md lists $p" || bad "PORTS.md does not list $p"
done

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
