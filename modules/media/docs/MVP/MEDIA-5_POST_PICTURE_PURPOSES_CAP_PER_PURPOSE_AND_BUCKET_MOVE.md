# MEDIA-5 · Post picture purposes, a cap per purpose, and moving a picture between buckets

**Status:** `TODO`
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
