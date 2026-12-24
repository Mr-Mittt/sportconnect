# A26 · Region community count — denormalized `region_id` on `user_sport_profiles` and `GET /api/sports/profiles/region-count`

**Status:** `DONE` (2026-12-24)
**Type:** New Feature
**Depends on:** none (user-api / sport-api already point the right way: user-impl → sport-api)
**Filed:** 2026-12-24, from the `/feature` session "show the current user's region and its player count under the
YourSport wordmark". Owner decisions: the count includes deactivated profiles AND deactivated accounts (the MVP needs
to show how big the community is); it is read live on every load, no cache.

## What
The top bar shows the caller's `Country – Region · N`, where N = the number of sport profiles for the page's active
sport in that region. Counting needs `users.region_id` (user domain) with `user_sport_profiles` (sport domain), so the
region is denormalized onto the profile row (precedent: `groups`, `locations`, `posts`).

1. Migration `V139`: `user_sport_profiles.region_id BIGINT` (nullable), one-time backfill from `users.region_id`
   (precedent V110), index `idx_usp_sport_region (sport_id, region_id)`. Additive; the previous server image still runs.
2. `UserSportProfile.regionId`; H2 `schema.sql` mirror. `UserSportProfileResponse` is unchanged.
3. `UserSportProfileService` (sport-api): `long countProfilesInRegion(sportId, regionId)` (plain `COUNT(*)`, no
   `isActive` filter on the profile or its owner) and `int updateRegionForUser(userId, regionId)` (bulk update of all the
   user's rows, inactive included; logs the row count).
4. `GET /api/sports/profiles/region-count?sportId=&regionId=` → `{ sportId, regionId, count }`, `ROLE_USER`. No
   `SecurityConfig` change (authenticated by default). Aggregate only, no PII.
5. Sync: `UserServiceImpl.applyGeoSelection` calls `updateRegionForUser` in the same transaction when the region changes
   (set, replaced or cleared); nothing when it is unchanged.
6. New profile row: `createProfile` reads the owner's region through a new `UserService.getRegionIdForUpdate(UUID)`
   (row lock, `findByIdForUpdate`); `updateProfile` takes the same lock when the geo part changes, so a create and a
   region change serialise on the `users` row. `sport-impl` gains a `user-api` dependency (user-api → only `common`: no
   cycle). Resume and reactivation reuse an existing, already-synced row.

## Edge cases
- Deactivated caller: refused by the A25 gate in `JwtAuthenticationFilter` on every request; prove it in the IT.
- Missing or non-numeric `sportId` / `regionId` → 400 (the client hides the line on any error, so no new user-facing
  copy; register a code in `ERROR_CODES.md` only if a coded exception is added).
- Unknown sport or region → `count: 0`, no 404 (an aggregate of nothing is 0).
- A failed sync rolls the whole profile update back (same transaction): no silent drift. Drift-check SQL goes in the
  feature doc.

**Out of scope:** counts for other regions or a per-sport breakdown; a region picker; notifications (nothing to
log in `NOTIFICATION_USE_CASES.md`); excluding deactivated users from the count (owner decision: they count); the
client line (SPORT-20).

**Tests:** Spock for the service methods and the `applyGeoSelection` sync (change, clear, unchanged). IT
`RegionCommunityCountIntegrationTest` (both kinds of deactivated counted, a region change moves the counts, a new
profile takes the owner's region, 401 without a token, deactivated caller refused, real-context startup with the new
`sport → user-api` dependency). A Docker Testcontainers test for the create-versus-region-change lock ordering and an
`EXPLAIN` on the index (PostgreSQL-only; reported as not run if Docker is unavailable). Mutation-check each requirement.
Release note under `## Unreleased` in `SERVER.md`.

---

## Implementation summary (2026-12-24)

### The approved design (restated)
The top bar needs "how many sport profiles for sport S in region R". `users.region_id` is the user domain's, `user_sport_profiles`
the sport domain's, so a join or a region-wide id list would break the domain rules (or fail at scale). The region is therefore
**copied onto the profile row** (precedent: `groups`, `locations`, `posts`), indexed with `(sport_id, region_id)`, and the count is one
index-only `COUNT(*)` inside the sport domain, read live. Deactivated profiles and deactivated accounts count (owner decision).
**Table or column:** a column: the sport domain writes it, one query reads it, nothing joins it, nothing needs retention. **Status
values / async work:** none, the sync is synchronous in the user's own transaction (no queue, no job, no Redis key, no port).

### What was built
- `V139__user_sport_profiles_region_id.sql` (registered in the master changelog): `ADD COLUMN IF NOT EXISTS region_id`, a one-time
  backfill from `users.region_id` for **every existing profile row** (active or not; an owner without a region stays `NULL`), and
  `CREATE INDEX IF NOT EXISTS idx_usp_sport_region`. Idempotent on purpose, so the PostgreSQL test runs the real file.
- `UserSportProfile.regionId` (entity only; `UserSportProfileResponse` is unchanged). H2 `schema.sql` mirrors the column.
- `UserSportProfileService` (sport-api): `countProfilesInRegion(sportId, regionId)` and `updateRegionForUser(userId, regionId)`;
  `SportRegionCountResponse { sportId, regionId, count }`. Repository: `countBySportIdAndRegionId`, bulk `updateRegionByUserId`.
- `GET /api/sports/profiles/region-count?sportId=&regionId=` (`ROLE_USER`, no `SecurityConfig` change: authenticated by default).
- `UserServiceImpl.applyGeoSelection` calls `updateRegionForUser` through `syncProfileRegion` when the region changed (set, replaced or
  cleared), in the same transaction as the profile update. `updateProfile` takes the user's row lock for any request naming a
  country, a region or `clearCountry`.
- `UserService.getRegionIdForUpdate(UUID)` (user-api): the region read under `findByIdForUpdate`. `createProfile` calls it for a
  **new** row only (a reactivated or resumed row is already in sync). `sport-impl` gained a `user-api` dependency.

### Where the build differs from the approved plan (found while building, all kept)
1. **A real Spring bean cycle.** `UserServiceImpl` already injects `UserSportProfileService`; `UserSportProfileServiceImpl` now needs
   `UserService`. Constructor injection both ways cannot start. Fixed with `@Lazy UserService` through an explicit constructor (the
   `JwtAuthenticationFilter` precedent). The H2 integration test starting at all is the proof.
2. **`updateProfile` took the row lock only for picture changes**; the plan assumed it always did. The predicate now also covers a geo
   change, otherwise the lock `getRegionIdForUpdate` waits on would never be held by a region change.
3. **`updateRegionByUserId` is an unconditional bulk update with no `clearAutomatically`** (a clear would detach the `User` entity
   `updateProfile` is still editing; a conditional `IS DISTINCT` form needs a nullable bind parameter, which PostgreSQL types badly).
4. Six existing `UserServiceImplSpec` geo specs stubbed the plain active read and were updated to the locked read (the expected
   "updated in this change" consumers); nothing else existing changed.

### Account lifecycle and census
- Read-only aggregate, no PII. A deactivated caller is refused by the A25 gate in `JwtAuthenticationFilter` on every request: proven
  (401) in the integration test, not assumed.
- Consumers: `UserSportProfile` is built only through its builder (compatible); no native SQL or JPQL names the table; the two
  interfaces are implemented only by their `*Impl` (specs mock them: compatible); the one constructor user of
  `UserSportProfileServiceImpl` (its spec) was updated; the client has no consumer yet (SPORT-20, already filed).
- No client-visible enum or event type, no new error code (a missing or non-numeric parameter goes through the existing
  `GlobalExceptionHandler` 400; the client hides the line on any error), so no en/vi copy and no I18N-4 census row.

### Verification
| Run | Result |
|---|---|
| `:modules:sport:sport-impl:test` | 117 tests, 0 failed |
| `:modules:user:user-impl:test` | 446 tests, 0 failed |
| `:server:test` (full, after a clean daemon) | **1622 tests, 0 failed, 0 skipped** |
| Mutation checks (8) | **8 of 8 killed** |

**IT changes (added):**
- `server/src/test/java/com/sportconnect/integration/RegionCommunityCountIntegrationTest.java` (9 tests, H2, real MockMvc, real
  `V073` reference seed): every profile row counts (deactivated profile, deactivated account) but never another sport, another
  region or a user without one; unknown sport or region is `0`; a real `PUT /api/users/{id}/profile` moves **all** the user's
  rows (inactive too) and `clearCountry` empties them; an update that leaves the region alone leaves the rows alone; a `POST
  /api/sports/profiles` row takes the owner's region (null for an owner without one) including one made after a region change; 401
  anonymous and 401 for a deactivated caller; 400 for a missing or non-numeric parameter; the context starts with the `@Lazy` wiring.
- `server/src/test/java/com/sportconnect/user/service/RegionCommunityPostgresTest.java` (5 tests, real PostgreSQL 16 + PostGIS via
  Testcontainers): runs the **real V139 file** twice (backfill of active and inactive rows, `NULL` stays `NULL`, index exists,
  idempotent); `EXPLAIN` with sequential scans forbidden reads `idx_usp_sport_region`; both lock orders with a trigger that sleeps
  inside every INSERT (a profile insert in flight while a region change arrives, and a region change in flight while a profile is
  created), starting the second thread only once the sleeping INSERT is visible in `pg_stat_activity`; 15 plain concurrent rounds
  against the invariant `profile.region_id == users.region_id`.
- `server/src/test/resources/schema.sql`: the new column.
- Spock: `UserSportProfileServiceImplSpec` (+5, constructor updated), `UserServiceImplSpec` (+6, six existing geo specs moved to the
  locked read).

**Mutation checks (each run alone, a verdict only from result files written by that run):** no sync to the profiles (M3), sync when
nothing changed (M4), a new row ignoring the owner's region (M5), a count that skips inactive rows (M6), the backfill removed (M7) and
the index missing (M8) are killed by the Spock and integration tests named above; the read that does not lock (M1) and `updateProfile`
not locking on a geo change (M2) are each killed by exactly the two PostgreSQL lock-order tests.

**Dev database (checked 2026-12-24 by my own `psql` on `sportconnect_dev`, not the owner's word):** V139 is recorded in
`databasechangelog` (applied by Liquibase through the owner's running server, so the real changelog path works), the column and
`idx_usp_sport_region` exist, 74 profile rows of which 22 have a region, and the drift query above returns **0**. The new endpoint
was **not** called with a token against the running server (it may predate this build); an anonymous call returns 401, which an
unknown path would also return, so that proves nothing about the new mapping.

**Not proven here:** two real server instances (two threads on one real PostgreSQL stand in); behaviour on a large production table
(V139 is one `UPDATE` plus an index build, small at today's size); the client line (SPORT-20). No client file changed, so: **no
client change, no visual-regression expectation, no e2e spec affected.**

### Operating notes
- **Drift check** (expect 0): `SELECT count(*) FROM user_sport_profiles p JOIN users u ON u.id = p.user_id WHERE p.region_id IS DISTINCT
  FROM u.region_id;`. To repair: `UPDATE user_sport_profiles p SET region_id = u.region_id FROM users u WHERE u.id = p.user_id AND
  p.region_id IS DISTINCT FROM u.region_id;`. Every region change logs `Region of user ... changed X -> Y: N sport profile row(s) updated`.
- **Test environment trap (not code):** on this machine a PostgreSQL Testcontainers start times out while the previous run's
  Testcontainers reaper (`ryuk`) is still alive, and after a long-lived Gradle daemon. `UserProfilePicturePostgresRaceTest` fails the
  same way. Wait until `docker ps` shows no `testcontainers/ryuk`, run `./gradlew --stop`, run again. The new test also sets a 4 minute
  startup timeout (the image runs initdb and creates the PostGIS extensions on first start).
- **Test dialect trap:** `application-test.yml` pins `hibernate.dialect` to H2 and it wins over `spring.jpa.database-platform`; a
  PostgreSQL test with a JSON column (this table has one) must also set `spring.jpa.properties.hibernate.dialect`.
