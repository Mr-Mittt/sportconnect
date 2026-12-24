# B13 · Pictures on posts (server)

**Status:** `TODO`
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
