# Media Module — Feature Backlog

**Version:** MVP v1
**Module:** `modules/media` (`media-api`, `media-impl`)
**Last updated:** 2026-12-26 (MEDIA-6 done)

---

## How to use this file

- Pick the first `TODO` ticket in the implementation order
- Mark it `IN PROGRESS` at the start of the session, `DONE` when implementation + tests are complete
- Use `/workon media MVP` to resume

The module owns every uploaded file: the `media` table, the Cloudflare R2 client, the upload and confirm endpoints, the processing and the cleanup job. Other domains attach a `mediaId` through `media-api` and keep only the id. The design and the chain (infra, user, group and client tickets around it) are in `documentation/md/MEDIA_STORAGE_DESIGN.md`. Created by the `/feature media` session of 2026-12-14.

**Related tickets in other backlogs:** infra INFRA-33 (DNS to Cloudflare), INFRA-34 (R2 buckets, `cdn.`, settings, dev MinIO); user U30 (avatar and cover), U31 (copy the Google picture); group B35 (avatar and cover); client CLIENT-MEDIA-1, CLIENT-MEDIA-2; post-impl C2 / C3 and chat CHAT-16 wait on MEDIA-1.

---

## Open (TODO / IN PROGRESS)

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [MEDIA-2](MVP/MEDIA-2_MALWARE_SCAN_OF_UPLOADED_FILES.md) | Malware scan of uploaded files (the old V1 ClamAV idea, redesigned without Lambda); deferred until a surface accepts anything but images | `TODO` |

---

## Done

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [MEDIA-6](MVP/MEDIA-6_RELEASE_AN_UNUSED_UPLOAD_AND_CLEAN_UP_AT_A_FRESH_START.md) | `DELETE /api/media/{id}` releases the caller's unused upload, and `upload-url` takes `releaseUnused` (a fresh composer's first upload drops the caller's unused uploads of that purpose): no more `MEDIA_EXPIRED` after picking the same pictures again | `DONE` (2026-12-26) |
| 1 | [MEDIA-5](MVP/MEDIA-5_POST_PICTURE_PURPOSES_CAP_PER_PURPOSE_AND_BUCKET_MOVE.md) | Post picture purposes `POST_PUBLIC` / `POST_PRIVATE` (1280 / 480 px), the unused-upload cap counted per purpose, and `MediaService.changeBucket` (move a picture between buckets, sweep cleans the old objects); needed by post B13 | `DONE` 2026-12-25 |
| 1 | [MEDIA-4](MVP/MEDIA-4_GROUP_FUND_QR_PICTURE_PURPOSE.md) | A `GROUP_FUND_QR` picture purpose: private bucket, the whole picture (no crop) at 800 px, V136 widens `chk_media_purpose`; for the Treasurer's bank QR (group B37, client CLIENT-MEDIA-3) | `DONE` 2026-12-23 |
| 1 | [MEDIA-3](MVP/MEDIA-3_SMALLER_IMAGE_VARIANTS_AVATAR_256_COVER_1200.md) | Smaller image variants: `avatarFull` 512 to 256 and `coverFull` 1600 to 1200 (THUMB 96 / 480 unchanged), one set for profile and group images; the client keeps its own constants (CLIENT-MEDIA-2) | `DONE` 2026-12-15 |
| 1 | [MEDIA-1](MVP/MEDIA-1_MEDIA_MODULE_UPLOAD_CONFIRM_AND_CLEANUP.md) | The media module: `media` table, `POST /api/media/upload-url` and `/{id}/confirm`, re-encode and variants, `MediaService` (`claim`, `release`, `getUrls`), the hourly sweep, MinIO integration tests; **review gate** after it | `DONE` 2026-12-15 |
