# Post Module — V1 Feature Backlog

**Version:** V1  
**Module:** `modules/social/post-impl`  
**Last updated:** 2026-06-30  
**Prerequisite:** All MVP tickets (A1–A4, B1–B6) must be `DONE` before starting V1.

---

## How to use this file

- Pick the first `TODO` ticket in the implementation order
- Mark it `IN PROGRESS` at the start of the session
- Mark it `DONE` when implementation + tests are complete
- Use `/workon post v1` to resume

---

## IDEA Section — All Deferred from MVP

Everything below was discussed during the Post MVP brainstorm (2026-06-30) and explicitly deferred. Review this section when planning V1 to ensure nothing is missed. Each item becomes one or more tickets once V1 planning begins.

---

### Media Support

> **2026-12-14 (`/feature media`): the AWS S3 / Lambda wording in this section is superseded.** Storage is Cloudflare R2 (hosting moved to Oracle). The upload pipeline (C1: presigned PUT, confirm, EXIF strip by re-encoding, variants, cleanup) is delivered by **MEDIA-1** in `modules/media/docs/BACKLOG_MVP.md`; C2 and C3 below reuse it (the private bucket, signed reads) and wait on MEDIA-1; the malware scan is MEDIA-2. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md`. The first users of the pipeline are avatars and covers (U30, B35).

**Post media (images + videos)**  
`PostMedia` entity and `post_media` table already exist. MVP posts are text-only. V1 adds full media support:
- Switch from raw `mediaUrls: List<String>` to a presigned S3 URL upload flow (`POST /api/media/upload-url` returns presigned URL + `mediaId`; client uploads directly to S3; server stores resolved URLs)
- Client sends `mediaId` list in `CreatePostRequest` instead of raw URLs
- `mediaType` declared by client (`image` or `video`) — server validates enum
- Max 10 media items per post
- Video: server-side or Lambda-triggered thumbnail generation (store `thumbnailUrl` in `PostMedia`)
- Image: resize to multiple sizes (thumbnail, medium, full) via Lambda on S3 upload event

**Comment image**  
MVP comments are text-only. V1 adds a single image per comment:
- Add `media_url VARCHAR(500)` column to `comments` table (Liquibase migration)
- Add `mediaUrl` field to `CreateCommentRequest` and `CommentResponse`
- Same presigned S3 upload flow as post media
- Image only (no video for comments)

**EXIF metadata strip**  
When images are uploaded, strip EXIF data to remove GPS coordinates, device info, and other privacy-sensitive metadata. Implement as part of the S3 Lambda processing pipeline triggered on upload.

**Async malware scanning**  
After file lands in S3, trigger a Lambda that runs ClamAV (or AWS GuardDuty Malware Protection) on the file. If infected: delete from S3, invalidate the `mediaId` in DB, notify the user. Do NOT block upload — scan runs async after accepting.

---

### Comment Features

**Comment quote**  
Allow a user to quote (reference) an existing comment or reply when writing a new comment:
- Add `quoted_comment_id BIGINT` (nullable, FK → `comments.id`) to `comments` table (Liquibase migration)
- Add `quotedCommentId` to `CreateCommentRequest` (optional)
- `CommentResponse` embeds a `quotedComment` snippet (author + truncated content, max 100 chars)
- If the quoted comment is soft-deleted, show "This comment has been deleted" placeholder
- Either root comments or replies can be quoted
- Validate `quotedCommentId` exists (not necessarily active — show placeholder if deleted)

---

### Post Features

**Post sharing / repost**  
`post_shares` table already exists in V004. MVP deferred all sharing logic:
- **Re-post to own feed** — creates a new `USER_FEED` post referencing the original (`original_post_id` field)
- `POST /api/posts/{postId}/share` — records a share event, returns updated `shareCount`
- `shareCount` in `PostResponse` derived from `COUNT(post_shares WHERE post_id = ?)` (currently always 0)
- Decide: can users share GROUP_POSTs to their personal feed? (TBD during V1 planning)

**Visibility enforcement**  
`visibility` field is stored (`public`, `friends`, `private`) but unenforced in MVP. V1 enforces:
- `public` — visible to everyone in feed, hashtag browse, search
- `friends` — visible only to ACCEPTED friends + the author; filtered out of public feed, search, hashtag results for non-friends
- `private` — author only; never appears in anyone else's feed
- Requires friendship system (MVP B1) to already be in place
- Update all feed and search queries to apply visibility filter based on caller's relationship to the post author

---

### Performance

**Personalized feed caching**  
MVP B2 fetches the personalized feed from DB on every request. At scale (many friends, many groups) this becomes expensive. V1 caches each user's feed:
- On `createPost()`: fan-out the post to each follower/friend's Redis feed list (Sorted Set keyed by `user:{userId}:feed`, score = `last_interaction_at`)
- On feed load: read from Redis Sorted Set; fall back to DB query if cache miss
- Invalidate on `deletePost()`, `likePost()`, `createComment()` (updates `last_interaction_at` score)
- Fan-out is async (publish to Redis Pub/Sub or a queue; a background consumer writes to each friend's feed list)
- Cap feed list at 500 most recent entries per user

---

### Real-Time

**Real-time comments on post detail popup**  
When a user opens a post detail popup, new comments and likes should appear without refreshing:
- **Server:** Spring WebSocket + STOMP. Add `websocket` dependency to `server/build.gradle` (already listed as planned in PROGRESS.md).
- **Broker:** Redis Pub/Sub as the WebSocket message broker (scales across server instances).
- **Topic per post:** `/topic/post/{postId}` — broadcast `CommentResponse` when a new comment is created.
- **Client:** subscribe to `/topic/post/{postId}` on popup open; append incoming comments to the list; unsubscribe on popup close.
- Events to broadcast: `COMMENT_CREATED`, `COMMENT_DELETED`, `LIKE_UPDATED` (with new count).
- Also broadcast `like_count` updates when `likePost()` / `unlikePost()` is called on a post currently being viewed.

---

### Hashtag Display

**Explore / hashtag browse page**  
MVP ticket B5 implements hashtag extraction + trending + suggest + posts-by-hashtag endpoints. The display surface (where users browse/click hashtags) was deferred:
- Decide during V1 planning: dedicated `/explore` page, trending sidebar widget, or inline hashtag feed within the main feed
- Frontend: clicking a `#tag` in post content navigates to `GET /api/posts/hashtag/{tag}` results
- Frontend: trending hashtags widget (calls `GET /api/hashtags/trending`)
- Consider: hashtag following — user follows a hashtag, posts with that tag appear in their feed

