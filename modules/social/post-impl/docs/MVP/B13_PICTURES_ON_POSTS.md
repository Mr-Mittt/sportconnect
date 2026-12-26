# B13 · Pictures on posts (server)

**Status:** `DONE` (2026-12-25)
**Type:** New Feature
**Depends on:** MEDIA-5 (media backlog)
**Needed by:** CLIENT-MEDIA-4 (client backlog)
**Review gate:** this ticket fixes the data model; stop and review with the owner before CLIENT-MEDIA-4 builds on it.
**Filed:** 2026-12-25, from `/feature media "Allow post image"`. Supersedes the V1 idea C2.

## What it does

- **Write:** create and edit take `mediaIds`, an ordered list of at most 10. More than 10 is the coded 400 `POST_MEDIA_LIMIT`; an id that is not the caller's or not `READY` is `POST_MEDIA_NOT_ALLOWED`. Raw `mediaUrls` from a client is refused (nothing could upload before, so nothing legitimate sends it). Pictures are claimed in the post's own transaction.
- **Bucket rule (owner):** a `USER_FEED` post **with a sport** gets public pictures (the server cannot hold a region without a sport, `POST_TARGET_NOT_ALLOWED`). A `USER_FEED` post **with no sport** gets private pictures, visible to the author and friends. Group posts get private pictures, visible to members through the existing gate. The bucket follows the sport only, never the post's `visibility`. When the uploaded purpose disagrees with the final post, `changeBucket` (MEDIA-5) fixes it when the post is saved.
- **Edit:** add and remove pictures, total at most 10, order is the selection order. A sport change that flips the audience moves all of the post's pictures with `changeBucket`; if the move fails the edit is refused (503) and nothing changes. A removed picture or a deleted post releases its media; the sweep deletes the objects.
- **Data:** `post_media.media_id uuid` (nullable for legacy rows) with a partial index; `media_url` and `thumbnail_url` stay for legacy rows. Migration plus the H2 mirror.
- **Read:** URLs are resolved in two batched `getUrls` calls per page (full and thumb), so no N+1. A private picture is returned only to the author or a friend: friends come from one `getAcceptedFriendIds` call per request, only when the page needs it. Everyone else, including a stranger reading a public sportless post by link (B11), gets the post without its pictures. (A21 later makes that post unreadable to them altogether.)

## Consumer census

`CreatePostRequest.mediaUrls`; the client's `CreatePostPayload.mediaUrls` and its MSW handlers (updated by CLIENT-MEDIA-4); `PostMediaResponse` keeps its fields (compatible as-is); the B8 feed query and the B12 share card are unaffected.

**Account lifecycle:** create and edit are refused for a deactivated caller by the request filter. A deactivated author's pictures still display (a display lookup).
**Notification use case:** none. **Error codes:** both new codes go in `documentation/md/ERROR_CODES.md`; the en/vi copy is in CLIENT-MEDIA-4.

**Out of scope:** `PostGate` changes (A21), the B12 share card, comment pictures, chat media and video.

**Tests:** a MinIO integration test through MockMvc: author, friend, stranger and non-member reads, the 10-picture limit, edit add and remove, the sport-flip move. A real-PostgreSQL test for the flip racing a concurrent claim. Mutation checks on the bucket rule and the strip rule. Not provable here: real R2.

## Delta (MEDIA-5 as built, 2026-12-25)

- `MediaService.changeBucket(mediaId, ownerId, toPublic)` takes the **owner id** as well (the picture's owner must be the caller; another owner's id is `MEDIA_NOT_FOUND`).
- It **suspends the caller's transaction** (`NOT_SUPPORTED`) because it calls the object store. Call it **before or after** the post's own transaction, and **never after a `claim` of the same picture in the same transaction**: the move's update would wait on the row lock that transaction holds and deadlock with itself.
- It moves a `READY` or `ATTACHED` picture; `PENDING` is `MEDIA_NOT_READY`, a released or deleted one is `MEDIA_EXPIRED`. Moving to the bucket the picture is already in is a no-op.
- The old objects are deleted by the sweep after a 15 minute grace, not at once; a public-to-private move does not purge Cloudflare's cache.

## Delta (picture-only post, 2026-12-26, owner)

A post may have pictures and no text. `CreatePostRequest.content` lost `@NotBlank` (still `@Size(max = 5000)`); `PostServiceImpl.requireContentOrPictures` refuses a missing or blank text only when the post has no picture after the request (`POST_CONTENT_REQUIRED`, 400), on create and on edit (an edit that keeps the pictures may clear the text; one that removes the last picture and the text is refused, nothing changes). A picture-only post stores `""` (the `content` column stays `NOT NULL`, no migration). Consumer census: the share preview already falls back to its generic line for an empty text (compatible as-is); hashtag extraction of `""` yields nothing (compatible); comments and `CreateCommentRequest` keep their `@NotBlank` (not touched); the client composer (CLIENT-MEDIA-4) and its MSW create handler are updated in the same change; `PostText` draws nothing for `""`. Tests: `PostServiceImplSpec` (3 blank forms refused, picture-only saves `""`), `PostPicturesIntegrationTest` (create, missing `content`, neither refused, edit clearing the text, edit clearing both refused); mutation "no refusal" killed.

## Implementation summary (2026-12-25)

