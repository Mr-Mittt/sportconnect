# C11 · Migrate Post ids to Snowflake IDs
**Status:** `DONE` (2026-12-06) · **Type:** Enhancement (Architecture) · **Filed:** 2026-07-13, during client ticket FEED-0 (moved from the V1 backlog into MVP on 2026-12-06)
**Companion ticket:** `modules/social/group-impl/docs/BACKLOG_V1.md` · A1 (Group/GroupMember — same generator, separate module)

> **Scope change (owner, 2026-12-06, `/feature` "feed region and country"):** this ticket now covers **`Post` only**,
> because the creation-ordered feed cursor needs only the post id. Comments and hashtags moved to **C13** (deferred);
> read every "`Post`, `Comment`, `Hashtag`" below as "`Post`". The JSON-as-string change applies to every place a post
> id leaves the server (`PostResponse.id`, and the `postId` of comments, sessions, seasons and pins, and of any event
> or notification payload); the client changes post ids only. The client counterpart is `client` FEED-14 (same release). First step of the
> chain C11, B8 (feed cursor), B9 (community posts); the chain is described in the plan of `/feature` "feed region and country".
>
> **Two notes below are out of date:** "No production data exists yet" (production has run since 2026-12-05):
> existing posts keep their ids, only new ones get Snowflake ids, and the new ids are far larger so ordering holds.
> And the client change cannot be a later follow-up: server and client must be released together, so the client
> ticket belongs to the same release (client FEED-14).

#### Motivation

`Post`, `Comment`, `Hashtag` (and `PostMedia`/`PostLike`/`PostHashtag`/`CommentLike`) currently use
`@GeneratedValue(strategy = GenerationType.IDENTITY)` / Postgres `BIGSERIAL` — plain sequential
auto-increment. Two real costs of this, surfaced while scoping the client's FEED-0 ticket:

1. **Enumerable ids.** A sequential `postId`/`commentId` lets an authenticated caller infer content
   volume/growth by incrementing (access itself is still permission-gated by existing
   membership/ownership checks — this is an information-disclosure concern, not an authorization
   bypass).
2. **Not safely mergeable across independent generators.** This repo is explicitly
   "monolith-first, microservice-ready" (root `CLAUDE.md`) — if `post`/`group` are ever extracted
   into separate services, two independent auto-increment sequences can collide. Snowflake IDs
   (time + worker-id + sequence, packed into a 64-bit `long`) are collision-free across independent
   generators with no coordination, while staying wire-compatible with the existing `BIGINT` columns
   and every existing FK (`post_id`, `comment_id` etc. — confirmed via the migration changelogs,
   all already `BIGINT`, so **no column-type or FK changes needed anywhere**).

`User` already uses a UUID id (`GenerationType.UUID`) — that split (identity/security-sensitive →
UUID, high-volume content → sequential) was inherited from the earliest migrations (V001 vs. V004+)
with no documented rationale anywhere in the repo (checked `PROGRESS.md`, `documentation/md/`,
module docs, session logs) — this ticket doesn't touch `User`, only the sequential side.

#### Design

**New shared component — lives in `modules/common`, not `post-impl`,** since both this ticket and
the companion Group ticket need the exact same generator (cross-cutting utility, same reasoning
`ApiResponse<T>` and the shared exception types already live in `common`, not duplicated per
domain). This ticket builds it; the Group companion ticket reuses it as-is.

- `com.sportconnect.common.id.SnowflakeIdGenerator` — Hibernate 6.3
  (`org.hibernate.id.IdentifierGenerator` custom implementation, confirmed as the running Hibernate
  version via `bootRun` logs). Packs `(timestamp_ms - customEpoch) << 22 | (workerId << 12) |
  sequence`. Worker id hardcoded to `0` for now — this monolith runs as a single instance today, so
  the classic Snowflake multi-writer coordination problem doesn't exist yet; hardcoding it (rather
  than building config-driven worker-id assignment) avoids solving a problem this deployment doesn't
  have. Revisit only when/if this becomes an actual multi-instance deployment.
- Swap `@GeneratedValue(strategy = GenerationType.IDENTITY)` → the new generator on: `Post`,
  `Comment`, `Hashtag` (client-facing, required). Optionally also `PostMedia`, `PostLike`,
  `PostHashtag`, `CommentLike` for full consistency within this module — these are never serialized
  to the client, so this part is a "nice to have for consistency," not required to unblock anything.
- `IDENTITY` relies on the DB assigning the value *after* insert; a Snowflake id must be assigned by
  the app *before* insert. This is a strategy change, not just an annotation swap — the id needs to
  be set on the entity (via the custom generator, wired the standard Hibernate way) before
  `save()`/`persist()`.
