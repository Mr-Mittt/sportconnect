#!/usr/bin/env bash
# A38: make the user's first name required on a RUNNING Keycloak through the admin API (idempotent): the register page,
# the "Update Account Information" page and the account console refuse an empty first name; the admin API (the backend's
# own updates) is not bound by it. The same value is mirrored into infra/keycloak/realm/sportconnect-realm.json by
# `node infra/scripts/realm-first-name-required.mjs file`, so a re-deployed realm already has it (the realm-change rule
# in CLAUDE.md). Production uses infra/oracle/scripts/set-realm-first-name-required.sh through apply-realm-production.sh.
#
#   infra/scripts/apply-realm-first-name-required.sh
#
# Live check: node infra/scripts/verify-first-name-required.mjs
#
# Overrides: KEYCLOAK_URL (default http://localhost:8081), KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD (default
# admin/admin, the dev-only bootstrap account), KEYCLOAK_REALM (default sportconnect). Needs Node 18+.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "apply-realm-first-name-required: 'node' is not on PATH" >&2
  exit 1
fi

node "$here/realm-first-name-required.mjs" api
