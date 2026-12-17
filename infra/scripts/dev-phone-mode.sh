#!/usr/bin/env bash
# Dev only: switch the local stack between "localhost" and "phone mode" (the PC reached over Tailscale) in one go.
# Guide: infra/documentation/DEV_PHONE_TESTING_TAILSCALE.md
#
#   infra/scripts/dev-phone-mode.sh on <pc>.<tailnet>.ts.net   # write the phone-mode block
#   infra/scripts/dev-phone-mode.sh off                         # remove it (back to localhost)
#   infra/scripts/dev-phone-mode.sh status
#
# It only touches a marked block (between the two `dev-phone-mode` lines) in three git-ignored files, and never reads or
# prints the rest of them (services/chat/.env holds secrets):
#   infra/.env              KC_DEV_HOSTNAME           (Keycloak's advertised host)
#   client/.env.local       VITE_KEYCLOAK_URL         (where the browser signs in)
#   services/chat/.env      KEYCLOAK_ISSUER_URI, KEYCLOAK_JWK_SET_URI, CHAT_CORS_ALLOWED_ORIGIN
# A variable already exported in the shell wins over the chat .env (godotenv never overrides), so unset those too.
#
# Not done here (each needs you): the backend's two variables (printed below, set them in IntelliJ / the shell), recreating
# Keycloak (`docker compose -f infra/docker-compose.dev.yml up -d keycloak`), restarting the backend, chat and `pnpm dev`, and
# the realm client origin (`DEV_APP_ORIGIN=https://<host> infra/scripts/apply-realm-dev-origin.sh`, once per name).
#
# Override for tests: DEV_PHONE_ROOT (default: the repo root).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="${DEV_PHONE_ROOT:-$(cd "$here/../.." && pwd)}"
begin='# >>> dev-phone-mode (managed by infra/scripts/dev-phone-mode.sh, do not edit) >>>'
end='# <<< dev-phone-mode <<<'

usage() {
  echo "usage: $0 on <pc>.<tailnet>.ts.net | off | status" >&2
  exit 2
}

strip_block() { # file: print the file without the managed block
  awk -v b="$begin" -v e="$end" '$0 == b { skip = 1; next } $0 == e { skip = 0; next } !skip { print }' "$1"
}

remove_block() { # file
  [ -f "$1" ] || return 0
  local tmp
  tmp="$(mktemp)"
  strip_block "$1" >"$tmp"
  cat "$tmp" >"$1" # keep the file's own permissions and inode
  rm -f "$tmp"
}

write_block() { # file, lines...
  local file="$1"
  shift
  remove_block "$file"
  mkdir -p "$(dirname "$file")"
  {
    # a blank line first only when the file already has content that does not end in one
    if [ -s "$file" ] && [ -n "$(tail -c1 "$file")" ]; then echo; fi
    echo "$begin"
    printf '%s\n' "$@"
    echo "$end"
  } >>"$file"
}

has_block() { [ -f "$1" ] && grep -qxF "$begin" "$1"; }

files=("$root/infra/.env" "$root/client/.env.local" "$root/services/chat/.env")

case "${1:-}" in
  on)
    host="${2:-}"
    [[ "$host" =~ ^[A-Za-z0-9.-]+\.ts\.net$ ]] || { echo "dev-phone-mode: give the full name, e.g. my-pc.tail1a2b3c.ts.net (no https://, no port)" >&2; exit 2; }
    kc="https://$host:8443"
    write_block "$root/infra/.env" "KC_DEV_HOSTNAME=$kc"
    write_block "$root/client/.env.local" "VITE_KEYCLOAK_URL=$kc"
    write_block "$root/services/chat/.env" \
      "KEYCLOAK_ISSUER_URI=$kc/realms/sportconnect" \
      "KEYCLOAK_JWK_SET_URI=http://localhost:8081/realms/sportconnect/protocol/openid-connect/certs" \
      "CHAT_CORS_ALLOWED_ORIGIN=https://$host"
    echo "phone mode ON for $host. Still to do:"
    echo "  1. backend env (IntelliJ / shell):"
    echo "       KEYCLOAK_ISSUER_URI=$kc/realms/sportconnect"
    echo "       KEYCLOAK_REDIRECT_URI=https://$host/auth/callback"
    echo "  2. docker compose -f infra/docker-compose.dev.yml up -d keycloak"
    echo "  3. DEV_APP_ORIGIN=https://$host infra/scripts/apply-realm-dev-origin.sh   (once per name)"
    echo "  4. restart the backend, the chat service and pnpm dev; open https://$host (not localhost) on the PC too"
    ;;
  off)
    for f in "${files[@]}"; do remove_block "$f"; done
    echo "phone mode OFF (localhost). Still to do: remove the backend's KEYCLOAK_ISSUER_URI and KEYCLOAK_REDIRECT_URI,"
    echo "  docker compose -f infra/docker-compose.dev.yml up -d keycloak, then restart the backend, chat and pnpm dev."
    ;;
  status)
    for f in "${files[@]}"; do
      if has_block "$f"; then echo "ON   ${f#"$root"/}"; else echo "off  ${f#"$root"/}"; fi
    done
    ;;
  *) usage ;;
esac
