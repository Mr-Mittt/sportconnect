# CLIENT-MEDIA-4 · Pictures in the post composer and on post cards

**Status:** `DONE` (2026-12-25)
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

## Implementation summary (2026-12-25)

**Approved design.** Create-only (the client has no edit-post screen, so the edit rules for `mediaIds` are not used here). Each picture is its own small slot that runs the existing `useImageUpload` for one file, so pictures upload side by side without changing that hook. The composer keeps the ordered list and answers "can the post be sent". The server owns the real bucket decision (B13), so the client only picks the purpose to start with.

**What was built.**
- Types and shared code: `MediaPurpose` gains `POST_PUBLIC` and `POST_PRIVATE`; `imageResize` gains the `post` kind (whole picture, longest side 1280 px, never cropped or enlarged; `CropKind` excludes it); `CreatePostPayload.mediaUrls` is replaced by `mediaIds`.
- Composer: `usePostPictureDraft` (the ordered list, the cap of 10, `mediaIds`, `isBusy`, `hasFailed`), `PostPictureSlot` (one picture: preview, progress, move earlier or later, remove, retry, its own error copy), `PostPictureStrip`, and `CreatePostForm` (the Photo button is no longer inert and its `onPhotoClick` prop is gone). The purpose is `POST_PUBLIC` when a sport is chosen and the composer is not a group post, otherwise `POST_PRIVATE`. Post stays disabled while a picture is uploading or failed. A broadcast has no pictures (Photo is off while Broadcast is on, and Broadcast is off while pictures exist). `onSubmit` now reports `{ asBroadcast, mediaIds }`; Home Feed, Groups and the profile Posts tab pass `mediaIds` into the payload (omitted when empty).
- Cards: `PostPictureGrid` (one wide, two to four in a grid, five or more as four tiles with "+N"; images only; nothing for `media: []`), `PostPictureViewer` (a dialog titled "x/total", previous and next centered on the picture's left and right edges, the Left and Right arrow keys, and a swipe left or right on touch screens; owner review 2026-12-25), used by `PostCard` and the post window (`CommentSection`). `usePostPictureRefresh` refetches the feed once when a picture fails to load (an expired signed URL), then stays quiet for that picture until it loads.
- Copy: en and vi for the Photo button, the strip, the grid and the viewer; `POST_MEDIA_LIMIT`, `POST_MEDIA_NOT_ALLOWED` and `POST_CHANGED_RETRY` in `errors:codes` (the `MEDIA_*` upload codes already existed); an I18N-4 census row updated.
- Mocks and stories: the MSW `POST /api/posts` accepts `mediaIds` (limit and broadcast rules like the server) and answers `media[]` with data-URI pictures; `PostPictureGrid` has a story per layout.

**Found in e2e.** The arrow keys first listened on the dialog; after Next reached the last picture its button became disabled and dropped the focus, so the keys stopped working. They now listen on the window while the viewer is open.

**Found by the owner (2026-12-25): "MEDIA_BUSY" on random pictures when 10 are uploaded, all requests 200.** The server decodes at most 2 confirms at once (`app.media.concurrent-confirms = 2`, a memory guard) and answers a third with 503 `MEDIA_BUSY`; `useImageUpload` retries a busy confirm once, so with 10 pictures started together some failed twice. Fix (client only, the server limit stays): `usePostPictureDraft` lets `MAX_PARALLEL_UPLOADS = 2` pictures upload at a time, the others are `queued` (the slot shows them idle and sends nothing) and start in order when one finishes, fails or is removed; Post stays disabled while any is queued. Tests: a draft test with 10 files (2 working, 8 queued, hand-over on done, failed and remove). Mutations: limit 10 and "finish does not start the next" killed; "queued counts as busy" survives as an equivalent mutation (a queued picture always has a working one ahead of it). Not run: a real upload of 10 pictures against the live server.

**Picture-only post (owner, 2026-12-26).** Post was disabled without text. It now needs text or at least one finished picture (`canPost`); server B13 delta accepts it (`POST_CONTENT_REQUIRED` otherwise, en/vi added). Tests: two `CreatePostForm.pictures` tests (enabled once ready and sends `''`; all pictures failed keeps it disabled); the MSW create handler mirrors the server rule.

**Decisions kept from the plan.** Reorder is move-earlier and move-later buttons (keyboard friendly), not drag and drop. The viewer has no zoom. Failed submit clears the pictures together with the text, as the composer already does; the uploaded files wait for the server sweep.

**Known edge (accepted, to tell the owner).** The server keeps at most 10 unused uploads per owner and purpose and evicts the oldest. A user who picks 10, removes one and picks another has 11 unused uploads, so the oldest picture still in the composer can be evicted; the post then answers `MEDIA_EXPIRED` (409) and the existing copy says to choose the picture again. A server-side release of a removed picture would close it; not filed.

## Tests and verification

- **Vitest (all run):** `usePostPictureDraft.test.tsx` (7: empty, the cap and the number left out, two picks in one tick, order and move, no move past an end, a failed picture blocks until removed, clear); `PostPictureGrid.test.tsx` (7); `CreatePostForm.pictures.test.tsx` (10: ids in order, move changes the order, Post waits, a failed picture blocks, the cap and its note, public with a sport, private with none, private in a group post, broadcast and pictures exclude each other, no pictures sends `[]`); `imageResize.test.ts` (+4: the `post` kind); `PostCard.test.tsx` (+1). Existing `CreatePostForm` tests were updated for the new `onSubmit` options and the Photo button no longer being inert. `tsc -b` and `eslint` (touched folders) clean. `vitest related` over the changed files: 39 files, 659 tests passed; the i18n key-parity guard passes.
- **Mutation (run, 11 of 11 killed, sources restored):** cap not enforced; purpose inverted; a group post counting the sport; Post enabled while uploading; move does nothing; a failed picture not blocking; a video row drawn; more than four tiles; Broadcast left on with pictures; picture side 1024; ids not sent.
- **E2E:** new `post-pictures.spec.ts` (2 tests) passed. Affected specs run (8 files, 38 tests, `--workers=1`): 36 passed, 2 failed in the batch: `home-feed-journey.spec.ts:364` (the Escape popover, the known HF-21 flake) and `feed-groups-journey.spec.ts` step 5 (the group feed showed no article). Both passed on an isolated re-run, and `feed-groups-journey` passed 3 of 3 more times; I could not reproduce the second failure, so it is recorded as a one-off in a batch, not proven harmless. Full e2e: CI.
- **Visual-regression expectation (corrected 2026-12-28):** baselines `groups-owner-posts-375.png`, `-768.png` and `-1280.png` change: the Photo button is disabled while the Broadcast toggle is on, and it draws at half opacity (`disabled:opacity-50`). The first version of this line said "no baseline change expected" and missed that state: `app-groups.spec.ts` "owner-posts (Broadcast toggle on)" clicks the toggle before the screenshot, and the `client-visual` run failed those three files. Recorded in `BASELINE-UPDATE-10`; every other baseline must come back byte-identical. Executed 2026-12-28 in `BASELINE-UPDATE-10`: exactly these 3 changed, the other 264 byte-identical.
- **Not proven here:** a real browser PUT to R2 (CORS of the bucket for the post purposes, `infra/scripts/verify-media-storage.mjs` is the owner's live check), a real server round trip, a manual screen walk in the browser or Storybook, and the keyboard and screen-reader pass.
