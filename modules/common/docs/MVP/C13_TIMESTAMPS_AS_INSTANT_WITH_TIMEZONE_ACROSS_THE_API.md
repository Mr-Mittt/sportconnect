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
| 2 | Posts and comments: `posts`, `comments`, `comment_likes`, `post_likes`, `post_media`, `post_hashtags`, `hashtags`, `post_reports`, `post_shares` | built and verified (below) |
| 3 | Notifications: `notifications`, `processed_messages` | built and verified (below) |
| 4 | Sessions: `sessions`, `session_participants`, `group_session_*`, `session_outbox_events` and, moved here from slice 6, `user_outbox_events` (already has an injected `Clock`) | built and verified (below) |
| 5 | Groups: `groups`, `group_members`, `group_roles`, `group_settings`, `group_invitations(_inviters)`, `group_join_requests`, `group_pinned_posts` | built and verified (below) |
| 6 | Users: `users`, `friend_requests`, `friendships`, `user_blocks`, `user_preferences`, `social_accounts`, `user_sessions`, `user_outbox_events` | built and verified (below) |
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

## Slice 2 · built 2026-12-03 (posts and comments)

**Decisions (owner, 2026-12-03, "yes, go ahead with all three").** (1) `broadcastEndTime` on a request is a strict `Instant`: it needs a `Z` or an offset, a zone-less time is `400` (the web client never sends it). (2) The comment preview cache moves to the Redis key `post:{id}:comments:preview:v2`, built in one place (`CommentPreviewCacheKey`); an old-key entry is never read, the preview rebuilds from the database. (3) Rollback: the claim "the previous image still works" was only to be made if a test proved it; it did (below).

**What was built.**
- `V117__posts_and_comments_timestamptz.sql` (registered in the changelog master): 14 columns of 9 tables (`posts` 4, `comments` 2, `post_reports` 2, one each in `comment_likes`, `post_likes`, `post_media`, `post_hashtags`, `hashtags`, `post_shares`) become `timestamptz` with `USING col AT TIME ZONE 'UTC'`; one `ALTER TABLE` per table, one transaction. H2 `schema.sql` mirrored for the 7 tables it defines.
- Entities (7), `PostResponse`, `CommentResponse`, both request DTOs, `PostService.updateBroadcastEndTime`, `PostRepository.updateLastInteractionAt`, `PostServiceImpl`, `CommentServiceImpl`: `LocalDateTime` becomes `Instant` (`Instant.now()`; the post module has no `Clock` bean and adding one only to move five calls was not worth changing two constructors).
- Census: no other module reads a post or comment time (the session module passes `CommentResponse` through, `group-impl` has its own pinned-post entity); the main code of every module compiles unchanged. Chat and events: unaffected (slice 1 census).
- Tests: both post Spock specs and `PostErrorCodesIntegrationTest` moved to `Instant`; `TimestampsAreInstantsIntegrationTest` (now 6 tests) gained the broadcast request strictness case (zone-less is 400, `Z` and `+07:00` parse) and its cache test now proves a new `:v2` entry is read back and an old-key entry (with changed content) is never read and the preview is rebuilt from the database.
- Client: post and comment fixtures made offset-aware (6 constants in `e2e/mocks/fixtures.ts`, the `Post`/`Comment` fixtures in 12 feed Vitest files: 43 lines).
- Docs: `SERVER.md` block (changes, applied automatically, optional cleanup of the old cache keys, rollback), `REDIS_KEYS.md`, deployment guide history row (migration **not run on the box yet**).

**Checked on real PostgreSQL (2026-12-03, my own run on the development computer, a `pg_dump` copy of the dev database, since dropped).** V117 applied in one transaction: all 14 columns are `timestamptz`; per column, count and min, max and sum of epoch seconds identical to a snapshot taken before; row by row, `posts` (451) and `comments` (416) 0 rows differ from the old value read as UTC; defaults (`CURRENT_TIMESTAMP`, `now()`), 8 indexes (none invalid) and the `updated_at` triggers intact. **Both** the new code and the previous code (a worktree of the commit before this slice) were run against the migrated copy through a throwaway integration test: reads, a write, `existsActiveGroupBroadcast`, `findActiveBroadcasts` (and, new code, `updateLastInteractionAt`): all worked. Findings from it: the PostgreSQL driver cannot read a `timestamptz` column with `getObject(col, LocalDateTime.class)`, but Hibernate does not use that call, so the old image works; the stored time of a row the old image writes is the UTC wall time as before.

