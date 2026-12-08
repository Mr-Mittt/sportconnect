# CLIENT-SHARE-3 · A proper link-preview card image

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** none (B12 already serves the card). **Release with:** the rest of the shared-link chain, or later; the card works without it.
**Filed:** 2026-12-08, from B12 (post-impl): the owner chose `client/public/earth.png` as the card image for now, since the web app has no image made for a link preview.

## What it does

Every link-preview card (post B12, session SESSION-98, boards) shows the web app's `/earth.png` as `og:image`. Chat apps want roughly a 1200x630 PNG or JPG (no SVG) and crop other shapes. Provide a brand image `client/public/share-card.png` (1200x630, YourSport name and logo, safe margins), and point the server at it (`IMAGE_PATH` in `PostSharePreviewService`, the same constant in the SESSION-98 services). Decide whether the card text should also have a Vietnamese variant (a crawler sends no language, so it would be one bilingual line or a per-link choice).

**Out of scope:** a per-post or per-session generated image; a post's own photo (no media is persisted yet).

**Tests:** the server IT of B12 asserts the image address; update it with the path. Not provable here: how each chat app crops the image.

**Release notes:** `CLIENT.md` (the new file) and `SERVER.md` (the new path), if it ships on its own.
