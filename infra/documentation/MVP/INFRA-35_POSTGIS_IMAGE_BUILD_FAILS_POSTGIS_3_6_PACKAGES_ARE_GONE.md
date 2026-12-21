# INFRA-35 · The PostGIS image cannot be rebuilt: the package repo no longer offers PostGIS 3.6

**Status:** `TODO`
**Type:** Bug Fix (tooling)
**Depends on:** none
**Filed:** 2026-12-21, found while fixing the `Asia/Saigon` 500 (`modules/session/docs/SQL_TIME_ZONE_NAMES_DESIGN.md`): the first idea was to add `tzdata-legacy` to `infra/postgis/Dockerfile`, and building that file failed before my change was even in it. The time zone bug was fixed in the server instead, so nothing here is urgent, but the next change under `infra/postgis/**` would hit it.

**What it is.** `infra/postgis/Dockerfile` installs `postgresql-16-postgis-3=${POSTGIS_VERSION}.*` with `ARG POSTGIS_VERSION=3.6`, pinned on purpose so a rebuild never moves to a newer minor. Building it on 2026-12-21 (`docker build infra/postgis`, linux/amd64, base `postgres:16`, which is Debian 13 "trixie") stopped at `E: Version '3.6.*' for 'postgresql-16-postgis-3' was not found`. `apt-cache madison postgresql-16-postgis-3` against the PostgreSQL project's repo (`apt.postgresql.org trixie-pgdg`) lists only `3.7.0+dfsg-1.pgdg13+2`, `-2.pgdg13+1` and `-3.pgdg13+1`. So the PostgreSQL project's repo no longer carries 3.6.x for PostgreSQL 16 on Debian 13.

**What it affects.** Nothing running: the box pulls the already-published `ghcr.io/mr-mittt/sportconnect-postgis:16-3.6` (`infra/oracle/kc-prod.override.yml`), built while 3.6 was still available. The `postgis-image` workflow runs when `infra/postgis/**` (or the workflow file) changes and would fail on its first run; the image tag it publishes is read from the `ARG`, so a quick edit to 3.7 would also publish a `16-3.7` image the box does not use. Any change to that image (a package, a setting) is blocked until this is decided. Dev (`infra/docker-compose.dev.yml`) and the Postgres integration tests use the official `postgis/postgis:16-3.6` image, which is a different image and is not affected by this ticket.

**To decide at pickup** (nothing here is chosen):
- Move to PostGIS 3.7 deliberately. An in-place minor upgrade on PostgreSQL 16, no dump and restore: new image, then `SELECT postgis_extensions_upgrade();` once on the production database (the Dockerfile's own header says the same). A fresh backup first, because the extension upgrade cannot be undone (the old image would face a 3.7 catalog). Dev compose, the test containers and the guide move with it, and the image tag becomes `16-3.7`. Check the 3.6 to 3.7 release notes for breaking changes and which PostGIS functions the app uses.
- Keep 3.6 by another route: a pinned older snapshot of the package repo, or building PostGIS 3.6 from source. More upkeep, no database change.
- Retire our own image if the official `postgis/postgis` publishes arm64 (it did not on 2026-11-02, see the Dockerfile header; recheck before choosing).
- Whichever is chosen, check arm64: the build above was only run for amd64, and production is arm64. Not verified either way.
- `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` and its change-history table are updated in the same change (CLAUDE.md rule), and the `postgis-image` workflow is run once on GitHub, which nobody has done since the base image changed.

**Out of scope:** the `Asia/Saigon` time zone error itself (fixed in the server by `SqlZoneResolver`), and any change to the application's own PostGIS usage.

**Tests:** `docker build infra/postgis` succeeds for amd64 and arm64 (the `postgis-image` workflow green), a container from it passes `SELECT postgis_full_version()`, and, if the minor moves, the existing Postgres integration tests pass on the new image.