**Mutation checks (once, alone, restored).** The cache key reverted to the old one: the cache integration test fails. The pre-slice-1 behaviours are covered by slice 1's checks. The migration SQL itself is only checked by the real-PostgreSQL run above (it cannot run on H2), not by a test in the suite.

**Verification, completed 2026-12-03 on the branch rebased onto sport-19 (which carries the CI fixes: outbox relay off in tests, RabbitMQ container wait, 2 GB test heap).**
- **Server:** the full `./gradlew build --continue`, the way CI runs it, passed: BUILD SUCCESSFUL in 7 min 13 s; 1 220 server integration tests passed, no failures, no skips; 3 836 tests over the whole build, 0 failures or errors (2 skipped, not examined). The earlier partial runs (247 post-related tests; the local full run whose containers Docker killed mid-run, 1 196 passed and 6 failed after the kill) are superseded.
- **Client:** the full `e2e` project, two workers, no retries: **276 passed, 1 failed** in 17.5 minutes. The failure is `locale.spec.ts:187` ("LocationPicker renders Vietnamese copy", a menu item detached before the click). Run alone it is intermittent on sport-19 too (2 of 12 failed), so it is a flake that predates C13, filed as **HF-27**; the C13 branch failed it 6 of 15 runs against 2 of 18 on sport-19, a difference too small to prove C13 changes the rate and not small enough to rule it out. Vitest over `features/feed` and `shared/lib`: 73 files, 577 tests passed; `tsc -b` and `eslint` on the changed files clean. (The first full e2e attempt of this branch never ran: the mock server of an earlier stopped run still held port 9876; it was ended and the run repeated.)
- **Still not done:** `updateLastInteractionAt` was exercised on PostgreSQL without an error but its effect on the row was not read back; the migration has not been run on the box; no check of the production data itself.

**Visual-regression expectation:** no baselined surface touched, no baseline change expected (the fixtures only gain a `Z`; the visual suite runs in UTC, where the rendered text is identical). Visual regression was not run here.

## Slice 3 · built 2026-12-03 (notifications)

**What was built.** `V118__notifications_timestamptz.sql` (registered): `notifications.created_at`, `notifications.updated_at`, `processed_messages.processed_at` become `timestamptz` (`USING col AT TIME ZONE 'UTC'`, one transaction); H2 `schema.sql` mirrored; `Notification`, `ProcessedMessage` and `NotificationResponse` from `LocalDateTime` to `Instant`. Census: no other module or main-code file consumed these types (the whole project compiled unchanged); the live STOMP push carries only the notification id and the unread count, no times, so slice 1 does not affect it. Client: the notification fixtures made offset-aware (`defaultNotificationsState` in the e2e mock, 14 lines, and the 10 Vitest and story files of `features/notifications`, 20 lines).

**Verified.** Real PostgreSQL (the reusable script `pgcheck`, a `pg_dump` copy of the dev database, dropped afterwards): the migration applied in one transaction; per column the count, non-null count, min, max and an md5 of the sorted epoch values are identical to the snapshot (398, 398 and 700 values); all three columns are `timestamptz`; no invalid index. Tests: `TimestampsAreInstantsIntegrationTest` (7 tests) gained a notification case (`createdAt` and `updatedAt` are instants within 2 minutes of now, through the real request); notification-impl unit tests and the notification and RabbitMQ consumer integration classes pass (108 tests); Vitest over `features/notifications` 106 passed; `tsc -b` and `eslint` clean; the e2e spec `notification-bell` 7 passed. No mutation check of the new response test beyond slice 1's.

**Not done.** The previous image against the migrated notification tables was not run (the post tables were, in slice 2, and the mapping is the same). The migration on the box. The full `e2e` project was not run for this slice (the fixture change is data only; it is run once at the end of the chain).

**Visual-regression expectation:** no baselined surface touched, no baseline change expected (the notification fixtures only gain a `Z`; the visual suite runs in UTC).

## Slice 4 · built 2026-12-03 (sessions and the outbox tables)