---

## Implementation Order

*(C1–C10 below are still at the IDEA stage, order TBD. C11 and C12 are fully specified and ready to
start, in that order — C12 depends on C11, see C12's Motivation section.)*

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | C11 | Migrate Post ids to Snowflake IDs | moved to the MVP backlog (2026-12-06) |
| 2 | C12 | Cursor pagination for feed-shaped endpoints | `TODO` |
| 3 | C1 | Presigned upload flow (superseded: delivered by MEDIA-1, media backlog, on Cloudflare R2) | `IDEA` |
| 4 | C2 | Post media (images + video); images superseded by B13 (MVP backlog, 2026-12-25), video still open | `IDEA` |
| 5 | C3 | Comment image; waits on MEDIA-1 | `IDEA` |
| 6 | C4 | Comment quote | `IDEA` |
| 7 | C5 | Visibility enforcement | `IDEA` |
| 8 | C6 | Post sharing / repost | `IDEA` |
| 9 | C7 | Real-time comments (WebSocket) | `IDEA` |
| 10 | C8 | Personalized feed caching (Redis fan-out) | `IDEA` |
| 11 | C9 | EXIF strip + async malware scan | `IDEA` |
| 12 | C10 | Hashtag explore / browse page | `IDEA` |
| 13 | C13 | Migrate Comment and Hashtag ids to Snowflake IDs | `TODO` (deferred, not scheduled) |

---

## Tickets

*(C1–C10: to be written with full detail during V1 planning. Reference the IDEA section above for scope and design decisions already made.)*

### C11 · Migrate Post ids to Snowflake IDs
**Moved to the MVP backlog on 2026-12-06:** [C11](MVP/C11_MIGRATE_POST_IDS_TO_SNOWFLAKE_IDS.md) (posts only; the comment and hashtag part is C13 below).

---

### C12 · Cursor pagination for feed-shaped endpoints
**Status:** `TODO` · **Type:** Enhancement (Architecture) · **Filed:** 2026-07-13, during design
review following client ticket FEED-0
**Depends on:** `C11` (must ship first — see Motivation)
**Full design:** `documentation/md/CURSOR_PAGINATION_MIGRATION.md`

> **Scope note (2026-12-06):** the home feed (`GET /api/posts/feed`) is done earlier, in the MVP ticket **B8**, with a
> `topId` / `bottomId` cursor (creation order, ids only) instead of the compound cursor designed here. This ticket keeps
> the other feed-shaped endpoints; reconcile the `CursorPage` shape with B8's at pickup.
> **Scope note (2026-12-06, owner):** `/group/{groupId}` and `/mine` are taken out into the MVP ticket **B10** (with client FEED-17); this ticket keeps `/broadcast` and `/hashtag/{tag}`.

#### Motivation

`GET /api/posts/feed`, `/mine`, `/broadcast`, `/hashtag/{tag}`, `/group/{groupId}` all return
Spring Data `Page<PostResponse>` backed by offset `Pageable`. Wrong shape for infinite scroll, for
three concrete reasons (full detail in the design doc):

1. `Page.getTotalElements()` forces a `COUNT(*)` on every request — pure waste, since an
   infinite-scroll UI never renders "page N of M."
2. Offset pagination drifts under concurrent writes: a post inserted between two scroll fetches
   shifts the `OFFSET`, causing duplicate or skipped posts on the client's next fetch. This is a
   correctness bug, not just a perf concern.
3. `OFFSET` scan cost grows with scroll depth — the opposite of the desired infinite-scroll UX.

**Why this depends on C11:** a cursor built from the current `BIGSERIAL` id would encode a raw
sequential value into an (in principle client-persisted/bookmarked) opaque cursor string. If C11
lands afterward, every id already in circulation switches numeric range/ordering relative to
newly-generated Snowflake ids at the migration boundary, breaking any cursor issued before the
switch. Sequencing C11 first means C12 is designed against the final id scheme from day one, with
no transitional cursor format to support.

#### Design

- New shared `com.sportconnect.common.dto.CursorPage<T>` (`record CursorPage<T>(List<T> content,
  String nextCursor, boolean hasMore)`) in `modules/common`, replacing `Page<PostResponse>` as the
  return type on the five endpoints listed above. Same "lives in `common`" reasoning as
  `ApiResponse<T>` and C11's `SnowflakeIdGenerator` — shared across whichever domains need it, not
  duplicated per-module.
- `nextCursor` is an opaque, base64-encoded string. The client never parses or constructs it —
  only round-trips it back as a query param on the next fetch.
- Per-endpoint cursor encoding (internal, can change without breaking the client contract as long
  as the string stays opaque):
  - `/mine`, `/broadcast`, `/hashtag/{tag}`, `/group/{groupId}` — all order by creation, so once
    C11 ships, the Snowflake `id` alone is already collision-free and time-ordered. Cursor encodes
    just `id`.
  - `/feed` (`findPersonalizedFeed`) — orders by `lastInteractionAt`
    (`PostRepository.updateLastInteractionAt()` bumps it independently of id on new
    likes/comments), which drifts from id/creation order. Cursor encodes the compound
    `(lastInteractionAt, id)`, with `id` as the tie-breaker for equal timestamps.
- Repository queries change from `Pageable`-based `findBy...` derived queries /
  `@Query(...Page<Post>...)` to explicit keyset `@Query`s: `WHERE (sort_key, id) < (:lastSortKey,
  :lastId) ORDER BY sort_key DESC, id DESC LIMIT :size` (parameterized `LIMIT`, no `Pageable`, no
  `COUNT` query).
- New composite indexes to back the keyset seek: `(created_at, id)` for the four creation-ordered
  endpoints (may already be adequately served by an existing `id`/`created_at` index — check
  before adding a redundant one) and `(last_interaction_at, id)` for the feed.
- Controllers: `page`/`size` query params → `cursor` (optional, absent = first page) + `size`;
  response body changes from `ApiResponse<Page<PostResponse>>` to
  `ApiResponse<CursorPage<PostResponse>>`.

#### Client-side impact — do not skip this note

Breaking response-shape change for every `useInfiniteQuery` hook FEED-0 built:

- `PageResponse<T>` (`client/src/features/feed/types.ts`) → `CursorPageResponse<T>` matching
  `CursorPage<T>`'s JSON.
- `getNextPageParam()` (`client/src/features/feed/pagination.ts`) changes from
  `PageResponse<T> => number | undefined` (reading `.number`/`.last`) to
  `CursorPageResponse<T> => string | undefined` (reading `.nextCursor`/`.hasMore`). Its dedicated
  `pagination.test.ts` gets rewritten against the new shape.
- `usePersonalFeed`/`useGroupFeed`/`usePostsByHashtag`/`useActiveBroadcasts`'s `pageParam` becomes
  a cursor string instead of a page number; initial fetch passes no cursor.
- `e2e/mocks/handlers/feed.ts` MSW fixtures need the same shape change.
- File the actual client-side ticket when C12 is scheduled (in whichever client backlog is open by
  then), matching the pattern C11 used — don't fold the client change into this ticket.

#### Out of scope

- `GET /api/posts/{postId}/comments` — also offset-paginated today, but per-post comment volume is
  bounded, so the `COUNT(*)`/drift cost is far less pressing than the feed endpoints. Separate
  future ticket if comment volume ever justifies it.
- `group-impl`'s own paginated endpoints (`getUserGroups`, `getGroupMembers`,
  `getGroupJoinRequests`, `getGroupInvitations`, etc.) — bounded, low-volume lists, not
  infinite-scroll feed surfaces. Not touched by this ticket.
