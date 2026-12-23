# CLIENT-MEDIA-3 · Upload a picture without a crop (the `GROUP_FUND_QR` purpose)

**Status:** `TODO`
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
