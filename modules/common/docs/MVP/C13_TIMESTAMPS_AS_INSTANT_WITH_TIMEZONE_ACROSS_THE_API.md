# C13 · Store and send every timestamp as an instant (`timestamptz` + `Instant`), not a zone-less `LocalDateTime`

**Status:** `IN PROGRESS`
**Module:** `modules/common` (cross-cutting: the change lands in every domain that has the pattern; the migration is in `server`)
**Type:** Bug Fix / Enhancement (Architecture), application-wide
**Depends on:** none
**Filed:** 2026-11-13, found while checking CLIENT-GL-38 in the browser: a session created at 07:13 UTC showed its auto comment "bao joined the session" as "7 hours ago". The owner chose to file the proper fix and wait on it.

## The defect (root cause, verified 2026-11-13 on the dev database)

The stored values are right: the dev Postgres runs in `Etc/UTC`, `comments.created_at` of session 13299's comments was 07:15:49 while `now()` was 07:20 UTC (`TimeZone.setDefault(UTC)` in `SportConnectApplication.main()` and `hibernate.jdbc.time_zone: UTC` work). The defect is what is sent to the browser:

- 68 columns across the schema (`posts`, `comments`, `sessions.created_at / updated_at / cancelled_at`, `session_participants`, `groups`, `notifications`, `users`, ...) are `timestamp without time zone`; the entities and the response DTOs use `LocalDateTime` (22 API classes, e.g. `PostResponse`, `CommentResponse`, `SessionResponse`, `NotificationResponse`, `GroupResponse`, `UserResponse`).
- Jackson writes a `LocalDateTime` as `"2026-11-13T07:15:49.68"`: no `Z`, no offset. The browser's `new Date(...)` reads such a string as **local** time (`client/src/shared/lib/relativeTime.ts:16` and every other formatter), so a viewer in UTC+7 sees every post, comment, notification and "joined" time 7 hours in the past.
- Only the session scheduling fields are right (`scheduled_start`, `scheduled_end_at` are `timestamptz` / `Instant`, SESSION-33 and the sessions `Instant` work), so the bug hides in any UTC test environment.

## What to do

1. **Migration (Liquibase, `server`):** every user-facing `timestamp without time zone` column becomes `timestamptz` (`ALTER COLUMN ... TYPE timestamptz USING <col> AT TIME ZONE 'UTC'`), with `DEFAULT CURRENT_TIMESTAMP` unchanged. **Check the data first:** rows written before the JDBC time zone fix (memory: `project_jdbc_session_timezone_fix`) were stored in the host's time zone, not UTC, so decide per table whether `AT TIME ZONE 'UTC'` is right for old rows (compare a few old rows with their known creation time) or whether a one-off correction is needed. Columns that no client ever sees (`databasechangelog.*`, outbox bookkeeping) are optional.
2. **Entities and DTOs:** `LocalDateTime` becomes `Instant` (entities, `*-api` response and request DTOs, mappers, JPQL/native queries that compare with `LocalDateTime.now()`, the services that call `LocalDateTime.now()`; the session module already uses an injected `Clock`: follow it). Jackson then writes `...Z`.
3. **Triggers:** `update_updated_at_column()` (posts, comments and other tables) must keep working on `timestamptz`.
4. **Cross-service:** the domain events and the chat sync payloads (`documentation/md` sync design, `services/chat`) carry some of these timestamps: check each producer and consumer (Go side parses RFC 3339?).
5. **Client:** the types stay `string`; nothing to change except tests and MSW fixtures that use offset-less literals (`'2026-08-01T19:00:00'`), which should become offset-aware so they match the real wire format (the visual-regression specs freeze the clock: re-derive which baselines move). Add a Vitest case that a `Z` string and an offset-less string render differently so the contract is pinned.
6. **Tests:** the H2 `schema.sql` mirror, the integration tests that assert timestamps, a real-Postgres check (the migration applied to a copy of dev data; a post created from a UTC+7 browser shows "just now").

**Interim option, not filed on purpose:** a global Jackson setting that writes every `LocalDateTime` as a UTC instant (`...Z`) is one place and no migration, and the owner can ask for it if the 7-hour offset needs hiding before this ticket lands. It is a stop-gap: the columns would stay zone-less.