- V1 `C8` (Redis feed caching) — orthogonal (caching decides *where* the feed is read from, this
  ticket decides *how* a page of it is bounded); can land independently, either order.
- Backfilling a cursor-compatible index for any existing production data — no production data
  exists yet (dev-only MVP).

#### Tests

- Repository-level test proving no duplicate/skipped rows when a row is inserted between two
  cursor fetches (the concrete correctness bug offset pagination has today) — insert a row
  mid-pagination in the test and assert the second page's cursor still resumes correctly.
- Unit test for the cursor encode/decode round-trip (both the simple `id`-only cursor and the
  compound `(lastInteractionAt, id)` cursor for `/feed`), including a malformed/tampered cursor
  input returning a clean 400 rather than a raw parse exception leaking internal shape.
- Update `PostServiceImplSpec` wherever a test currently asserts against `Page<PostResponse>`
  (`.getTotalElements()`, `.getTotalPages()`, `.getContent()`) to assert against `CursorPage`
  (`.content()`, `.nextCursor()`, `.hasMore()`) instead.
- Confirm `hasMore: false` / `nextCursor: null` on the last page for all five migrated endpoints.

---

### C13 · Migrate Comment and Hashtag ids to Snowflake IDs
**Status:** `TODO` (deferred, not scheduled) · **Type:** Enhancement (Architecture) · **Filed:** 2026-12-06, owner decision during `/feature` "feed region and country": the creation-ordered feed needs only post ids, so C11 was narrowed to `Post` and this part was split off
**Depends on:** `C11` (reuses its `SnowflakeIdGenerator` and the string-id convention)

#### What it does

Applies the same change as C11 to `Comment` and `Hashtag`: the app assigns the id before insert with `SnowflakeIdGenerator`, and every place these ids leave the server is a JSON string (`CommentResponse.id` / `parentCommentId`, `HashtagResponse.id`, the comment id in session comment events and in notification payloads that reach the client). Existing rows keep their ids. Optionally `PostLike`, `CommentLike`, `PostHashtag`, `PostMedia` for consistency (never sent to the client).

Why it was split off: comment ids reach more places than post ids (session comment events, notifications, comment likes, the comment code on the client) and nothing in the feed needs them; hashtag ids are internal, since the client uses tag names. The reasons in C11's Motivation still hold (ids that can be counted; no clashes if services are split), so this stays on the backlog.

**Client:** comment and hashtag ids change `number` to `string` (types, query keys, MSW fixtures, comparisons, tests); file the client ticket when this is scheduled, and release server and client together.

**Out of scope:** `Post` (C11), groups (group-impl A1), `User`.

**Tests:** as C11: the generator is already covered; add integration checks that comment and hashtag ids are JSON strings in the raw body, and update specs that assert literal ids.
