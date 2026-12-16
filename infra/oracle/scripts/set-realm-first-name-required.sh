#!/bin/sh
# A38: make the user's first name required on the LIVE realm (the realm file only seeds a new realm: IGNORE_EXISTING).
# Runs INSIDE the Keycloak container (apply-realm-production.sh does it for you):
#
#   cat ~/.kc-admin-pw | docker exec -i sportconnect-dev-keycloak-1 sh -c "$(cat infra/oracle/scripts/set-realm-first-name-required.sh)"
#
# Stdin: the Keycloak admin password. Idempotent: a second run changes nothing and says so.
# Sets `"required": {"roles": ["user"]}` on the `firstName` attribute of the realm user profile (the same value as
# infra/scripts/realm-first-name-required.mjs, which has no node to run on the box): the register page, the "Update Account
# Information" page and the account console then refuse an empty first name, the admin API (the backend's own updates)
# does not. An existing account with no first name is stopped once at its next sign-in (the VERIFY_PROFILE action).
# Only that one attribute changes; the rest of the profile is written back as read.
KC=/opt/keycloak/bin/kcadm.sh
REALM=sportconnect

read -r PW
$KC config credentials --server http://localhost:8080 --realm master --user admin --password "$PW" >/dev/null || { echo "cannot log in to the master realm (admin password?)"; exit 1; }
trap 'rm -f ~/.keycloak/kcadm.config' EXIT

# One line, indentation collapsed: the profile is a few KB, and sed works on it as a single string.
flat() { tr -d '\n\r' | sed 's/  */ /g'; }
# The firstName attribute's own text: from its name up to the next attribute (lastName follows it in the profile).
first_name_segment() { printf '%s' "$1" | sed -n 's/.*"name" *: *"firstName"\(.*\)"name" *: *"lastName".*/\1/p'; }

PROFILE=$($KC get users/profile -r "$REALM" | flat) || { echo "cannot read the user profile"; exit 1; }
SEG=$(first_name_segment "$PROFILE")
[ -n "$SEG" ] || { echo "the user profile has no firstName attribute followed by lastName: nothing changed"; exit 1; }

case "$SEG" in
  *'"required" : {"roles" : [ "user" ]}'*|*'"required":{"roles":["user"]}'*|*'"required" : { "roles" : [ "user" ] }'*)
    echo "firstName is already required (roles: user)"; exit 0 ;;
  *'"required"'*)
    echo "firstName has a different required rule than expected: nothing changed (check the profile by hand)"; exit 1 ;;
esac

NEW=$(printf '%s' "$PROFILE" | sed 's/\("name" *: *"firstName" *,\)/\1 "required" : {"roles" : ["user"]},/')
[ "$NEW" != "$PROFILE" ] || { echo "could not place the rule in the firstName attribute: nothing changed"; exit 1; }
printf '%s' "$NEW" | $KC update users/profile -r "$REALM" -f - >/dev/null || { echo "could not write the user profile"; exit 1; }

AFTER=$($KC get users/profile -r "$REALM" | flat)
case "$(first_name_segment "$AFTER")" in
  *'"required"'*'"user"'*) echo "firstName is now required (roles: user)" ;;
  *) echo "the rule did not take effect"; exit 1 ;;
esac
