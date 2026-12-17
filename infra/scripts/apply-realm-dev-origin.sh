#!/usr/bin/env bash
# Dev only: allow one extra browser origin (a phone over Tailscale) on the `sportconnect-web` client of a RUNNING Keycloak
# through the admin API (idempotent). Deliberately not mirrored in sportconnect-realm.json: the origin is per developer.
#
#   DEV_APP_ORIGIN=https://<pc>.<tailnet>.ts.net infra/scripts/apply-realm-dev-origin.sh          # add
#   DEV_APP_ORIGIN=https://<pc>.<tailnet>.ts.net infra/scripts/apply-realm-dev-origin.sh remove   # take it out
#
# Overrides: KEYCLOAK_URL (default http://localhost:8081), KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD (default admin/admin),
# KEYCLOAK_REALM (default sportconnect). Needs Node 18+. Guide: infra/documentation/DEV_PHONE_TESTING_TAILSCALE.md
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "apply-realm-dev-origin: 'node' is not on PATH" >&2
  exit 1
fi

case "${1:-add}" in
  add) mode=api ;;
  remove) mode=remove ;;
  *) echo "usage: DEV_APP_ORIGIN=https://<host> $0 [add|remove]" >&2; exit 2 ;;
esac

node "$here/realm-dev-origin.mjs" "$mode"
