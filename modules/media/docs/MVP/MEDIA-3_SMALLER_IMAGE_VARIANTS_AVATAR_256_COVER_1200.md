# MEDIA-3 · Smaller image variants: avatar FULL 256, cover FULL 1200 (THUMB unchanged)

**Status:** `TODO`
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
