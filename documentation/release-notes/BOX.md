# box release notes

One section per released version, newest first. Write your lines under `## Unreleased` in the same PR as the change
(rules and format: [README.md](README.md)). `/release box` checks this block, turns it into the next version's section,
writes a fresh template and uses the section as the release PR description. Versions before this file existed only say so; the history is in git.

## Unreleased

### Changes

### Applied automatically

### Manual actions on the box

### Rollback

### Depends on

## 0.5.1 — 2026-12-23

### Changes
- `sportconnect-deploy` mounts the server's `/opt/native` tmpfs with `uid=10001,gid=10001,mode=0700` (MEDIA-1 fix): the box mounted it root-owned, mode 755, so the server's user could not unpack its native libraries: every picture confirm (avatar, group image) and every location save returned a 500 (`UnsatisfiedLinkError`, `Cannot unpack libzstd-jni ... Permission denied`). The mount no longer depends on Docker's default tmpfs mode. `test-server-native-lib.sh` gains cases 7a and 7b for it.

### Manual actions on the box
- box: after the box release is installed (`sportconnect-setup`), `sportconnect-deploy --recreate=server`. A short server outage while the container restarts. Check: `docker exec sc-server sh -c 'stat -c "%u %a" /opt/native'` prints `10001 700`, then save an avatar and save a location in the app, and `docker logs sc-server 2>&1 | grep -c UnsatisfiedLinkError` stays at the old count.

### Rollback
- The previous box image works; the old flags bring the avatar failure back on a Docker whose default tmpfs mode is 755.

## 0.5.0 — 2026-12-17

### Changes
- The first name is required (A38): the realm user profile marks `firstName` required for the `user` role, so the register page, the "Update Account Information" page and the account console refuse an empty one (the admin API, which the backend uses, is not bound by it). `apply-realm-production.sh` gets a step (`set-realm-first-name-required.sh`) and a `check` line for it. An existing account with no first name is stopped once at its next sign-in on "Update Account Information", and a Google sign-in that arrives without a first name lands on the same page. The committed realm file carries the same value, so a re-seeded realm has it.
- The sign-up page (the Keycloak login theme JAR in the box image, AUTH-21): the email, first name, last name and phone fields ignore a space typed at the start and are trimmed when you leave them (a first name of only spaces shows its required message), and a country (then its region) is pre-filled when the list has only one option. Nothing in the realm changes.
- A phone number that does not parse is refused (A41): the register page, "Update Account Information" and the admin API show "That phone number doesn’t look right. Check it and try again." (en/vi) for a typed phone that is not a real number (before, it was saved as typed). The Keycloak extensions JAR adds the validator `sc-valid-phone`; an existing account whose stored phone does not parse is stopped once at its next sign-in on "Update Account Information".
- The sign-up page after a refusal (A42, extensions JAR; the button change is in the AUTH-21 theme JAR above): a retry no longer fails with "username in use" on the old email (a phone-only retry used to just reload the page), and the Create button stays enabled after the server refused the form. The extensions JAR step of the A41 line below already covers it.

### Manual actions on the box
- box, before the release: count the accounts that will be stopped once: in the app database `SELECT count(*) FROM users WHERE phone_status = 'INVALID';` (A41; tell the owner the number, nothing blocks on it).
- box: `sportconnect-setup` (it installs the new theme JAR and prints the Keycloak restart command), then run that `docker compose … restart` for Keycloak (a short login outage) so it loads the theme. The A38 steps below need the same `sportconnect-setup`, so do both with one run.
- box: `sportconnect-setup`, then `bash ~/sportconnect/infra/oracle/scripts/apply-realm-production.sh apply`, then `... check` (all lines `ok`; the new line `firstName is required in the user profile (roles: user)` must say `ok`). `apply` also re-applies the other production realm settings, as before (INFRA-14). The live realm does not read the realm file again, so without this step nothing changes.
- box: after `sportconnect-setup` and the Keycloak restart above (the JAR carries the validator), from the owner's computer through the SSH tunnel (`KEYCLOAK_URL=http://localhost:18081`): `infra/scripts/apply-realm-phone-rules.sh` (idempotent; adds `sc-valid-phone` to the `phoneNumber` attribute; if the phone rules were never applied on the live realm it also applies the rest, see the deployment guide step 5, INFRA-14), then `infra/scripts/verify-phone-rules.mjs` only if the owner accepts that it registers and deletes three test accounts in the live realm.

