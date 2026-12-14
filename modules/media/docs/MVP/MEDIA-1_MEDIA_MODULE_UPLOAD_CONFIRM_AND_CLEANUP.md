# MEDIA-1 · The media module: upload, confirm, variants and cleanup

**Status:** `TODO`
**Type:** Feature (new module) · **Depends on:** INFRA-34 for production (code and tests run against MinIO without it)
**Filed:** 2026-12-14, from `/feature media`. Full design: `documentation/md/MEDIA_STORAGE_DESIGN.md` (read it first; this ticket is the build list, not a second design).

**Review gate:** this ticket fixes the data model and adds scheduled work. **Stop and review with the owner after it**, before U30, B35 and the client tickets build on it.

## What to build

1. **Modules:** `modules/media/media-api` (`MediaService`, `MediaPurpose`, `MediaStatus`, DTOs, error codes) and `modules/media/media-impl` (entity, repository, R2/S3 client, controller, service, sweep job); registered in `settings.gradle` and `server`'s dependencies. `media-impl` depends on `common` and `media-api` only.
2. **Migration** (next free `V###` in `server/src/main/resources/db/changelog/changes/`, registered in the master changelog; the H2 test schema mirror gets the table): `media` with the columns of the design § 4, an index on `(status, status_changed_at)` for the sweep and on `owner_user_id`.
3. **Endpoints:** `POST /api/media/upload-url` and `POST /api/media/{mediaId}/confirm` (design § 5), authenticated by default, the deactivated-caller check in the controller through `UserService` (the service itself has no `UserService` dependency: no bean cycle).
4. **Confirm pipeline:** HEAD for the real size, header-only dimension read (cap on width, height and pixel count) before decoding, re-encode through ImageIO (drops EXIF), variants per purpose, original deleted, compare-and-set `PENDING` → `READY`; a semaphore of 2 with `MEDIA_BUSY` when full. Decide the output format (JPEG/PNG with no new library, or WebP with one) and record it here.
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
