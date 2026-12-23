# CLIENT-MEDIA-3 · Upload a picture without a crop (the `GROUP_FUND_QR` purpose)

**Status:** `DONE` (2026-12-23)
**Type:** Enhancement
**Depends on:** MEDIA-4 (server purpose, media backlog), CLIENT-MEDIA-1 (the upload hook, done)
**Needed by:** CLIENT-GROUP-FUND-6
**Filed:** 2026-12-23, from the `/feature group` session. Design: `modules/social/group-impl/docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`.

## What it does

The shared image pieces learn a third kind of picture: **fit**, the whole picture shrunk to a longest side of 800 px, no crop dialog.

- `src/shared/types/media.ts`: `MediaPurpose` gains `'GROUP_FUND_QR'` (a client-mirrored enum, I18N-5; it is never shown as text, so no label is needed, only the type).
- `src/shared/lib/imageResize.ts`: `ImageKind` gains `'fit'`; `imageKindFor('GROUP_FUND_QR')` is `'fit'`; a `FIT_LONGEST_SIDE = 800` constant beside the other two (the server keeps its own copy, as the file already says). The resize plan for `fit` is the whole source, scaled down never up, orientation baked in by the canvas, same encode quality; `CROP_ASPECT` has no entry for it.
- `useImageUpload('GROUP_FUND_QR')` skips the crop step for a `fit` purpose (the upload, the 5 MB check and the error codes are unchanged).

## Consumer census

`imageKindFor`, `CROP_ASPECT`, `ImageKind` users: `useImageUpload`, `GroupPictureFields`, `ProfilePictureFields` (the avatar and cover paths): compatible as-is (they never pass the new purpose); each is re-checked at implementation, with the existing tests.

## Out of scope

The Fund tab UI (CLIENT-GROUP-FUND-6), any server change.

## Tests

`imageResize.test.ts` (a fit plan for a wide, a tall and a small picture: ratio kept, never enlarged, longest side 800), `useImageUpload` test (a fit purpose never opens the crop step), mutation-check the kind switch. No baseline impact (no screen changes).

## Implementation summary (2026-12-23)

- `shared/types/media.ts`: `MediaPurpose` gains `'GROUP_FUND_QR'` (never shown as text, so no label).
- `shared/lib/imageResize.ts`: `ImageKind` is `'avatar' | 'cover' | 'fit'`; `CropKind = Exclude<ImageKind, 'fit'>` is what `CROP_ASPECT`, `ImageCropDialog` and `ImageUploadField` take (a `fit` picture can never reach the crop dialog, checked by the compiler). `FIT_LONGEST_SIDE = 800` beside the other two constants (the server keeps its own, `qrFull`); `imageKindFor('GROUP_FUND_QR')` is `'fit'`; `planResize` and its crop clamp read the side from one `longestSideFor(kind)`.
- `useImageUpload` needed **no change**: it already crops only when the caller passes a `crop` (the crop dialog belongs to `ImageUploadField`), so `start(file)` for a `GROUP_FUND_QR` slot resizes whole. The ticket text "skips the crop step" is that: CLIENT-GROUP-FUND-6 calls `start(file)` without `ImageUploadField`.
- Consumer census (re-run): `imageKindFor` / `ImageKind` / `CROP_ASPECT` users are `useImageUpload`, `ImageUploadField`, `ImageCropDialog`, `GroupPictureFields`, `ProfilePictureFields`; the avatar and cover paths are unchanged (their tests pass, the typed `CropKind` keeps them off `fit`).

## Verification

- `tsc -b` clean; eslint clean on the six touched files.
- Vitest: `imageResize.test.ts` (+10: the purpose-to-kind table for all five purposes, fit plans for a wide, a tall, a small and a 1000 px picture, `resizeImage` at 800 x 400) and `useImageUpload.test.tsx` (+1: a `GROUP_FUND_QR` slot resizes as `fit` and asks for that purpose): 30 of 30; the whole `src/shared/components` tree and both files: 80 files, 803 tests, 0 failures.
- 5 mutations killed (fit side 1200, the purpose mapping, the side function, the no-crop path ignoring the kind, a square crop for fit).
- Scoped e2e (`group-pictures`, `profile-journey`, `group-settings`): 19 of 19. **The full e2e project is not run here**: the diff touches `src/shared/**`, so it runs once at the end of CLIENT-GROUP-FUND-6, which also adds MSW handlers and so triggers it anyway.
- No baseline impact (no screen changes). Not run: a real browser WebP encode of a QR and a banking-app scan of it.

## Scope change (owner, 2026-12-23): the QR is cropped to a square after all

The owner asked for a crop frame on the QR upload, so the "whole picture, no crop" design above was **replaced**: the `fit` kind is gone, `ImageKind` is `'avatar' | 'cover' | 'qr'` and every kind is a crop kind (`CropKind = ImageKind`). `qr` is a **1:1 frame** (`CROP_ASPECT.qr = 1`, a square, not the avatar's round overlay) and the chosen region is drawn at most **800 px** (`QR_SIDE`, was `FIT_LONGEST_SIDE`), so it still scans after the re-encode. `imageKindFor('GROUP_FUND_QR')` is `'qr'`; with no region (not used by the app) `planResize` still keeps the whole picture shrunk to 800. `ImageCropDialog` takes `kind="qr"` with its own hint (`imageCrop.hintQr`, en and vi). The server is unchanged (its `FIT` shape keeps whatever square it receives at up to 800). CLIENT-GROUP-FUND-6 opens the crop dialog after the file is picked and uploads only after "Use this crop". The file name keeps its old "WITHOUT_CROP" wording so links stay valid.
Checks: `imageResize.test.ts` (qr plans and `resizeImage`), `useImageUpload.test.tsx` (the QR passes the region), new `GroupFundTabQr.test.tsx` (nothing uploads before the crop is confirmed, then the region is uploaded), `group-fund.spec.ts` (the crop step). Mutations killed: QR side 1200, the QR mapped to the avatar kind, the confirmed region dropped from the upload.