### Rollback
- The previous box image still works. The settings stay on the live realm until they are turned off by hand: A38 (Keycloak admin console, Realm settings, User profile, `firstName`, remove the required rule) and A41 (the same page, attribute `phoneNumber`, validations, remove `sc-valid-phone`; a realm that lists the validator while the JAR does not load it makes Keycloak fail, so remove it before rolling the JAR back).

## 0.4.0 — 2026-12-16

### Changes
- The proxy sends link-preview crawlers (Facebook and Messenger, WhatsApp, Telegram, Slack, Discord, Twitter, LinkedIn, Skype; Zalo is a best guess) to the server's share pages when they fetch a shared post, session or region/country board link (`/posts/ID`, `/sessions/ID`, `/leaderboards/regions` or `/countries/ID?sportId=ID`), so a pasted link shows a card (INFRA-31). People and search engines still get the client page. The pages come from server B12 and SESSION-98.
- `infra/docker-compose.dev.yml` gains the dev object store `minio` and `minio-init` (INFRA-34, a stand-in for Cloudflare R2 for developers). The production override `kc-prod.override.yml` gives both a profile nobody enables, so the box does not start them and its container list does not change.
- `sportconnect-deploy` starts the server container with a second JVM option in `JAVA_TOOL_OPTIONS`, `-Dcom.luciad.imageio.webp.tmpdir=/opt/native` (MEDIA-1): the WebP encoder the server now uses unpacks a native library the way the timezone engine's does, and only the exec tmpfs `/opt/native` may hold it (`/tmp` stays noexec). `infra/scripts/test-server-native-lib.sh` proves it (cases 3b and 3c, on x86 only: the box is arm64 and the arm64 library is bundled but was not loaded in this test).
- The extra `JAVA_TOOL_OPTIONS` option is ignored by a server older than the one that carries MEDIA-1; it only matters to a server that has MEDIA-1.

### Applied automatically
- `sportconnect-setup` validates the new `Caddyfile`, writes it in place and runs `caddy reload` (no downtime).

