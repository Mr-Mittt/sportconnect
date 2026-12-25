# CLIENT-MEDIA-4 · Pictures in the post composer and on post cards

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B13 (post-impl backlog), MEDIA-5 (media backlog)
**Filed:** 2026-12-25, from `/feature media "Allow post image"`.

## What it does

- **Composer:** a Photo picker for up to 10 pictures, using the shared resize and upload code with a longest side of 1280 px and a progress indicator; the user can remove and reorder pictures.
- **Upload purpose:** `POST_PUBLIC` when the composer has a sport selected, otherwise `POST_PRIVATE`. The server fixes a mismatch when the post is saved (B13), so the client never waits on that.
- **Post cards:** a picture grid showing thumbnails, the full picture on click; the existing refetch on an image error is reused for an expired signed URL. A post whose pictures the server omitted (not a friend) shows no grid.
- **Copy:** en and vi strings for the new UI and for the error codes `POST_MEDIA_LIMIT`, `POST_MEDIA_NOT_ALLOWED` and `MEDIA_STORAGE_UNAVAILABLE`, and a row in the I18N-4 census (`documentation/md/I18N_READINESS.md`).
- **Mocks and baselines:** the MSW handlers and `CreatePostPayload` move from `mediaUrls` to `mediaIds`; a Storybook story per state; the baseline impact is derived at the end and recorded in `BASELINE-UPDATE-10`.

**Out of scope:** video, picture editing (crop, filters), a picture in the share card.

**Tests:** component tests for the picker (limit, remove, reorder, purpose choice), the grid and the error copy; an e2e flow for composing a post with pictures (affected specs only, full e2e in CI).

## Delta (MEDIA-5 as built, 2026-12-25)

- The server accepts `POST_PUBLIC` and `POST_PRIVATE` (MEDIA-5): add both to `MediaPurpose` in `client/src/shared/types/media.ts` and to `imageKindFor` in `client/src/shared/lib/imageResize.ts`, which falls through to 'cover' for an unknown purpose today.
- Post pictures are resized to a longest side of **1280 px** (thumb 480), never cropped, never enlarged; keep the client constants in step (CLIENT-MEDIA-2 keeps its own).
- The unused-upload cap (10) is counted per purpose, so an abandoned composer never evicts an avatar upload.

## Delta (B13 as built, 2026-12-25)

- Send `mediaIds` (not `mediaUrls`, which the server now refuses with `POST_MEDIA_NOT_ALLOWED`). On an edit, leave `mediaIds` out to keep the pictures, send `[]` to remove them all, send a list for the full new ordered set.
- Upload each picture as `POST_PUBLIC` when the post has a sport and `POST_PRIVATE` otherwise (a group post is always private); picking the wrong one is harmless, the server moves it at save.
- Three new error codes need en/vi copy in `errors:codes`: `POST_MEDIA_LIMIT` (`{max}`), `POST_MEDIA_NOT_ALLOWED` (`{reason}`) and `POST_CHANGED_RETRY` (409: reload the post and send the edit again). A picture's own failures are the `MEDIA_*` codes.
- `PostResponse.media[]` entries have `mediaUrl` and `thumbnailUrl`; a private picture's URL is signed and expires (about an hour), so do not store it. A reader who may see the post but not its pictures gets `media: []`, which is normal, not an error.
- Changing a post's sport can flip its pictures between the two buckets; the picture URLs change after such an edit, so use the response of the edit.
