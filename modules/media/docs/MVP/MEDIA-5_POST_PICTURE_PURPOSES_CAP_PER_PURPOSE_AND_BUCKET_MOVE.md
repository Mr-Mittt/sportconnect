# MEDIA-5 · Post picture purposes, a cap per purpose, and moving a picture between buckets

**Status:** `DONE` 2026-12-25
**Type:** Enhancement
**Depends on:** MEDIA-1, MEDIA-4 (both done)
**Needed by:** B13 (post-impl backlog, pictures on posts)
**Filed:** 2026-12-25, from `/feature media "Allow post image"`. Decisions: the owner (HD size, cap per purpose, move on a sport change).

## What it does

- **New purposes:** `POST_PUBLIC` (public bucket, served through the CDN) and `POST_PRIVATE` (private bucket, signed URLs), with a new `Shape.POST`. The picture is never cropped and never enlarged. Longest side: **1280 px** for the full picture and **480 px** for the thumbnail, set by `app.media.variants.postFull` and `postThumb` (the answer to "can we go down to HD": yes, 1280; precedents are avatar 256, cover 1200, QR 800).
- **Cap per purpose:** `evictOverflow` counts unused (`PENDING` or `READY`) uploads per owner **and purpose**, not per owner, so an avatar upload can never evict a post picture. A user who abandons a 10-picture composer and starts another loses only the older, abandoned pictures (oldest are evicted first).
- **`MediaService.changeBucket(mediaId, toPublic)`:** copies `thumb` and `full` to the other bucket, then switches the row with a compare-and-set (`WHERE bucket = :from AND status = ATTACHED`) and records the old bucket in the new column `media.cleanup_bucket`. The hourly sweep deletes the old objects and clears the column, retrying and logging like its other steps. If the copy fails nothing changes and the caller gets the coded 503 `MEDIA_STORAGE_UNAVAILABLE`; copies already written are deleted best-effort and logged at WARN.
- **Two at once:** two flips of one picture, or a flip against a `release`, are decided by the compare-and-set; the loser re-reads. Objects exist in both buckets until the sweep, so a URL a browser resolved before the flip keeps working for that window; the client's refetch on an image error covers the rest.
- **Migration:** adds `media.cleanup_bucket` and widens `chk_media_purpose` (as V136 did); the H2 mirror in `server/src/test/resources/schema.sql` too.
- **Also touched:** the sweep's row in `documentation/md/BACKGROUND_JOBS.md` (with its "when it fails" answer), `modules/media/CLAUDE.md`, `MEDIA_STORAGE_DESIGN.md`, and the `SERVER.md` release notes.
- **Account lifecycle:** upload and confirm already refuse a deactivated caller. `changeBucket` has no endpoint and is called only from a gated service.

**Out of scope:** video, the malware scan (MEDIA-2), any change to the existing purposes' sizes.

