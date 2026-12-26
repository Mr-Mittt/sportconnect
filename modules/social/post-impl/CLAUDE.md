# CLAUDE.md — post-impl

Social feed: posts, comments, and likes. Hashtag, share, and user-follow entities are defined
in the DB and as JPA entities but have **no service implementation yet**.

## Dependencies

| From | Why |
|---|---|
| `modules/social/post-api` | PostService + CommentService interfaces + all DTOs |
| `modules/common` | ApiResponse<T>, shared exceptions |
| JTS (via server classpath) | `GeometryFactory` for post geolocation — same pattern as user-impl |
| Spring Security | `@PreAuthorize` for post creation |

**No dependency on `session-api`, by design (SESSION-10/A17).** `session-impl` depends on this
module's `post-api` (to create each session's companion `SESSION_POST` anchor and to call
`CommentService`'s bypass methods) — but not the other way. `PostGate` makes `SESSION_POST`
unconditionally unavailable rather than delegating anywhere; see
`documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md` §7's supersession note for why an earlier,
bidirectional version of this design was reverted same-day.

## Key Classes

| Class | Purpose |
|---|---|
| `PostServiceImpl` | Feed, CRUD, likes; enforces ownership on update/delete; does NOT extract hashtags |
| `CommentServiceImpl` | Comments + nested replies; `mapToResponse()` is recursive |
| `PostRepository` | `findPublicPosts()` = `visibility='public' AND groupId IS NULL` |
| `PostSharePreviewService` + `PostSharePreviewController` | B12: the Open Graph card of a shared post. Uses `PostGate.isAvailable` + `isVisibleTo(post, null)` (nothing else decides), `UserService.getUserSummariesByIds` for the author, `common.share.SharePreviewHtml` for the page and escaping and `PublicBaseUrl` for absolute addresses. Any non-public case or failure is the same generic card (no existence leak); the image is `/earth.png`, never a post picture (a private picture must not leak into a preview) |
| `PostGate` (`access/`) | `ResourceGate<Post>` (A14) — availability + visibility for the single-item paths (`getPostById`, `getPostComments`, `createComment`, `likeComment`, `unlikeComment`, `likePost`, `unlikePost`); list endpoints (`getGroupPosts`, feeds) keep their own pre-query membership checks, untouched by this gate. `SESSION_POST` (SESSION-10/A17) is unconditionally unavailable here — not delegated anywhere, since this module has no `session-api` dependency; `session-impl`'s own `SessionGate` is the real gate, reached only via its comment-proxy endpoints |

## What's Implemented vs. Stubbed

| Feature | Status |
|---|---|
| Post CRUD, likes | Done |
| Comments, comment likes, nested replies | Done |
| Hashtag extraction on post create | Entity + table exist; `incrementUsageCount()` defined but **never called** in createPost |
| Post sharing / `shareCount` | DTO field defined; **no logic, no endpoint** |
| `UserFollow` | Entity + table exist; **no service, no endpoints** |
| `friends` visibility filter | Field accepted; **no friend graph** — behaves like private |

## Endpoints

```
POST   /api/posts                              ROLE_USER
GET    /api/posts/{postId}
GET    /api/share/posts/{postId}               PUBLIC (B12): link-preview HTML for crawlers; real card only for a public USER_FEED post, else the identical generic card, always 200
GET    /api/posts/mine                         caller's own USER_FEED posts by id cursor (B10): topId, bottomId, size
GET    /api/posts/feed                         home feed by id cursor (B8): topId, bottomId, sportId, size, countryId, regionId (B9: community posts only when a country is sent); own + friends' + sport-matched groups' posts, newest created first
GET    /api/posts/group/{groupId}              members only; by id cursor (B10): topId, bottomId, size
PUT    /api/posts/{postId}                     owner only
DELETE /api/posts/{postId}                     owner only
POST   /api/posts/{postId}/like
DELETE /api/posts/{postId}/like
POST   /api/posts/{postId}/comments
GET    /api/posts/{postId}/comments            paginated, root-level only
DELETE /api/posts/comments/{commentId}         owner only
POST   /api/posts/comments/{commentId}/like
DELETE /api/posts/comments/{commentId}/like
```

## Run Tests

```bash
./gradlew :modules:social:post-impl:test
```

## Gotchas

