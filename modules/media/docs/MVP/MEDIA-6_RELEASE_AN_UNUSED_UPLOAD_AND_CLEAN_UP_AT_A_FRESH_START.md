# MEDIA-6 · Release an unused upload, and clean up unused uploads when a composer starts empty

**Status:** `DONE` 2026-12-26
**Type:** Enhancement
**Depends on:** MEDIA-5 (done)
**Filed:** 2026-12-26, owner report during CLIENT-MEDIA-4: picking the same set of pictures several times without pressing Post ended in `MEDIA_EXPIRED` at Post.

## Why

The server keeps at most 10 unused uploads per owner and purpose and evicts the oldest. A picture removed from the composer still counted, so when the composer held older pictures and the abandoned ones were newer (pick A, pick B, remove B, pick B again), the next upload evicted A, which was still in the composer; Post then answered `MEDIA_EXPIRED`.

## What was built

- `DELETE /api/media/{mediaId}` (owner only, authenticated, deactivated caller refused like the other media calls): an unused upload (`PENDING` or `READY`) becomes `RELEASED` (reason `RELEASED_BY_OWNER`; the sweep deletes its files). One already released, deleted or attached is left as it is (a repeat is harmless, an attached picture is never touched). Not the caller's or unknown: 404 `MEDIA_NOT_FOUND`, the same answer for both. `MediaUploadService.discard`.
- `POST /api/media/upload-url` takes an optional `releaseUnused` (default false): before the usual cap check, every unused upload of the caller **for that purpose** is released (`MediaRepository.releaseAllUnused`, one update; attached ones, other purposes and other users are untouched). `UploadUrlRequest` keeps a three-argument constructor for existing callers.
- Client (CLIENT-MEDIA-4): the first picture put into an empty composer sends `releaseUnused` with its first upload URL and uploads alone until it is done (so no other picture of that composer holds a URL the clean-up could release); removing a finished picture calls the DELETE (`releaseUpload`, best effort, never throws). A restart after an expiry never resends the flag.

## Consumer census

`UploadUrlRequest` (media-api): callers are the controller and the tests; the new component is optional and a 3-argument constructor remains (compatible). The client's `UploadUrlRequest` type gets an optional field (updated here). `POST /api/media/upload-url` without the flag behaves exactly as before. No other module calls the new endpoint.

## Not covered (stated, not hidden)

- Another tab or device composing at the same moment: a fresh composer's first upload releases that tab's unused uploads of the same purpose (they would answer `MEDIA_EXPIRED` and the client restarts them once with the kept bytes, as it does for any expiry).
- A picture removed while it is still uploading is not released (its id is not known to the composer yet); the sweep takes it, and it is newer than anything older, so eviction still takes older ones first.
- Closing the tab or a refresh cannot send a release; the next fresh composer's first upload cleans up what was left.

## Tests

- `MediaIntegrationTest` (real MinIO): release by id and a repeat (pending and ready, then confirm answers `MEDIA_EXPIRED`); an attached picture stays attached, another user's and an unknown id are 404, no token 401; `releaseUnused` drops only the caller's unused uploads of that purpose and never an attached one, without the flag nothing is released. Mutations killed: flag ignored, delete does nothing, release of the wrong purpose.
- Client: draft (first picture marked and alone, later picks not marked), `useImageUpload` (flag only on the first URL request, none by default), `CreatePostForm.pictures` (removal releases the id, the flag only on the first picture). Mutations killed: 5 of 5. e2e `post-pictures.spec.ts` checks the flags of the two uploads (`[true, false]`).
