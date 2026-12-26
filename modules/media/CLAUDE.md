# CLAUDE.md — media

Owns every uploaded picture: the `media` table, the S3-compatible client (Cloudflare R2 in production, MinIO in dev and tests), the upload and confirm endpoints, the WebP re-encode and the sweep. Other domains attach a picture by `mediaId` through `media-api` (`MediaService.claim`, `release`, `getUrls`) and keep only that id; a raw URL never comes from the client. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md`; ticket: `docs/MVP/MEDIA-1_*.md`.

## Flow

`POST /api/media/upload-url` (purpose, content type, size) stores a `PENDING` row and returns a presigned PUT URL. **Every raw upload goes to the private bucket under `incoming/{id}`**, even a user picture, because the original may carry EXIF and GPS. The client PUTs, then `POST /api/media/{id}/confirm`: the server reads the object, checks the header (jpeg, png, webp; at most 4000 px a side and 12 MP), decodes, resizes to a thumb and a full variant, encodes both as WebP (pixels only, so no EXIF), writes them to `m/{id}/thumb.webp` and `full.webp` of the bucket the purpose says (USER_* public, **GROUP_* private**, public groups included; MEDIA-4: `GROUP_FUND_QR` is the whole picture, never cropped, 800 / 240 px, chosen by the purpose's `Shape`), flips `PENDING` to `READY` and deletes the raw object. Statuses: `PENDING`, `READY`, `ATTACHED`, `RELEASED`, `DELETED`.

## Rules that are easy to break

- **Every status change is one compare-and-set `UPDATE ... WHERE status = <expected>`** (`MediaRepository`); the row count says who won. `flushAutomatically` yes, `clearAutomatically` **no**: `claim` and `release` join another domain's transaction and must not detach what it loaded.
- **No database transaction is open during an object-store call** (confirm uses `TransactionTemplate` around the CAS only). A confirm that loses the CAS and finds the row gone deletes the variants it wrote.
- **The sweep locks one row at a time with a native `FOR UPDATE SKIP LOCKED`** and re-checks eligibility under the lock (`MediaSweepStep`, `REQUIRES_NEW`). It is native on purpose: the H2 dialect drops the skip-locked hint, so a JPA lock hint would be tested on something PostgreSQL does not run. The two-thread proof is `MediaPostgresRaceTest` (Docker, real PostgreSQL).
- **Private read URLs are signed by `PrivateUrlSigner`, not the SDK presigner**, so the URL text is identical for a whole hour and the browser can cache it (the SDK signs with the current instant, so its URLs never repeat). Signing time is truncated to the hour, valid 2 h. Verified against AWS's published SigV4 example.
- **The upload cap is a count of unused uploads per owner AND purpose** (`max-unused-per-owner`, 10; MEDIA-5): at the cap the owner's oldest unused upload of that purpose (`PENDING` first, then `READY`) is evicted, never refused, so avatar uploads never evict a post picture. An evicted upload answers `MEDIA_EXPIRED` (409) and the client re-uploads silently.
- **Post pictures (MEDIA-5):** `POST_PUBLIC` (public bucket) and `POST_PRIVATE` (private bucket), `Shape.POST`, longest side 1280 px full / 480 px thumb, never enlarged. The caller (post-impl, B13) picks the bucket from the post, not the client: `MediaService.changeBucket(mediaId, ownerId, toPublic)` moves a `READY` or `ATTACHED` picture. It reads both variants and writes them to the other bucket (get and put, not `CopyObject`, because the cache header differs per bucket), switches `bucket` with a compare-and-set and records the old one in `cleanup_bucket`; the sweep deletes the old objects after `app.media.sweep.cleanup-grace` (15 min) and clears the column. After the switch it heads the target variants and writes any that are missing (a move away and straight back races the sweep's cleanup). The sweep never deletes the live bucket. A public-to-private move does not purge Cloudflare's cache.
- **`changeBucket` suspends the caller's transaction (`NOT_SUPPORTED`)**: it does object-store calls, which must not run inside a database transaction. Call it before or after the caller's own transaction, **never after a `claim` of the same picture in that transaction** (the move's own update would wait on the row lock the open transaction holds: it deadlocks with itself).
- **The S3 client uses the JDK HTTP client** (`url-connection-client`), not Apache: the SDK's Apache client needs httpclient5 5.3+ and Spring Boot 3.2's BOM pins 5.2.1 (`NoClassDefFoundError` at start-up). Checksums are `WHEN_REQUIRED` (R2 rejects the default CRC32 trailer); path-style addressing.
- **WebP is native code** (`webp-imageio`, behind ImageIO). It unpacks a library into `com.luciad.imageio.webp.tmpdir`; the production server container is read-only with a noexec `/tmp`, so `infra/oracle/scripts/sportconnect-deploy.sh` points it at the exec tmpfs `/opt/native`. The tmpfs is mounted `uid=10001,gid=10001,mode=0700` **explicitly**: without them it is root-owned on some Docker versions (the box, 2026-12-21) and the loader cannot create its `.lck` file, so every confirm returns a 500. Proven by `infra/scripts/test-server-native-lib.sh` (cases 3b, 3c, 7a, 7b).
- **A deactivated caller is refused** by the request filter (401) and again by `MediaController.requireActiveCaller`, which does not rely on the filter.
- The prod profile has **no defaults** for the six `MEDIA_*` settings: a server without them must not start (guide section 19).

## Tests

```bash
./gradlew :modules:media:media-impl:test                      # Spock: signer, image processor (real WebP), upload/confirm, claim/URLs, sweep
./gradlew :server:test --tests "*MediaIntegrationTest"        # Docker: real MinIO, MockMvc, H2
./gradlew :server:test --tests "*MediaPostgresRaceTest"       # Docker: real PostgreSQL, racing threads
```

Not provable here: real R2 (including that it accepts the presigned PUT with its signed content-length: `infra/scripts/verify-media-storage.mjs`, the owner's live check), the arm64 load of the WebP library, two real server instances.