- **JSON safety (the part that actually matters for the client):** a real Snowflake value can exceed
  `Number.MAX_SAFE_INTEGER` (2^53-1) within a few years of any chosen epoch — a JS/TS client parsing
  a raw large integer JSON literal silently loses precision. Twitter's own API solves this by also
  emitting an `id_str` field; the simpler fix here is `@JsonSerialize(using =
  com.fasterxml.jackson.databind.ser.std.ToStringSerializer.class)` directly on the `Long id` (and
  `postId`, `groupId`, `parentCommentId` etc.) fields in `PostResponse`, `CommentResponse`,
  `HashtagResponse`, `PostMediaResponse` — the id becomes a JSON *string* on the wire, not a number.
  **This must ship in the same PR as the generator swap** — shipping the id-format change without
  the serializer change would silently corrupt ids for any client parsing them as JS numbers.
- No production data exists yet (dev-only MVP) — no backfill/migration script needed.

#### Client-side impact — do not skip this note

The client's FEED-0 ticket (`client/docs/BACKLOG_MVP.md`) types `Post.id`, `Comment.id`/`postId`/
`parentCommentId`, `Hashtag.id` as **`number`**, a deliberate decision to proceed with the simplest
correct type for the *current*, still-`BIGSERIAL` backend — made explicitly aware that this ticket
existing would eventually require revisiting it. **When this ticket ships, a follow-up client
ticket must change those fields from `number` to `string`** (matching the `ToStringSerializer`
change above) and fix every downstream callsite: query-key params (`groupFeed(groupId: number)` →
`string`), MSW fixture literals (`id: 123` → `id: '123'`), any numeric id comparisons/sorts, and
test assertions — across FEED-0 itself and everything built on it by then (FEED-1/2/3/6/8/9,
potentially more). `tsc -b` will surface every callsite mechanically (not a silent-bug risk, just
real churn) — file that follow-up ticket in `client/docs/BACKLOG_MVP.md` (or the next client
version's backlog, if MVP is closed by then) when this one is scheduled, don't fold it in here.

#### Out of scope

- `User`'s UUID id — unaffected, not part of this ticket.
- Config-driven multi-worker-id support — hardcoded `workerId = 0` is correct for the current
  single-instance deployment; revisit only if/when this actually runs as multiple instances.
- The client-side type change itself — tracked as a follow-up client ticket once this ships, not
  built here.
- Backfilling existing rows — no production data exists to backfill.

#### Tests

- Unit test for `SnowflakeIdGenerator` itself (uniqueness under rapid sequential calls within the
  same millisecond, monotonic-ish ordering, fits in a signed 64-bit range).
- Update `PostServiceImplSpec`/`CommentServiceImplSpec`/hashtag specs wherever a literal id value
  (e.g. `1L`) is currently asserted — Snowflake-generated ids won't be small sequential numbers
  starting at 1, so any test relying on that needs to assert against the id the generator actually
  returned, not a hardcoded literal.
- Confirm `PostResponse`/`CommentResponse`/`HashtagResponse` serialize `id` fields as JSON strings
  (integration test hitting a real controller, checking the raw JSON body — not just the
  deserialized Java object, which would hide a missing `@JsonSerialize` annotation).

#### Implementation summary (2026-12-06)

Built for `Post` only (scope change above); the client counterpart is FEED-14, released together.

- **Generator:** `common/id/SnowflakeIds` (epoch 2026-01-01Z, `ms << 22 | worker << 12 | sequence`, worker 0, synchronized; the clock never goes back, and an exhausted millisecond borrows the next one), `@SnowflakeId` (a Hibernate `@IdGeneratorType`) and `SnowflakeIdGenerator`. `Post.id` uses it; no column or FK changed (all BIGINT, checked in the census), so old rows keep their ids and sort below the new ones.
- **Wire:** the id is above `Number.MAX_SAFE_INTEGER`, so `PostResponse.id`, `CommentResponse.postId`, `SessionResponse.postId`, `SeasonResponse.postId` and `PinnedPostResponse.postId` write a JSON string (`ToStringSerializer`, `@Schema(type = "string")`). `PinPostRequest.postId` still reads a string or a number (Jackson coerces). `post-api` gains `jackson-databind`; `session-api` and `group-api` get `swagger-annotations` (`compileOnly`).
- **Census:** no event, notification or chat payload carries a post id today; Redis keys `post:{id}:likes/comments` already use text; the client side is FEED-14.
- **Tests:** `SnowflakeIdsSpec` (10: unique, increasing, clock step back, sequence rollover, layout, before-epoch refusal); `PostSnowflakeIdsIntegrationTest` (5, real context and DB: new post id is a string above the safe range with worker 0 and the current time, later post is bigger, read by string id, every DTO writes a string, pin request accepts both). Mutation check: restoring `IDENTITY` and removing the serializer each fail the integration tests. Full `:server:test` green.
- **Not proven here:** PostgreSQL itself (H2 in the tests), two JVMs at once (the primary key would reject a duplicate).
- **Notes:** `documentation/release-notes/SERVER.md` (release with the client FEED-14); `modules/social/post-impl/CLAUDE.md` has the id rule. Next in the chain: B8 (feed cursor).