- **`Post.id` is a Snowflake id (C11, 2026-12-06), assigned by the app (`@SnowflakeId`, `common/id/SnowflakeIds`), not by the database.** It is above JS's safe integer range, so every DTO field that carries a post id (`PostResponse.id`, `CommentResponse.postId`, and the `postId` of sessions, seasons and pins) is written as a JSON string (`ToStringSerializer`); a new DTO carrying a post id must do the same. Comment, hashtag and group ids are still BIGSERIAL (C13, group A1).
- **Notification outbox (B7).** `likePost`/`unlikePost`, `createComment` (root or reply) and `likeComment`/`unlikeComment` write a `post_outbox_events` row through `PostOutboxWriter`, in the caller's own transaction; `PostOutboxRelayJob` publishes the rows to `sportconnect.events` (routing keys in `PostEventTypes`, payloads in `post-api`'s `api/event`). The emit calls sit in the **public** methods only, never in the shared `doLikePost` / `doCreateComment` / `doLikeComment`, because the session bypass methods use those too and must stay silent (a `SESSION_POST` knows nothing about its session; `session-impl` writes its own events, SESSION-96). Nothing is written for the actor's own post or comment, nor for a `GROUP_SYSTEM` post. Adding an emit to a shared `do*` helper would notify twice. `CommentService.likeSessionComment` / `unlikeSessionComment` return the comment author's id (SESSION-96) so that `session-impl` can write its own like events; the post module itself still writes nothing for them.
- `PostService.getDistinctCommenterIds(postId)` (B7) is one `SELECT DISTINCT` over the post's active `USER` comments (replies included, `SESSION_SYSTEM` excluded). It leaves `PostGate` on purpose (ids only, no caller, no controller), like the broadcast reads.
- Double-like is blocked by both a unique DB constraint AND a `BadRequestException` in the service — keep both.
- `PostMedia.thumbnailUrl` is only set when the URL string contains `"video"` — all other media gets a null thumbnail.
- Location uses the same JTS pattern as user-impl: `longitude=X, latitude=Y`, SRID 4326.
- **A21: a `USER_FEED` post with no sport is author-and-friends only, whatever its `visibility` says** (`PostGate.isOwnerOrPublicOrFriend`: owner, then `private` is owner-only, then `sportId == null` needs an accepted friend, then `friends` / `public`). So a stranger or an anonymous reader gets 403 `POST_FORBIDDEN` on `GET /api/posts/{id}` and its comments (B11) and the generic share card (B12). A post with a sport keeps the `visibility` rule. B9 only allows a country or region target on a post with a sport, so `sportId == null` already means no target. A test that needs a public post readable by anyone must give it a sport.
- `visibility='friends'` is enforced (A14, via `PostGate` + `UserFriendService.areFriends`) on the 5 single-item paths listed above, and (B8, 2026-12-06) in the home feed: a friend's `USER_FEED` post shows there when it is `public` or `friends`, never `private`; the caller's own posts show whatever their visibility. The own-posts (`/mine`) and group-posts lists (B10: by id cursor, the shared `loadCursorPage` in `PostServiceImpl`) still do not select on visibility.
- **`PostType.SESSION_POST`** (SESSION-10/A17) is a throwaway comment-thread anchor for a `Session` — `PostServiceImpl.createSessionPost` (internal only, spoof-guarded in `createPost`, unconditionally rejected in `updatePost`/`deletePost` same as `GROUP_SYSTEM`) always builds it with `groupId = null`, even for a group-linked session. That's deliberate, not an oversight — it's what keeps it out of every feed/group-post query with zero query changes (`findPublicPosts` and the home-feed queries (`findFeedNewest`, `findFeedNewerThan`, `findFeedOlderThan`) filter on `postType`; the group-post reads (`findGroupNewest`, `findGroupNewerThan`, `findGroupOlderThan`, B10) never match a null `groupId`). Never give it a real `groupId`.
- **`CommentService` has four bypass methods** (`createSessionComment`, `getSessionPostComments`, `likeSessionComment`, `unlikeSessionComment`) that skip `PostGate` entirely — same shape as `createSystemPost` bypassing `createPost`'s validation. They're callable by anything in the Spring context (no framework-level restriction), but are meant only for `session-impl` to call after doing its own authorization. Don't wire a controller to them directly — that would defeat the whole point of `SESSION_POST` being unreachable via `/api/posts/**`. The precheck isn't just "post exists": it requires `postType == SESSION_POST`, and `likeSessionComment`/`unlikeSessionComment` additionally take an explicit `postId` and reject a `commentId` whose real parent post doesn't match it — without that second check, a caller authorized for one session could like/unlike a comment on a *different* session's thread by id alone (a real IDOR caught post-ship, not a hypothetical).
- **`Comment.commentType`** (SESSION-21, `CommentType.USER`/`SESSION_SYSTEM`, `V057`) is the
  comment-level twin of `PostType.GROUP_SYSTEM` — a discriminator so a server-written entry in a
  session's thread is distinguishable from a user's own comment. `CommentService
  .createSystemSessionComment`/`createSystemSessionComments` are the only writers (a fifth and
  sixth bypass method, same `SESSION_POST` precheck; the batch one validates every `postId` in one
  query and inserts in one `saveAll`, for `SessionGenerationService`'s 200-per-pass batches).
  `CreateCommentRequest` deliberately has **no** type field, so unlike `GROUP_SYSTEM` there's
  nothing for a caller to spoof and no `createComment` guard is needed. Three guards do exist, all
  unconditional like their `GROUP_SYSTEM` counterparts: a system entry can't be deleted (checked
  *before* `deleteComment`'s ownership check — its nominal author is the session creator, who would
  otherwise pass), replied to, or liked. The system write path skips `addToPreviewCache` and
  `updateLastInteractionAt` on purpose (both only matter for feed surfaces a `SESSION_POST` can't
  reach, and the former does a cross-domain call per row) but **does** increment the Redis
  comment-count key — that key's DB fallback counts system rows, so skipping it would make the
  cached count disagree with the uncached one.
