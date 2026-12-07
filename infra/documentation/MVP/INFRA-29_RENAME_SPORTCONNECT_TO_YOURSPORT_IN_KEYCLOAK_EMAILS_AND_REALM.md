# INFRA-29 · Rename SportConnect to YourSport in the Keycloak email theme and the realm display name

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** client CLIENT-BRAND-1 (the client and the Keycloak login theme say YourSport first, so the emails follow the screens)
**Filed:** 2026-12-07, out of CLIENT-BRAND-1: the app name is YourSport (the domain), but every Keycloak email still says "SportConnect" (reset, verification and link-account subjects and bodies, en and vi) and the realm `displayName` is "SportConnect". CLIENT-BRAND-1 is limited to the client and the login theme, so this ticket carries the rest of the Keycloak side.

The email theme `infra/keycloak/themes/sportconnect/email/messages/messages_en.properties` and `messages_vi.properties` (subjects and bodies, plain and HTML) say YourSport, and `infra/keycloak/realm/sportconnect-realm.json` carries `"displayName": "YourSport"`, applied to a running realm by a script under `infra/scripts/` (realm changes are never made by hand in the console, and the realm file mirrors them; the import is `IGNORE_EXISTING`, so an existing realm needs the API call). On the box this is a manual action: mount the new theme (recreate Keycloak) and run the realm script; production uses `infra/oracle/scripts/apply-realm-production.sh`.

The theme directory name `sportconnect` and the realm name `sportconnect` stay (they are identifiers, not user-visible text).

**Production guide:** update `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` and its change-history table in the same change (every step nobody has run is marked "(not run yet)"), and add the lines to `documentation/release-notes/BOX.md` (Manual actions on the box, Rollback).

**Out of scope:** the backend welcome email (auth A39); renaming the realm, the theme directory or the Keycloak client ids; the Keycloak login pages (CLIENT-BRAND-1).

**Tests:** the dev stack checked by looking at the emails in Mailpit (reset, verification, link-account, en and vi); `verify-*` scripts that assert on a subject, if any; the e2e script `infra/scripts/run-keycloak-e2e.sh` if it asserts on the old name.
