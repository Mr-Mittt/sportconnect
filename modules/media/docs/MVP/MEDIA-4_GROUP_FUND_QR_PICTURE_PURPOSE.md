# MEDIA-4 · A `GROUP_FUND_QR` picture purpose (a whole picture, private bucket, 800 px)

**Status:** `DONE` (2026-12-23)
**Type:** Enhancement
**Depends on:** MEDIA-1 (done)
**Needed by:** B37 (group backlog, the Treasurer's payment details), CLIENT-MEDIA-3 (client backlog)
**Filed:** 2026-12-23, from the `/feature group` session "Treasurer sets a bank QR and fund account information". Design: `modules/social/group-impl/docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`.

## Why

The two group purposes do not fit a bank QR. `GROUP_AVATAR` is cropped square and shrunk to 256 px (too small to scan reliably); `GROUP_COVER` is cropped to 3:1 (cuts the code). A QR needs the **whole picture, never cropped**, at about 800 px on the longest side.

## What it does

- `MediaPurpose.GROUP_FUND_QR`: **private bucket** (like every group picture), shape **FIT**. The purpose's shape replaces the `avatar` boolean: `AVATAR` / `COVER` / `FIT`; `isAvatar()` stays for the existing callers and `isFit()` is added.
- `MediaProperties.Variants` gains `qrFull = 800` and `qrThumb = 240` (longest side, scaled down never up, in steps of half like the others).
- `MediaImageProcessor.process` picks the edges by shape (the QR keeps its own aspect ratio; nothing is cropped on the server, ever).
- **V136** (next free number at implementation) widens `chk_media_purpose` with `'GROUP_FUND_QR'` (13 characters, the column is `VARCHAR(16)`). The H2 mirror in `server/src/test/resources/schema.sql` is checked for the same constraint.
- Upload rules do not change: JPEG / PNG / WebP, 5 MB, 4000 px a side and 12 MP, re-encoded to WebP (pixels only, no EXIF).

## Consumer census

- `MediaPurpose` users: `MediaImageProcessor`, `MediaUploadService` (bucket), `MediaRepository.claim`, `MediaServiceImpl`, `MediaPurposeSpec`: updated in this change.
- A new enum value in a client-mirrored enum (I18N-5): `client/src/shared/types/media.ts` `MediaPurpose`; the client half is **CLIENT-MEDIA-3** (filed with this ticket).
- DB: `chk_media_purpose` (V131) is the only constraint naming the purposes; no entity or JPQL names a value.

## Risk, named

WebP is lossy. A QR at 800 px should survive it, but this cannot be proven by a unit test (no QR decoder here). The owner scans the stored picture with a real banking app after the first deploy (not run until then).

## Out of scope

Decoding or validating the QR, any crop, a new bucket, a second variant set.

## Tests

`MediaPurposeSpec` (bucket, shape, `isAvatar` unchanged for the four old values); `MediaImageProcessorSpec` (a wide and a tall picture keep their ratio, never enlarged, longest side 800 / 240, WebP); `MediaIntegrationTest` (a `GROUP_FUND_QR` upload, confirm and a signed read from MinIO; the CHECK accepts the value on H2). Mutation-check the shape switch.

## Implementation summary (2026-12-23)

- `MediaPurpose`: the `avatar` boolean became a `Shape` (`AVATAR`, `COVER`, `FIT`); `GROUP_FUND_QR(false, FIT)` is private; `getShape()` and `isFit()` added, `isAvatar()` kept (no other caller changed).
- `MediaProperties.Variants`: `qrFull = 800`, `qrThumb = 240`. `MediaImageProcessor.process` picks the edges with an exhaustive `switch` on the shape (a new shape fails to compile until sized).
- `V136__media_purpose_group_fund_qr.sql` replaces `chk_media_purpose`; registered in the master changelog. The H2 test schema has no such check (the media table is built by the tests' own setup), nothing to mirror.
- Census: `MediaPurpose` users `MediaUploadService` (bucket), `MediaRepository.claim`, `MediaServiceImpl` need no change (they read the bucket and the value only): compatible as-is. Client `MediaPurpose` type: CLIENT-MEDIA-3 (filed).

## Verification

- `:modules:media:media-impl:test`: 74 tests, 0 failures (`MediaPurposeSpec` shape table, 2 new `MediaImageProcessorSpec` cases: wide and tall keep their ratio at 800 / 240, a small QR is never enlarged; `MediaUploadServiceSpec` row for the private bucket).
- `MediaIntegrationTest` (real MinIO): 17 of 17, incl. the new case: a 1600x800 `GROUP_FUND_QR` confirms as 800x400, both variants only in the private bucket, a wrong-purpose claim is `MEDIA_NOT_FOUND`, the right one attaches and a signed URL resolves.
- 4 mutations killed (QR full edge, QR thumb edge, QR purpose public, QR shape cover); real code restored and the unit suite re-run green.
- **Not run:** a real banking-app scan of a stored QR (WebP is lossy; the owner checks after the first deploy), R2.