**Deviation from the plan.** `user_outbox_events` moved here from slice 6: `session_outbox_events` and `user_outbox_events` map the one `common` base class `OutboxEvent` (and its `OutboxRelay`), whose three fields became `Instant` in this slice, so the two tables cannot differ.

**What was built.** `V119__sessions_and_outbox_timestamptz.sql` (registered): 16 columns of 7 tables become `timestamptz` (`USING col AT TIME ZONE 'UTC'`, one transaction); H2 `schema.sql` mirrored. Five entities (`Session`, `SessionParticipant`, `GroupSessionRecurrence`, `GroupSessionGenerationItem`, `GroupSessionSettings`), three response DTOs, `OutboxEvent` and `OutboxRelay` from `LocalDateTime` to `Instant`; the generation-queue repository's `:at` parameter and `GroupSessionQueueWriter` (which converted `now` to a local time through the JVM zone) now pass the `Instant` straight through; the cancel paths (`SessionServiceImpl` with its replaceable `Clock`, `RegularSessionCanceller`, `SessionGenerationService`) use instants. `GroupSessionOccurrences` still builds a `LocalDateTime` from a date and a wall-clock time and converts it with the group's zone: that is a wall-clock conversion, not a stored time, and stays. `RecordRequestSizeFilter` builds an `ApiResponse` and waits for slice 7 with it. Census: the whole project compiled unchanged after these edits (no other consumer); the session Spock specs use no `LocalDateTime`.

**Verified.** Real PostgreSQL (the reusable `pgcheck` script on a `pg_dump` copy of the dev database, dropped afterwards): applied in one transaction, 16 of 16 columns identical to the snapshot (count, non-null count, min, max, md5 of the sorted epoch values), all `timestamptz`, no invalid index. New `SessionTimestampsIntegrationTest` (2 tests): a session read and a cancel return `createdAt`, `updatedAt` and `cancelledAt` as instants within 2 minutes of now, and an outbox row gets its creation time and keeps the two relay times across a save and reload. Client: the session, participant and recurrence fixtures made offset-aware (137 lines: `e2e/mocks/handlers/sessions.ts`, 12 constants of `e2e/mocks/fixtures.ts`, `src/features/session/**` and `groups/sessionConfig/fixtures.ts`); Vitest over `features/session` and `groups/sessionConfig` 1 469 passed; `tsc -b` and `eslint` clean; 11 e2e specs that use these mocks: 53 of 54 passed, the one failure (`group-settings`, the Rules textarea) is a flake that fails 2 of 8 alone on the committed state too, filed as **HF-28**.

**Found while testing.** My H2 schema script mis-edited one column (`session_outbox_events.sent_at` doubled `WITH TIME ZONE`, and `user_outbox_events.sent_at` was left alone) because two outbox tables have identical bodies; fixed, the script now replaces by position, and all 30 converted H2 columns of slices 2 to 4 were re-checked correct.

**Not done.** The previous image against the migrated session tables was not run (same mapping as the post tables). The migration on the box. The full `e2e` project was not run for this slice (once at the end of the chain). No mutation check of the new session test.

**Visual-regression expectation:** no baselined surface touched, no baseline change expected (the session fixtures only gain a `Z`; the visual suite runs in UTC).

## Slice 5 · built 2026-12-03 (groups)

**What was built.** `V120__groups_timestamptz.sql` (registered): 14 columns of 8 tables become `timestamptz` (`USING col AT TIME ZONE 'UTC'`, one transaction); H2 `schema.sql` mirrored. Eight entities (`Group`, `GroupMember`, `GroupRole`, `GroupSettings`, `GroupInvitation`, `GroupInvitationInviter`, `GroupJoinRequest`, `GroupPinnedPost`; the `@PrePersist` hooks that stamped `LocalDateTime.now()` now stamp `Instant.now()`), eight response DTOs and `GroupServiceImpl` (its eight `reviewedAt` stamps) from `LocalDateTime` to `Instant`. Census: the whole project compiled unchanged after those edits except `GroupControllerTest` (three builder calls) and `GroupServiceImplSpec` (Groovy, found by grep; 39 uses); the chat service's bootstrap sync reads no group time (only the event envelope's `occurred_at`, already an `Instant`), so it is compatible as-is; no other module consumes a group time. The three group-session tables were converted with the sessions (slice 4).

