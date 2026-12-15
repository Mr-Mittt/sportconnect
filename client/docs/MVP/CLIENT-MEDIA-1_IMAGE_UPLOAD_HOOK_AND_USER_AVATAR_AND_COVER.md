# CLIENT-MEDIA-1 · Image upload hook and the user's avatar and cover

**Status:** `TODO`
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

A cropper or rotation UI; group images (CLIENT-MEDIA-2); drag-and-drop of multiple files; post and comment images.