**Tests:** Spock units. A MinIO integration test for the copy, the flip and the sweep cleanup. A real-PostgreSQL race test (flip against flip, flip against release) with a mutation check on the compare-and-set. Not provable here: real R2 `CopyObject` (the owner's live check, in the style of `infra/scripts/verify-media-storage.mjs`).

## Implementation summary (2026-12-25)

**Status: DONE** on branch `feature/media-5-post-picture-purposes` (not committed, not pushed at the time of writing).

### Design as approved, restated
- Purposes `POST_PUBLIC` (public bucket) and `POST_PRIVATE` (private bucket), `Shape.POST`: never cropped, never enlarged, 1280 px full / 480 px thumb (`app.media.variants.post-full` / `post-thumb`), WebP.
- The unused-upload cap is counted per owner **and purpose** (`countByOwnerUserIdAndPurposeAndStatusIn`, `findIdsByOwnerAndPurposeAndStatusOldestFirst`).
- `MediaService.changeBucket(mediaId, ownerId, toPublic)` (new, in `MediaBucketMover`): reads both variants, writes them to the other bucket with that bucket's `Cache-Control`, switches `media.bucket` with a compare-and-set (`switchBucket`, only `READY`/`ATTACHED`, only from the bucket it was read from) and records the old bucket in `media.cleanup_bucket`. The sweep deletes the old objects after `app.media.sweep.cleanup-grace` (15 min) and clears the column.
- V140: widens `chk_media_purpose` to seven values, adds `cleanup_bucket VARCHAR(7)` (check `chk_media_cleanup_bucket`) and the partial index `idx_media_cleanup`.

### Where the build differs from the ticket text
- **Get and put, not `CopyObject`:** the cache header differs per bucket and a server-side copy cannot change it without a metadata directive that R2 handles differently; reading and writing the (small, <= 1280 px WebP) bytes is one code path on MinIO and R2.
- **`changeBucket` takes `ownerId`** (another owner's picture is `MEDIA_NOT_FOUND`).
- **It suspends the caller's transaction** (`Propagation.NOT_SUPPORTED`): it makes object-store calls. It must never run after a `claim` of the same picture inside one transaction (self-deadlock on the row lock). B13 must call it before or after its own transaction.
- **A 15 minute grace** before the old objects are deleted (a signed URL or CDN request in flight still finds them).
- **`ensureWritten` after the switch:** a move away and straight back races the sweep's cleanup of the first move; after switching, the mover heads the target variants and writes any that are missing. The sweep also never deletes the live bucket (`cleanup_bucket == bucket` only clears the column).
- Post-conflict: a move that loses the compare-and-set succeeds if the row is now movable in the target bucket, otherwise it removes its copies and throws `MEDIA_EXPIRED`.

### Not changing / documented limits
- A public-to-private move does not purge Cloudflare's cache: a copy already cached stays readable there until its TTL ends.
- Nothing uses the new purposes or `changeBucket` yet: B13 (server) and CLIENT-MEDIA-4 (client) do. Their tickets carry a "Delta (MEDIA-5 as built)" note.
- No new error code and no client change in this ticket (the new purposes are rejected by the client's mirror until CLIENT-MEDIA-4 adds them).

### Consumer census
- `MediaService` implementers and constructors: `MediaServiceImpl` (updated), `GroupPicturePostgresRaceTest` and `UserProfilePicturePostgresRaceTest` (their test doubles implement the interface or call the old constructor: updated in this change); the user-impl and group-impl Spock specs only `Mock(MediaService)` (compatible as-is).
- `MediaRepository` per-owner count and oldest-first query: only `MediaUploadService` and `MediaIntegrationTest` used them (both updated).
- `chk_media_purpose`: widened only; every existing value stays valid.
- Client: `MediaPurpose` mirror and `imageKindFor` fall through for unknown values; deferred to CLIENT-MEDIA-4 (filed, Delta added).

### Tests and what they proved
- `./gradlew :modules:media:media-impl:test`: 103 tests, 0 failures.
- `./gradlew :server:test --tests "*MediaIntegrationTest" --tests "*MediaPostgresRaceTest"` (real MinIO, real PostgreSQL via Testcontainers): 35 tests, 0 failures.
- Full `./gradlew :server:test`: 1633 tests, 0 skipped, 0 failures, 0 errors.
- **Mutation check, 14 mutations, all killed** (each run alone, source restored after each): cap counted across purposes; `changeBucket` joining the caller's transaction; no grace; the live bucket swept; no post-switch check; post pictures not HD; a public purpose in the private bucket; copying when already in the target; a failed write leaving its copy; `cleanup_bucket` left set; eviction ignoring the purpose; the switch ignoring the source bucket; the switch moving a released picture; the sweep ignoring moved pictures.
- **Not proven here:** real R2 and its cache behaviour, Cloudflare, two real server instances, and the partial index with `EXPLAIN` (the table is small; the index is cheap but its use was not measured).

### IT changes report
- `MediaIntegrationTest` (updated, real MinIO, real services): `aPostPictureIsHdAndGoesToTheBucketItsPurposeNames`; `theUploadCapIsCountedPerPurposeSoAnAvatarNeverEvictsAPostPicture` (the avatars are the oldest uploads, so an eviction ignoring the purpose would take one); a move to the public bucket with the old objects deleted only after the grace; a move to the private bucket whose signed URL works while the bare URL does not; a move away and straight back keeping its objects; a move suspending the caller's transaction (committed although the caller rolls back); `changeBucket` refusing another owner's picture and one that is not confirmed.
- `MediaPostgresRaceTest` (updated, real PostgreSQL, racing threads; schema now built from V131, V136 and V140): two moves of one picture to the same bucket (10 rounds, both succeed, one switch); a move against a release (20 rounds, no object left in either bucket after the sweep); a move back waiting on the sweep's row lock rewrites the objects the sweep deleted; the compare-and-set accepts only a ready or attached picture still in the source bucket. The storage double now remembers its objects.
- `GroupPicturePostgresRaceTest`, `UserProfilePicturePostgresRaceTest` (updated): adapted to the new interface method and constructor, no new behaviour.
- `server/src/test/resources/schema.sql`: `media.cleanup_bucket` added.

## Delta (B13 as built, 2026-12-25)

- `MediaService.claim(mediaId, ownerId, Set<MediaPurpose> purposes)` was added by B13: `changeBucket` leaves a picture's `purpose` as uploaded while the single-purpose `claim` demands the row's purpose, so a post (which can move a picture either way) claims with `{POST_PUBLIC, POST_PRIVATE}`. One atomic `purpose IN` update; an empty set is an `IllegalArgumentException`; failure reasons are the single-purpose ones.