**Verified.** Real PostgreSQL (the `pgcheck` script on a `pg_dump` copy of the dev database, dropped afterwards): applied in one transaction, 14 of 14 columns identical to the snapshot (count, non-null count, min, max, md5 of the sorted epoch values; 27 groups, 53 members, 22 invitations, 29 join requests), all `timestamptz`, no invalid index. New `GroupTimestampsIntegrationTest`: a group read returns `createdAt` and `updatedAt`, and the member list returns `joinedAt` (stamped by the entity's `@PrePersist`), as instants within 2 minutes of now, through the real request. Group unit tests and the group integration classes: 283 tests pass. Client: the group fixtures made offset-aware (113 lines plus 3: `e2e/mocks/handlers/groups.ts`, 10 constants of `e2e/mocks/fixtures.ts`, `src/features/groups/**`, and the group hook tests of `src/features/feed/hooks` that slice 2 had skipped); Vitest over `features/groups` and `features/feed` 977 passed; `tsc -b` and `eslint` clean; 19 e2e specs that use the group mocks, 89 tests: all passed (the `group-settings` spec of HF-28 passed this time).

**Not done.** The previous image against the migrated group tables (same mapping as the post tables). The migration on the box. The full `e2e` project (once at the end of the chain). No mutation check of the new group test.

**Visual-regression expectation:** no baselined surface touched, no baseline change expected (the group fixtures only gain a `Z`; the visual suite runs in UTC).

## Slice 6 · built 2026-12-03 (users)

**What was built.** `V121__users_timestamptz.sql` (registered): 16 columns of 7 tables become `timestamptz` (`USING col AT TIME ZONE 'UTC'`, one transaction); H2 `schema.sql` mirrored for the 3 tables it defines (`users`, `friend_requests`, `friendships`, `user_preferences`: 9 columns; `user_blocks`, `social_accounts` and `user_sessions` are not in H2). Four entities (`User`, `FriendRequest`, `Friendship`, `UserPreference`), three response DTOs (`UserResponse`, `UserPreferenceResponse`, `FriendRequestResponse`) and `UserServiceImpl` (two stamps) from `LocalDateTime` to `Instant`. `social_accounts`, `user_sessions` and `user_blocks` have no entity any more; they are converted so that no zone-less application table is left. Census: the whole project compiled unchanged except `ChangeEmailIntegrationTest` (one call) and the two Groovy specs found by grep (`UserEmailChangeSpec`, `UserProvisioningSpec`); no auth-impl, session, group or chat code reads a user time (the chat bootstrap and the sync events carry none).

**Verified.** Real PostgreSQL (the `pgcheck` script on a `pg_dump` copy of the dev database, dropped afterwards): applied in one transaction, 16 of 16 columns identical to the snapshot (count, non-null count, min, max, md5 of the sorted epoch values; 221 users, 92 friendships, 55 friend requests, 21 preferences), all `timestamptz`, no invalid index. New `UserTimestampsIntegrationTest`: `GET /api/users/me` returns `createdAt` (stamped by Hibernate) as an instant within 2 minutes of now and `lastLoginAt` exactly as stored (`2026-12-03T10:15:30.123456Z`, not shifted), and `googleAvatarCheckedAt` round-trips; the user unit tests and the user, change-email, Keycloak callback and friend-event integration classes: 512 tests pass. Client: the user, friend request and profile fixtures, and every remaining post, comment, group and session fixture in `features/friends`, `profile`, `home-feed`, `feed` and `shared` made offset-aware (100 lines plus 3 in `e2e/mocks/fixtures.ts`); Vitest over those areas 1 644 passed.

**Found while testing.** `UserProvisioningSpec` needed an explicit `import java.time.Instant` (Groovy does not auto-import `java.time`); the shell halved the backslashes of a regular expression in a heredoc again (fixed with the Edit tool).

**Not done.** The previous image against the migrated user tables (same mapping as the post tables). The migration on the box. The full `e2e` project (once at the end of the chain). No mutation check of the new user test. The sport profile, sport and location fixtures (`mockSportProfiles`, `mockLocation`, `handlers/sport.ts`, `features/location`) are slice 7's.

**Visual-regression expectation:** no baselined surface touched, no baseline change expected (the fixtures only gain a `Z`; the visual suite runs in UTC).