## Cross-cutting checks to run at pickup

- **API Change Discipline census** (every consumer of every changed DTO: the 22 API classes, `client/src`, `client/e2e/mocks`, the Go chat service, notification payloads), each marked compatible / updated / deferred with a filed ticket.
- **Release notes** (`SERVER.md`, and `CLIENT.md` if fixtures change behaviour): a database migration the owner must know about, and a rollback note (the type change is not trivially reversible once offsets are written).
- **Deployment guide:** the migration changes how the box's database is built: update `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` and its history row.
- Account lifecycle: no new endpoint; nothing to add.
- Notification use case: none.

**Out of scope:** changing what the UI shows (relative-time wording, formats); any column that is already `timestamptz`; the scheduling time handling (`scheduledStart`, `viewerZoneId`), which is already correct.

**Tests:** Spock and integration tests for the changed mappers and queries; a Liquibase run on a scratch Postgres loaded with old-style rows (assert the converted instants); one Playwright case with the browser time zone set to `Asia/Ho_Chi_Minh` (the e2e suite otherwise runs in UTC and cannot see this class of bug).

## Decisions at the pickup (owner, 2026-12-03)
- **Delivered in slices, one PR each**, not as one change: slice 1 is the stop-gap that ends the 7-hour error now (the global Jackson setting writing every `LocalDateTime` as a UTC instant, no migration) together with the Playwright case that runs the browser in `Asia/Ho_Chi_Minh`; then one slice per domain doing the real work (`timestamptz` column, `Instant` in the entity, the DTO, the queries): the domains and their order are fixed in Phase 3 from the census. Each slice has its own summary and is mergeable alone; this ticket closes when the last slice is done.
- **Existing rows are converted as UTC** (`USING col AT TIME ZONE 'UTC'`), decided 2026-12-03 after a data check; this **replaces** the first answer ("assume Vietnam time"), which would have shifted every production row 7 hours the wrong way. Why: production has been live since 2026-11 on a container whose JVM is pinned to UTC, so all its rows are UTC; the dev database is mixed (July and early-September rows look UTC, August rows look Bangkok time, the week of 2026-09-21 on looks UTC), so no date cutoff converts it correctly. Rows in a dev database written on the owner's machine before the 2026-09-23 JDBC fix may stay 7 hours off; they are not corrected.
- **Chat service and domain events:** every producer and consumer of a changed timestamp is checked (does the Go side parse RFC 3339 with `Z`?) and only what would break is changed in this ticket; anything larger is filed as its own ticket straight away.

## Plan (approved 2026-12-03): seven slices, one PR each

| Slice | Content | Status |
|---|---|---|
| 1 | Stop-gap: every `LocalDateTime` is written as a UTC instant; browser-zone tests | built (below) |
| 2 | Posts and comments: `posts`, `comments`, `comment_likes`, `post_likes`, `post_media`, `post_hashtags`, `hashtags`, `post_reports`, `post_shares` | not started |
| 3 | Notifications: `notifications`, `processed_messages` | not started |
| 4 | Sessions: `sessions`, `session_participants`, `group_session_*`, `session_outbox_events` (already has an injected `Clock`) | not started |
| 5 | Groups: `groups`, `group_members`, `group_roles`, `group_settings`, `group_invitations(_inviters)`, `group_join_requests`, `group_pinned_posts` | not started |
| 6 | Users: `users`, `friend_requests`, `friendships`, `user_blocks`, `user_preferences`, `social_accounts`, `user_sessions`, `user_outbox_events` | not started |
| 7 | The rest (`sports`, `facility_types`, `user_sport_profiles`, `locations`, `user_favorite_locations`, the common outbox, `ApiResponse`, `HealthController`), then remove the slice 1 serializer, update the deployment guide history, close the ticket | not started |

Each slice: its own Liquibase migration (`ALTER COLUMN ... TYPE timestamptz USING col AT TIME ZONE 'UTC'`) and the H2 `schema.sql` mirror, entities and DTOs to `Instant`, a consumer census, an integration test that the response carries a `Z`, the migration run on a copy of dev data on real Postgres, a `SERVER.md` release-note block.