### Manual actions on the box
- Install this box release BEFORE the server release that carries MEDIA-1, then run `sportconnect-deploy --recreate=server` so the running server container gets the new `JAVA_TOOL_OPTIONS`. A MEDIA-1 server without it starts, but every picture confirm fails with a 500 (the encoder cannot load its library from the noexec `/tmp`).
- Before the server release that carries MEDIA-1 (not this one): do the Cloudflare and Vault steps of the guide's section 19 (two R2 buckets, `cdn.yoursport.vn`, a token, the `MEDIA_*` lines in `server.env`). Nothing for this box release; after `sportconnect-setup` the stack looks the same (`docker ps` shows no `minio`).
- box: `sportconnect-setup` (it changes the Caddyfile and reloads Caddy by itself). Then check from your computer: `curl -s -A "facebookexternalhit/1.1" https://yoursport.vn/posts/PUBLIC_POST_ID` shows the `og:title` tags and the same URL without that agent shows the client page. The server release of the same chain must be deployed first, and `PUBLIC_BASE_URL` set in `server.env` (see `SERVER.md`); until then a crawler gets an error instead of a card. Then paste a link into Zalo, Messenger and Telegram: if Zalo shows no card, tell the developer (its crawler's agent string is a guess).

### Rollback
- The previous box image still works (`sportconnect-setup` with it restores the old Caddyfile): shared links then show no preview card in chat apps; nothing else changes.

## 0.3.0 — 2026-12-08

### Changes
- The Keycloak login theme JAR in the box image says YourSport instead of SportHub (CLIENT-BRAND-1: login title, register subtitle, "New to YourSport?", en and vi).

### Manual actions on the box
- box: `sportconnect-setup` (it installs the new theme JAR and prints the Keycloak restart command), then run that `docker compose … restart` for Keycloak (a short login outage) so it loads the theme.

### Rollback
- The previous box image still works; the login pages say SportHub again.

## 0.2.1 — 2026-11-10

### Changes
- `sportconnect-deploy` starts the server container with a second small tmpfs, `/opt/native` (`rw,exec,nosuid,nodev`, 16 MB), next to `/tmp`, which stays `noexec`, and with `JAVA_TOOL_OPTIONS=-DZstdTempFolder=/opt/native` (LOC-7). This fixes saving a location on the box, which returned a 500: the timezone engine's zstd-jni library has to load a native file, which the `noexec` `/tmp` refuses. No new server image is needed.

### Applied automatically
- Nothing at install. The running server keeps its old flags until its container is created again (the manual step below).

### Manual actions on the box
- box: `sportconnect-setup` (it installs the changed `sportconnect-deploy`), then `sportconnect-deploy --recreate=server`. This restarts the server from the image it already runs, so the API is unavailable for the health wait (about a minute).
- Check, on the box: `docker exec sc-server grep -E ' /(tmp|opt/native) ' /proc/mounts` shows `noexec` on `/tmp` and not on `/opt/native`; then save a location in the app, and `docker logs sc-server 2>&1 | grep -c UnsatisfiedLinkError` prints 0.

### Rollback
- Nothing to undo: the extra folder and the JVM property only add a place for that one library. If the new container fails its health check, `sportconnect-deploy` puts the previous one back (as for any deploy).

## 0.2.0 — 2026-11-09

### Changes
- `apply-realm-production.sh` gets a realm roles step (INFRA-25, for A37): the realm roles `USER` and `ADMIN`, `USER` in the realm default role, and `USER` for every existing user that lacks it. `check` gets the matching `ok`/`FAIL` lines and lists the members of `ADMIN`.
- The realm seed file (`infra/keycloak/realm/sportconnect-realm.json`) now defines the roles `USER` and `ADMIN` and the default role (A37). It only seeds a brand-new realm (the import is `IGNORE_EXISTING`), so the live realm is unchanged by it.

### Applied automatically
- `sportconnect-setup` installs the new `set-realm-roles.sh` and the changed `apply-realm-production.sh` under `~/sportconnect/infra/oracle/scripts`. Nothing in the realm changes until the manual step below.

### Manual actions on the box
- box: `sportconnect-setup`, then `bash ~/sportconnect/infra/oracle/scripts/apply-realm-production.sh apply`, then `... check` (all lines `ok`; the `ADMIN` line is info). `apply` also re-applies the other production realm settings, as before (INFRA-14).
- Keycloak console (Users, Role mapping): grant `ADMIN` to whoever is an admin today, **before** the server release that reads roles from the token (A37). Nothing grants it automatically.

### Rollback
- Additive: the roles and the default-role entry are new; the previous box release and the current server ignore them. To undo, delete the roles `USER` and `ADMIN` in the console.

## 0.1.3 — 2026-11-06

### Changes

- Released before release notes existed; see `git log box-v0.1.2..box-v0.1.3`.

## 0.1.2 — 2026-11-06

### Changes

- Released before release notes existed; see `git log box-v0.1.1..box-v0.1.2`.

## 0.1.1 — 2026-11-05

### Changes

- Released before release notes existed; see `git log box-v0.1.0..box-v0.1.1`.

## 0.1.0 — 2026-11-05

### Changes

- Released before release notes existed; see `git log box-v0.1.0`.