- **`PostService` has the same bypass shape for the post itself** — `likeSessionPost`/`unlikeSessionPost`, same `requireSessionPost` postType check, same "don't wire a controller to them" rule. No secondary-id cross-check needed there (unlike the comment methods) — there's no second id involved, just `postId`.
- **Pictures on posts (B13).** `PostPictureService` owns them: `validate` (limit 10, no `mediaUrls`, no ids on `GROUP_BROADCAST`, no duplicates), `alignBuckets`, `replace`, `releaseAll`, `resolve`. A `PostMedia` row is a legacy URL row or a `media_id` row (V141, check: one of the two). **Bucket rule:** private when the post is not `USER_FEED` or has no sport, public when a `USER_FEED` post has one; it follows the sport only, never `visibility`. **Strip rule (read):** a private picture is listed only for the author, a friend of the author (`USER_FEED`) or a member of the group (`GROUP_POST`); for anyone else who can read the post `media` is empty, and the post itself is not hidden. `resolve(posts, viewer)` runs once per page (two batched `getUrls` calls, at most one friends read and one member-groups read); every `mapToResponse` takes its result. **`createPost` and `updatePost` are not `@Transactional`** on purpose: `MediaService.changeBucket` suspends the caller's transaction and works on committed rows, so the moves run first and the body runs in a `TransactionTemplate`. An edit locks the post row (`findByIdAndIsActiveTrueForUpdate`) and answers `409 POST_CHANGED_RETRY` when the sport or picture list differs from what the moves assumed; a failed edit moves the pictures back to match the saved post (best effort). Never call `changeBucket` after a `claim` of the same picture inside one transaction (self-deadlock). `mediaIds: null` on an edit leaves pictures alone, `[]` removes them. Known weak point: a move that succeeded before a later failure can leave a picture in the other bucket until the next edit; reads stay correct because the strip rule follows the post.
- **Every user-reachable throw is a coded exception (A18), with the status the availability-vs-visibility rule demands:** gate 404 `POST_NOT_FOUND` / 403 `POST_FORBIDDEN` (via the coded `ResourceGate.require` overload), permission failures 403, "already/not liked" and "second active broadcast" 409, input and type-rule failures 400. New throw sites must register a code in `documentation/md/ERROR_CODES.md` § post; `PostErrorCodesIntegrationTest` is the real-pipeline check.
- **System entries carry a code (SESSION-GL-63).** `Comment` and `Post` have a nullable `systemCode` (`SystemCode`, `post-api`) and `systemParams` (jsonb, string map), written by `createSystemSessionComment(s)` and `createSystemPost` next to the English `content` and returned in `CommentResponse` / `PostResponse`; the client shows its own en/vi sentence for the code and falls back to `content`. A row written before V091 has no code. A new `SystemCode` value is a client-visible enum (CLIENT-NOTIF-4 rule).
- **`PostService.getActiveBroadcastContents(groupIds)` and `getActiveBroadcastCreatedAt(groupIds)` (B26) are the only reads that leave `PostGate`** (the second is the light step: only when each group's newest active broadcast was created, chunked by 1,000 ids). `getActiveBroadcastContents` returns the **text** of each group's newest active broadcast (no author, no time, no user lookup) for a caller who may not be a member, for the group-impl suggested-groups list. It takes no caller, so it first keeps only the ids `GroupService.getPublicActiveGroupIds` confirms are public and active: the broadcast of a private or inactive group never leaves, whoever passes the id. It is not wired to any controller of this module, and `GET /api/posts/{id}`, the group feed and the comments stay members-only (`SuggestedGroupsIntegrationTest` proves both).