### Census findings (2026-12-03, before slice 1)
- **Schema:** 71 zone-less columns in 38 app tables (the dev database; 2 more are Liquibase's own). No view, no check constraint and no index blocks `ALTER COLUMN TYPE` (the two views are PostGIS's; the partial indexes just rebuild). `update_updated_at_column()` only assigns `CURRENT_TIMESTAMP`, so it works on `timestamptz`.
- **Code:** 71 main-code Java files use `LocalDateTime` (33 entities, about 22 API DTOs, services, queries, filters). Every serialized `LocalDateTime` is an instant written by a UTC JVM; the only wall-clock use (`GroupSessionOccurrences`) converts on the spot and is never serialized.
- **Chat and events: compatible as-is.** Event envelopes write `occurred_at` as `Instant.now().toString()` (Go's `time.Time` parses it), no event payload field is a `LocalDateTime`, and the chat service's own tables are `timestamptz` and its API already emits `time.Time`.
- **Client:** about 800 offset-less time literals in 149 files (277 in `features/session`); fixtures are made offset-aware per slice, only for fields that become instants. The e2e suite runs in a UTC browser and could not see the bug; slice 1 adds the first spec outside UTC.
- **Old rows:** see the decision above (UTC for all).

## Slice 1 · built 2026-12-03

**What was built.**
- `server/.../config/JacksonTimeConfig.java`: a `Jackson2ObjectMapperBuilderCustomizer` that writes every `LocalDateTime` as the UTC instant it is (`2026-11-13T07:15:49.680Z`). Requests are untouched. The columns and entities stay zone-less; this is removed in slice 7.
- `TimestampsAreInstantsIntegrationTest` (5 tests, real request pipeline and real Redis): the mapper writes `...Z`; a created post and its comment carry an instant that is within 2 minutes of now (so it is UTC, not shifted); the `ApiResponse.timestamp` of any response is an instant; the comment preview cache, which stores a `CommentResponse` as JSON in Redis with the same mapper, is read back for both a new entry (with `Z`) and one written before this change (no `Z`).
- Client: `e2e/flows/timestamps-time-zone.spec.ts` (the first spec outside UTC: `timezoneId: 'Asia/Ho_Chi_Minh'`, proves the zone applies, then a created post shows "just now", not "7h ago"); a Vitest case in `relativeTime.test.ts` pinning that a `Z` string is that moment in every zone and the same string with no zone is read as local time (it sets `TZ` while the file is collected and was run under UTC, New York and Bangkok hosts); the e2e mock stamps a created post with the current time as an instant, like the real server (it reused the fixture's July date).

**Divergences from the plan.**
1. The post card shows a relative time only for recent posts (`formatTimestamp`), and the mock gave every created post the fixture's July date, so the browser case could not show "just now" until the mock stamped a created post with `new Date().toISOString()`.
2. A `@SpringBootTest` never runs `SportConnectApplication.main()`, where the server pins the JVM zone to UTC, and Hibernate captures the zone when the first Spring context is built: on a UTC+7 machine the entities stamped local time and the new test measured the host. A pin inside the test class passed alone and **failed in the full run** (an earlier class had already built the context), so the whole test JVM is pinned instead: `systemProperty 'user.timezone', 'UTC'` in `server/build.gradle`, with a tripwire test (`theTestJvmRunsInUtcLikeTheServerDoes`). CI and production were already UTC; this makes a local run match them for every integration test, not only this one.
3. The comment preview cache was found by reading every `objectMapper.writeValueAsString` in main code; it is the only persistent consumer of this mapper's `LocalDateTime` output.

**Mutation checks (run once, alone, each restored).** The serializer removed: the 3 first server tests fail with `"…49.68"` (run before the setting existed). The e2e mock writing the time without its `Z`: the browser case fails. The client reading a zone-less string as UTC: the Vitest contract case fails.

**Not proven.** The migration work of slices 2 to 7 is not started. The old-format cache entry is simulated by rewriting a real entry, not by a real previous release. The stop-gap labels every `LocalDateTime` as UTC, which is true for production (UTC JVM since go-live) and for any environment that runs `main()`.

**Visual-regression expectation:** no baselined surface touched, no baseline change expected (the e2e mock change affects only a created post's time; no visual spec creates a post).
