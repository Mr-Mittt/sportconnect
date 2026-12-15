# CLIENT-MEDIA-1 · Image upload hook and the user's avatar and cover

**Status:** `DONE` (merged 2026-12-15, PR #538; client-ci green)
**Type:** Feature · **Depends on:** MEDIA-1 and U30 (server), INFRA-34 for a real environment (the dev MinIO and MSW cover development).
**Filed:** 2026-12-14, from `/feature media`. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md` § 9.

## What to build

1. **A shared upload hook and component** (shared, not profile-specific; CLIENT-MEDIA-2 and later post images reuse it): pick a file, resize on a canvas (center-crop square for an avatar, fit within the cover size for a cover; **no cropper UI**), `POST /api/media/upload-url`, `PUT` the bytes to the returned URL with progress, `POST /api/media/{id}/confirm`, return the `mediaId`. States: idle, resizing, uploading, confirming, done, failed; cancel; a failed step can be retried without picking the file again.
2. **Account Settings modal and the profile:** change and remove the avatar and the cover; the form sends `avatarMediaId` / `coverMediaId` and, to remove a picture, `removeAvatar: true` / `removeCover: true` (U30, decided 2026-12-15; never a null `mediaId`, which means "skip") and never a raw URL; an edit that does not touch the picture sends nothing for it.
3. **Hand-mirrored types** for the new endpoints and the changed `UpdateProfileRequest`; **MSW handlers** (upload-url returning a URL the handler also serves, confirm, profile update) and the e2e mocks.
4. **i18n (en and vi, same ticket):** every new label, and every MEDIA error code under `errors:codes` (`MEDIA_TYPE_NOT_ALLOWED`, `MEDIA_TOO_LARGE`, `MEDIA_NOT_FOUND`, `MEDIA_NOT_UPLOADED`, `MEDIA_EXPIRED`, `MEDIA_NOT_READY`, `MEDIA_INVALID_IMAGE`, `MEDIA_ALREADY_USED`, `MEDIA_BUSY`, `MEDIA_STORAGE_UNAVAILABLE`, `MEDIA_RAW_URL_NOT_ALLOWED`, `MEDIA_CHANGE_CONFLICT` (U30, 2026-12-15: defensive, the form never sends a `mediaId` with its remove flag)) and the `I18N-4` census row for each form that can show a server error.
5. **Expired and not-uploaded (MEDIA-1, 2026-12-15).** The server evicts the oldest unused upload when the user already holds 10, and the hourly sweep drops uploads nobody confirmed. So a `mediaId` the client kept can answer `409 MEDIA_EXPIRED` at confirm (or at the profile save, `MEDIA_EXPIRED` or `MEDIA_NOT_FOUND`): the client must **upload that file again by itself, with no error shown**, because the user did nothing wrong (the hook keeps the resized bytes until the form is saved or closed). Show an error only if the second try fails too. `400 MEDIA_NOT_UPLOADED` at confirm means the PUT did not land: retry the PUT with the same URL while it is valid, else ask for a new URL. `503 MEDIA_BUSY` and `503 MEDIA_STORAGE_UNAVAILABLE`: retry the confirm after a short wait, then show the generic retry copy. `400 MEDIA_INVALID_IMAGE` carries `params.reason` (`FORMAT`, `UNREADABLE`, `DIMENSIONS`); one message for all three is enough.
6. Display: the avatar `<img>` keeps rendering the URL it gets; check the `cdn.` host is allowed wherever the client sets any image policy.

## Census (at pickup)

Every component that renders or edits `avatarUrl` / `coverUrl` (`AppShell`, the profile page, Account Settings, `MentionInput`, `CommentItem`, group member lists, `fundTestData`, and the others `grep` finds in `client/src`), the `/users/me` MSW handlers and `client/e2e/mocks`. State a verdict for each: compatible as-is (a URL string) or updated.

## Tests

Vitest for the hook's state machine and the resize (a fake canvas), a component test for the form; the happy path first, then **stop for the owner's UI review** before wide Vitest / e2e / baselines (the owner reviews the UI after one scoped check; wide Vitest, e2e and baselines come after that review).

## Out of scope

Rotation UI; group images (CLIENT-MEDIA-2); drag-and-drop of multiple files; post and comment images.

## Scope change 2026-12-15 (owner, during the UI-review stop)

Why: the first working version centered-cropped the avatar and shrank the cover without asking the user, and the profile header's pictures were too small for it to matter.

- **Crop UI is in scope** (it was out): after picking a file the user positions and zooms it inside a fixed frame (avatar 1:1, cover 16:9) before it is resized and uploaded. Rotation stays out.
- **Profile header avatar becomes 120×120 px**, overlapping the cover by two thirds (80 px) and the username / location / bio row by one third (40 px).
- **Profile header cover becomes 16:9**, at the width the header card has today.
- **Cover upload output** is 16:9 (1600×900 at most) instead of "fit, no crop"; the avatar stays 512×512 at most.
- **Friend profile panel follows (owner, same day):** its cover is 16:9 at the panel's own width and its avatar is **100×100 px** (smaller cover, smaller avatar). The panel is no longer a fixed-height strip: its cover height follows its width.
- **Friends page layout (owner, same day):** the content area is narrower than the group and profile pages, so the left rail (230 px today) shrinks and becomes responsive, to bring the content width in line with those pages.
- **Existing pictures** that are not 16:9 or square are shown with `object-cover`; no re-crop of an already stored picture.
- **Crop library:** `react-easy-crop`.

### Revisions after the owner's second review (2026-12-15)

- **Cover ratio is 1.91:1**, not 16:9 (everywhere: crop frame, profile header, friend panel, upload preview, output 1600×838 at most).
- **The crop moves the frame, not the picture.** `react-easy-crop` (moves the picture) was dropped; the dialog is hand-built (`ImageCropDialog`, geometry in `cropFrame.ts`): the picture stays still, the frame is dragged or moved with the arrow keys, a slider resizes it.
- **Friends left rail** takes the group tabs' width through one shared CSS variable, `--side-rail-width` (`clamp(7.5rem, 24%, 9.375rem)`), used by `GroupTabs` and `FriendRail`.
- **Friend panel:** the avatar's overlap was clipped by the panel's inner scroll; the inner scroll is gone (the wrapper in `FriendsPage` scrolls). The **Achievements section is removed** for now (its `friends:profile.achievements` / `comingSoon` keys too).

## Implementation summary (2026-12-15, not yet merged)

**Built.** `shared/types/media.ts`; `shared/lib/imageResize.ts` (type and size checks, crop-region or default plan, WebP with JPEG fallback), `cropFrame.ts` (frame geometry in fractions of the picture), `putToStorage.ts` (XHR PUT with progress and abort, no bearer token); `shared/hooks/useImageUpload.ts` (idle / resizing / uploading / confirming / done / failed, cancel, retry from the kept bytes, one silent recovery per error kind); `shared/components/ImageUploadField.tsx` and `ImageCropDialog.tsx`; `EditProfileModal` (two upload fields, crop before upload, Save locked while uploading, `MEDIA_NOT_FOUND` at save re-uploads and saves once more); `profileEditDraft.ts` (`applyPictureEdits`: media ids and remove flags, never a URL). Layout: `ProfileHeader`, `FriendProfilePanel` (+ compact mode via `useCompactProfile`), `FriendsPage`, `FriendRail`, `GroupTabs` (shared `--side-rail-width`), Friends section merge. Mocks: `e2e/mocks/handlers/media.ts`, the profile `PUT` handler. Copy: en and vi for the field, the crop dialog and 13 `MEDIA_*` codes (`MEDIA_UPLOAD_FAILED` is the client's own, for a PUT that did not land).

**Tests.** Vitest: `imageResize`, `cropFrame`, `useImageUpload` (state machine, silent re-upload, busy retry, cancel), `ImageCropDialog` (incl. StrictMode), `EditProfileModal` (pick, crop, upload, save payload, cancel, failure, `MEDIA_NOT_FOUND` retry), friends rail and panel. E2E: `profile-journey` step 6 in real Chromium. Mutation checks done: the preview-URL lifecycle bug (e2e fails with the old code) and the `MEDIA_NOT_FOUND` retry (test fails without it); the other requirements are covered by tests but not each mutation-checked.

**E2E.** `profile-journey.spec.ts` step 6 rewritten; the friends specs now use the Friends region.

**Visual-regression expectation.** 18 baselines change: `profile-posts`, `-memories`, `-settings`, `-settings-inactive`, `-statistics` and `profile-edit-profile-modal`, each at 375/768/1280, listed in BASELINE-UPDATE-6. No friends baseline exists.

**Not proven.** Touch dragging of the crop frame; real R2 CORS and a presigned PUT from a real browser; the avatar guide on the friend page (it matches the profile header, not the 100 px friend avatar).

