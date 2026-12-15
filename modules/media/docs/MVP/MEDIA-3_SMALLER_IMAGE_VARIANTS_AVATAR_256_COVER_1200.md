# MEDIA-3 · Smaller image variants: avatar FULL 256, cover FULL 1200 (THUMB unchanged)

**Status:** `DONE (built 2026-12-15; branch feature/MEDIA-3-image-variant-sizes)`
**Type:** Enhancement
**Depends on:** MEDIA-1 (the variant processing, merged)
**Filed:** 2026-12-15, from the B35 session: the owner asked what the THUMB and FULL sizes are and where they are configured, then judged 512 / 1600 too big for the frames the app renders (content frame 960 px, cover 3:1 at most 928 x 309, profile avatar 120 px). One set of numbers serves profile and group images.

## What to build

Change the four `app.media.variants.*` defaults in `MediaProperties.Variants` (longest side, aspect kept, never enlarged):

| Variant | Now | New | Why |
|---|---|---|---|
| `avatarFull` | 512 | **256** | largest avatar rendered is 120 px (2x = 240) |
| `avatarThumb` | 96 | 96 (unchanged) | small avatars in lists |
| `coverFull` | 1600 | **1200** | the client crops a cover to 3:1, so the picture is 1200 x 400; the largest slot is 928 x 309 |
| `coverThumb` | 480 | 480 (unchanged) | 480 x 160 for a 3:1 cover |

Nothing overrides these in any profile (`application*.yml`, the box `server.env`), checked at filing; re-check at pickup. The numbers are shared by `USER_AVATAR`/`GROUP_AVATAR` and `USER_COVER`/`GROUP_COVER`. Update the specs that state the old numbers (`MediaImageProcessorSpec`, `MediaUploadServiceSpec`), `modules/media/CLAUDE.md` and `documentation/md/MEDIA_STORAGE_DESIGN.md` wherever they name 512 or 1600, and add the SERVER release-note line.

**The client keeps its own constants** (`client/src/shared/lib/imageResize.ts`: `AVATAR_SIDE`, `COVER_LONGEST_SIDE`, now 512 and 1600) and they are changed by CLIENT-MEDIA-2, not here: the client's resize only decides how much is uploaded, the server's variants decide what is stored. Until CLIENT-MEDIA-2 ships the client uploads more pixels than the server keeps, which is harmless (the server never enlarges and re-encodes to WebP either way).

**Existing pictures are not regenerated.** Variants are made when an upload is confirmed, so pictures confirmed before this ticket keep their 512 / 1600 FULL copy; they are replaced when their owner uploads a new one. No migration, no sweep change.

## Edge cases

- A picture smaller than the new FULL is stored as it is (never enlarged), as today.
- A screen at 2x pixel density shows a 256 px avatar at up to 128 CSS px and a 1200 px cover at up to 600 CSS px, below the 928 px slot's 2x; accepted by the owner.
- No new endpoint, no deactivated-caller question, no client-visible enum, no notification.

**Out of scope:** the client constants (CLIENT-MEDIA-2); regenerating stored variants; making the client read the sizes from the server; new variants.

**Tests:** `MediaImageProcessorSpec` asserts the new longest sides and that the ratio is kept; a mutation of each of the two numbers is killed.

## Implementation summary (2026-12-15)

**Design as built** (unchanged from the ticket): two defaults in `MediaProperties.Variants` change, `avatarFull` 512 to 256 and `coverFull` 1600 to 1200; `avatarThumb` 96 and `coverThumb` 480 stay. `MediaImageProcessor` already reads them per purpose (avatar or cover, user or group), keeps the aspect ratio and never enlarges, so nothing else in the code changed.

**Census at pickup.** Only `MediaImageProcessor.process` reads the four numbers. No `application*.yml`, `infra/`, workflow or box setting overrides `app.media.variants.*` (grepped). Updated here: `MediaImageProcessorSpec` (a 1200 x 900 avatar is now 256 x 192 with a 96 x 72 THUMB; a 3000 x 1000 cover is 1200 x 400 with a 480 x 160 THUMB; the never-enlarge and alpha cases unchanged), `MediaIntegrationTest` (real upload through MinIO: width 256, height 192). Compatible as they are: `MediaUploadServiceSpec` and `MediaPostgresRaceTest` (512 / 384 are fixture values written by hand, not produced by the processor), the client MSW media handler (a fake 512 x 512). `documentation/md/MEDIA_STORAGE_DESIGN.md` said "avatar 64 / 256 / 512, cover 640 / 1600", which already disagreed with the code (96 and 480): corrected to the real numbers.

**Release notes** (`SERVER.md` Unreleased): new line, rollback line; no manual action.

**Not changed, on purpose.** Stored pictures are not regenerated (variants are made at confirm), so older pictures keep their 512 / 1600 FULL copy until replaced. The client's resize constants (`imageResize.ts`, 512 and 1600) stay and are changed by CLIENT-MEDIA-2, which is noted in that ticket; until then the client uploads more pixels than the server keeps, which is harmless.

**Tests.** The media module specs and `MediaIntegrationTest` pass; the full `:server:test` result is recorded in the PR. Mutation check on `MediaProperties`: each of the four numbers changed (avatar FULL back to 512, cover FULL back to 1600, avatar THUMB, cover THUMB) is killed by `MediaImageProcessorSpec`. IT changes: updated `MediaIntegrationTest` (asserts the new stored size of a real avatar upload); no IT added (no new wiring, write path or concurrency).

**Not proven.** Real R2 and the CDN (MinIO only); how the smaller pictures look in the app (CLIENT-MEDIA-2's UI review, with its new client constants).
