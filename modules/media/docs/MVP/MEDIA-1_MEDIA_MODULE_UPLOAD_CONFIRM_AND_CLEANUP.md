# MEDIA-1 · The media module: upload, confirm, variants and cleanup

**Status:** `DONE` 2026-12-15 (built on branch `feature/MEDIA-1-media-module`, uncommitted until the owner asks; review gate pending)
**Type:** Feature (new module) · **Depends on:** INFRA-34 for production (code and tests run against MinIO without it)
**Filed:** 2026-12-14, from `/feature media`. Full design: `documentation/md/MEDIA_STORAGE_DESIGN.md` (read it first; this ticket is the build list, not a second design).

**Review gate:** this ticket fixes the data model and adds scheduled work. **Stop and review with the owner after it**, before U30, B35 and the client tickets build on it.

## What to build

1. **Modules:** `modules/media/media-api` (`MediaService`, `MediaPurpose`, `MediaStatus`, DTOs, error codes) and `modules/media/media-impl` (entity, repository, R2/S3 client, controller, service, sweep job); registered in `settings.gradle` and `server`'s dependencies. `media-impl` depends on `common` and `media-api` only.
2. **Migration** (next free `V###` in `server/src/main/resources/db/changelog/changes/`, registered in the master changelog; the H2 test schema mirror gets the table): `media` with the columns of the design § 4, an index on `(status, status_changed_at)` for the sweep and on `owner_user_id`.
3. **Endpoints:** `POST /api/media/upload-url` and `POST /api/media/{mediaId}/confirm` (design § 5), authenticated by default, the deactivated-caller check in the controller through `UserService` (the service itself has no `UserService` dependency: no bean cycle).
4. **Confirm pipeline:** HEAD for the real size, header-only dimension read (cap on width, height and pixel count) before decoding, re-encode through ImageIO (drops EXIF), variants per purpose, original deleted, compare-and-set `PENDING` → `READY`; a semaphore of 2 with `MEDIA_BUSY` when full. **Output format: WebP** (owner, 2026-12-14, asked why the server re-encodes at all: the browser PUTs straight to R2, so the client's resize cannot be trusted; the server is the only place that can prove it is an image, drop EXIF/GPS, cap size and write fixed variants). ImageIO has no WebP codec, so this adds **one library** to the server, chosen at Phase 2 after checking it on the production box's CPU (the A1 box is arm64) and under the box's `noexec` `/tmp` (native libraries must load from the exec tmpfs `/opt/native`, see BOX 0.2.1); if no library passes, come back to the owner before falling back to JPEG.
5. **`MediaService`:** `claim`, `release`, `getUrls(Collection<UUID>)` (public bucket → `MEDIA_PUBLIC_BASE_URL/m/{id}/{variant}`, private bucket → a signed URL with the expiry rounded to the hour; one batch call, no per-item loop).
6. **Sweep job** (design § 7): hourly, dedicated worker, 100 rows per run, `FOR UPDATE SKIP LOCKED`, the four rules, attempts capped at 5, ERROR log. Add its row to `documentation/md/BACKGROUND_JOBS.md` **with the "when it fails" answer**.
7. **Settings:** `app.media.*` (endpoint, buckets, public base URL, size cap, variant sizes, TTLs), the `prod` profile with no defaults for the endpoint and keys, a dev profile pointing at MinIO.
8. **Error codes** (design § 5) registered in `documentation/md/ERROR_CODES.md`; their en/vi client copy is filed in CLIENT-MEDIA-1 (user-visible: do not rely on the English `message`).
9. **Release notes:** `documentation/release-notes/SERVER.md` under `## Unreleased` (Changes, the new settings as a **manual action on the box**, Rollback, Depends on INFRA-34); the production guide history row.
10. Mark C1 of `modules/social/post-impl/docs/BACKLOG_V1.md` as delivered by this ticket and add a pointer to CHAT-16 (done at filing; re-check at close).

## Census (at pickup, before writing)

New module, new table, new endpoints: no existing consumer changes. Check at pickup: `server`'s `application*.yml` and the H2 schema mirror, the `SecurityConfig` rule list (the new paths must stay authenticated), `infra/documentation/PORTS.md` and `REDIS_KEYS.md` (no Redis key is planned; add a row if one appears).

## Tests

- Spock: purpose and type and size validation, status transitions, the URL builder (public and signed, hour-rounded expiry), the sweep's selection and its attempts cap.
- **IT** (`server/src/test/java/com/sportconnect/integration/`, a MinIO Testcontainer): upload-url → PUT → confirm → a ready media with variants and no EXIF; a non-image and an oversized image rejected; another owner's `mediaId` and a deactivated caller refused through the real pipeline and `GlobalExceptionHandler`; two confirms of one id; two claims of one id (the loser gets `MEDIA_ALREADY_USED`); the sweep deleting an expired `PENDING`, an unattached `READY` and a `RELEASED`; the real context starts with the new beans.
- Each requirement mutation-checked. The two-thread race and `SKIP LOCKED` need real PostgreSQL: if the IT cannot run them there, say "not run" in this ticket.
- **Report the IT changes** (files added or updated, what each test covers) in the conclusion.

## Out of scope

Attaching to users or groups (U30, B35); the client (CLIENT-MEDIA-1 / 2); post, comment and chat images and video; malware scanning (MEDIA-2); Cloudflare transformations.

## Scope changes

- 2026-12-14 (owner at pickup): all group images, public groups included, live in the **private** bucket (confirmed; design § 2). Output format is WebP (above).

## Implementation summary (2026-12-15)

**Built:** modules `media-api` (`MediaService.claim/release/getUrls`, `MediaPurpose`, `MediaStatus`, `MediaVariant`, DTOs) and `media-impl` (entity, repository, S3 storage, signer, image processor, upload/confirm service, claim/URL service, sweep step/runner/worker/job, controller); migration `V131__create_media.sql` (+ H2 mirror); `app.media.*` settings (dev defaults in `application.yml`, no defaults in `application-prod.yml`); `ServiceUnavailableException` can carry its own code (census of its 27 users: compatible, they keep `SERVICE_UNAVAILABLE`).

**Where it differs from the plan or the design (all deliberate, all in this ticket's review):**
- **Raw uploads always go to the private bucket** (`incoming/{id}`), also for a public-bucket purpose: an original with EXIF must never be publicly readable, even for the minutes before confirm. The design said "the bucket of the purpose".
- **Private read URLs use a hand-written SigV4 query signer** (`PrivateUrlSigner`), not the SDK presigner, so a URL is the same text for an hour and browser-cacheable. The SDK presigner is used for the PUT. The signer is checked against AWS's published example and accepted by MinIO (and refused when tampered or unsigned).
- **At the limit of 10 unused uploads the oldest is evicted** instead of `MEDIA_TOO_MANY_PENDING` (owner, 2026-12-14: multi-image upload must not hit a wall). New codes `MEDIA_EXPIRED` (409, the client re-uploads silently) and `MEDIA_NOT_UPLOADED` (400, confirm before the file arrived). `MEDIA_RAW_URL_NOT_ALLOWED` is **not** registered here: it is U30's.
- **JDK HTTP client for the S3 SDK** (the Apache one crashes on Spring Boot 3.2's pinned httpclient5; found by the integration test, which the mocked specs could not).
- **Sweep keeps the 90-day purge and an hourly interval, both settings** (owner). `MediaSweepWorker` is a dedicated thread (the scheduler thread only nudges it).
- **Deploy change:** `JAVA_TOOL_OPTIONS` of the server container gains `-Dcom.luciad.imageio.webp.tmpdir=/opt/native` (BOX release note, guide section 19, `test-server-native-lib.sh` 3b/3c).

**Docs updated:** `BACKGROUND_JOBS.md` (job row and "when it fails"), `ERROR_CODES.md` (media section), `release-notes/SERVER.md` and `BOX.md`, `PRODUCTION_DEPLOYMENT_GUIDE.md` (section 19, history row), `MEDIA_STORAGE_DESIGN.md`, `modules/media/CLAUDE.md` (new), the U30 and CLIENT-MEDIA-1 tickets (the raw-URL code is U30's; CLIENT-MEDIA-1 now says how to treat `MEDIA_EXPIRED`, `MEDIA_NOT_UPLOADED`, `MEDIA_BUSY`), `PROGRESS.md`.

**Tests (all run 2026-12-15):** 53 Spock specs in `media-impl` (signer incl. AWS example, real WebP processor, upload/confirm, claim and URLs, sweep rules and cap, purpose-to-bucket mapping); `MediaIntegrationTest` 16 (real MinIO + MockMvc + H2); `MediaPostgresRaceTest` 7 (real PostgreSQL, racing threads); `test-server-native-lib.sh` 9 of 9; `test-media-storage-dev.sh` 13 of 13. Mutation-checked, each killed by a named test: signer hour truncation, sweep attempt cap, eviction order, raw upload to the purpose's bucket, removal of variants on a lost race, deletion of the raw upload, claim without the status condition, `SKIP LOCKED` removed, re-check under the lock removed, claim without the owner, a group purpose in the public bucket. Four of those first looked killed but were not (an unused `@Param` made the whole context fail; a spec that read the enum from itself): they were redone with mutations that keep the query valid, and one real survivor produced `MediaPurposeSpec`.

**Not proven (stated, not hidden):** real Cloudflare R2 (the owner's live check, INFRA-34 section 19; includes whether R2 accepts the presigned PUT with a signed `content-length`, proven on MinIO only); loading the WebP native library on the arm64 box (the arm64 library is bundled, only the x86 one was loaded); two real server instances (two threads of one JVM on one real PostgreSQL stand in); the browser CORS preflight.