### Design as approved
Create and edit take `mediaIds` (at most 10, ordered). The bucket follows the sport only: private for a `GROUP_POST` and a sportless `USER_FEED` post, public for a `USER_FEED` post with a sport, whatever `visibility` says. A private picture is listed for the author, a friend of the author (user posts) or a member of the group (group posts); everyone else who can read the post gets it with `media` empty. Reads resolve URLs once per page. `GROUP_BROADCAST` carries no pictures (owner-approved at the plan gate).

### What was built
- **Media:** `MediaService.claim(mediaId, ownerId, Set<MediaPurpose>)` (one atomic `purpose IN` update, same failure reasons as the single-purpose claim). Needed because `changeBucket` leaves a row's purpose as uploaded while `claim` demanded it.
- **Schema:** V141 `post_media.media_id` (nullable), `media_url` nullable, check that one of the two is set; H2 mirror updated.
- **`PostPictureService`:** `validate`, `alignBuckets`, `replace`, `releaseAll`, `mediaIdsOf`, `resolve`, plus the static `arePrivate` and `carriesPictures`.
- **`PostServiceImpl`:** `createPost` and `updatePost` are orchestrators (moves first, then the body in a `TransactionTemplate`), `deletePost` releases pictures, `mapToResponse` takes a per-page `mediaByPostId`. An edit locks the post row and refuses a stale base with `409 POST_CHANGED_RETRY`; a failed edit moves the pictures back to match the saved post (best effort).
- **Errors:** `POST_MEDIA_LIMIT`, `POST_MEDIA_NOT_ALLOWED`, `POST_CHANGED_RETRY` (in `ERROR_CODES.md`; en/vi copy is CLIENT-MEDIA-4).

### Deviations from the plan
- The `claim` Set overload and the third code `POST_CHANGED_RETRY` were not in the first sketch; both follow from the design (purpose mismatch after a move; two edits racing on the same post).
- `@OrderBy("displayOrder ASC, id ASC")` and `@BatchSize(50)` on `Post.media`: the order of pictures is part of the contract, and the batch size keeps the page read at a few queries.
- Known weak point (as planned): a move that succeeded before a later failure can leave a picture in the other bucket until the next edit. Reads stay correct because the strip rule follows the post, not the bucket.

### Consumer census
- `CreatePostRequest.mediaUrls`: now refused when non-empty (`POST_MEDIA_NOT_ALLOWED`); the client's `CreatePostPayload.mediaUrls` is unused by any composer today; CLIENT-MEDIA-4 owns the change (Delta added there).
- `PostMediaResponse`: same fields, compatible as-is. `PostResponse.media`: now filled from `media_id` rows, compatible as-is.
- `mapToResponse` (private) and its 9 call sites: updated. `PostMedia.mediaUrl` nullability: the entity, the V141 check and the H2 mirror updated; no query names the column.
- `MediaService` implementers (two race-test doubles): updated. Share card (B12): untouched, never shows a picture.

### Tests and what they proved
- **Spock:** `PostPictureServiceSpec` (new: bucket-rule matrix, validation, replace, strip-rule matrix, page cost), 14 new `PostServiceImplSpec` features (create/edit/delete orchestration, no move when nothing changes, stale base 409 and re-alignment, a failed re-alignment never hiding the original error, non-author moves nothing), 3 new `MediaServiceImplSpec` features. `post-impl` 278, `media-impl` 109, 0 failures.
- **IT with real MinIO:** `PostPicturesIntegrationTest`, 13 tests (see the IT-changes report below).
- **Real PostgreSQL:** `PostPicturesPostgresRaceTest`, 2 tests: two edits changing the sport at once end with the picture in the bucket of the saved post and exactly one `POST_CHANGED_RETRY`; two posts claiming one picture, one wins, the loser leaves no post.
- **Full `:server:test`:** 1648 tests, 0 failures.
- **Mutation checks (6, all killed):** stale check off (race test), row lock removed (race test, after adding a second meeting point inside the transactions: the first attempt survived), bucket rule ignoring the sport (Spock), strip rule off (IT), friend check always true (Spock), delete keeping pictures (Spock). Source residue checked clean.
- **Not proven:** real R2 and Cloudflare caching, two real server instances, the storage copy inside the race test (the test flips the bucket column the real mover flips), `EXPLAIN` of the post read on a large table, `./gradlew :server:bootRun` against the dev database by hand.

### IT changes
- **Added** `server/src/test/java/com/sportconnect/integration/PostPicturesIntegrationTest.java` (real MinIO, MockMvc): public sport post visible to author, friend, stranger and anonymous with an unsigned URL that fetches; sportless post private, signed URL works for author and friend and the bare URL is refused, stranger and anonymous get the post with no media; group post private, member sees it, non-member 403; feed and `/mine` pages carry media; more than 10 refused with nothing created; raw URLs and a duplicate refused; another user's picture `MEDIA_NOT_FOUND` and a reused picture 409 with only one post; a picture uploaded for the other audience is moved at save; a sport change flips public to private and back, objects present in the new bucket, old ones still inside the grace; a failed move refuses the edit and changes nothing (503, post as before); edit adds, removes, reorders, a missing `mediaIds` leaves pictures, `[]` removes all and releases them; a non-author edit refused and no picture touched; delete releases pictures.
- **Added** `server/src/test/java/com/sportconnect/social/post/service/PostPicturesPostgresRaceTest.java` (real PostgreSQL, two threads): the two races above.
- **Updated** `GroupPicturePostgresRaceTest` and `UserProfilePicturePostgresRaceTest` (test doubles implement the new `claim` overload) and `server/src/test/resources/schema.sql` (`post_media`).
