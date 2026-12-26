# Media storage on Cloudflare R2 — design

**Status:** Designed 2026-12-14 (`/feature media`), nothing built yet. DNS move (INFRA-33) run by the owner: zone active, app records DNS only and resolving to the box, mail, Keycloak and chat work (2026-12-14, owner's word and lookups); 7-day soak running.
**Chain:** INFRA-33 → INFRA-34 → MEDIA-1 (review gate) → U30 + CLIENT-MEDIA-1 → B35 + CLIENT-MEDIA-2. Follow-ups: MEDIA-2, U31, post-impl C2/C3, CHAT-16.
**Supersedes:** the AWS S3 / Lambda wording of `modules/social/post-impl/docs/BACKLOG_V1.md` § Media Support (C1) and the "reuse the upload path" premise of `services/chat/docs/MVP/CHAT-16_FILE_IMAGE_ATTACHMENTS.md`.

## 1. Why

Nothing in the app can upload a file today (found by CHAT-16's pickup, 2026-07-28): `CreatePostRequest.mediaUrls` is a bare string list, `users.avatar_url` / `cover_url` and `groups.avatar_url` / `cover_url` are free text, and no storage service exists. The first real use is **avatars and covers** (users and groups); posts, comments and chat attachments reuse the same pipeline later.

Hosting moved from AWS to Oracle (INFRA-12), so the V1 plan (S3 presigned URLs, Lambda resize, Lambda ClamAV) no longer applies. Storage is **Cloudflare R2** (S3-compatible API, no egress fee, custom domains served through Cloudflare's cache).

## 2. Decisions

| Decision | Choice | Who / when |
|---|---|---|
| First scope | User avatar and cover, group avatar and cover. Not post, comment or chat images, not video. | Owner, 2026-12-14 |
| Upload flow | Presigned PUT straight to R2, then a server **confirm** step. No file bytes pass through Spring. | Owner, 2026-12-14 |
| Buckets | Two: a public one (CDN, stable URLs) and a private one (signed reads). | Owner, 2026-12-14 |
| Processing | The client resizes before upload; on confirm the server re-encodes (drops EXIF), writes the variants and rejects non-images. No Lambda. | Owner, 2026-12-14 |
| Private group images | A private group's cover and avatar must not be public. | Owner, 2026-12-14 |
| Group cover | Included (the `groups.cover_url` column already exists). | Owner, 2026-12-14 |
| Raw URLs on write | Not kept: a client write takes a `mediaId`; a raw `avatarUrl` / `coverUrl` is accepted only when it equals the stored value. | Owner, 2026-12-14 |
| Google avatar | Stays hotlinked (A36); copying it into R2 is follow-up U31. | Owner asked to check it; kept as is |
| DNS | Move the `yoursport.vn` zone from iNET to Cloudflare (so `cdn.yoursport.vn` can front the public bucket). | Owner, 2026-12-14 |
| **All group images in the private bucket, public groups included** | Design choice by Claude, 2026-12-14, so a group flipping public/private never moves objects; reversible (a public group's images could go to the public bucket later). | **Confirmed by the owner, 2026-12-14 (MEDIA-1 pickup)** |
| Dev storage | MinIO in `infra/docker-compose.dev.yml` and in the integration tests (same S3 API), so no Cloudflare account is needed locally. | Proposed |

## 3. Architecture

- **Public bucket** `sc-media-public`, custom domain `cdn.yoursport.vn` (a proxied record Cloudflare creates when the domain is attached). Holds user avatars and covers. URLs are stable, so the chat service's `avatar_url` cache, notifications and link previews keep working with no change.
- **Private bucket** `sc-media-private`, no public access. Holds every group image. The server returns **signed URLs** at read time (a local HMAC calculation, no network call, so no N+1 concern). The expiry is rounded to the hour, so everyone gets the same URL inside the window and the browser can cache it.
- A signed URL expires, so a client list cached past the expiry can show a broken image; the client refetches the group once on an image error (CLIENT-MEDIA-2).
- Objects: the upload lands at `incoming/{mediaId}`; confirm writes the variants to `m/{mediaId}/{variant}` and deletes the original. Variants (longest side, set by `app.media.variants.*`; MEDIA-3, 2026-12-15): avatar FULL 256 / THUMB 96 px, cover FULL 1200 / THUMB 480 px (the client crops a cover to 3:1, so 1200 x 400 and 480 x 160); one set for user and group images; the client keeps its own resize constants.
- **Post pictures (MEDIA-5, 2026-12-25):** purposes `POST_PUBLIC` (public bucket) and `POST_PRIVATE` (private bucket), `Shape.POST`: never cropped, never enlarged, longest side 1280 px full / 480 px thumb (`app.media.variants.post-full` / `post-thumb`), set by the purpose; the bucket a post picture lives in follows the post (B13), so `MediaService.changeBucket(mediaId, ownerId, toPublic)` moves a `READY` or `ATTACHED` picture: both variants are read and written to the other bucket (get and put, because the `Cache-Control` header differs per bucket), `bucket` is switched by a compare-and-set and the old bucket is kept in `cleanup_bucket`, and the sweep deletes the old objects after `app.media.sweep.cleanup-grace` (15 min, so a signed URL or a CDN request in flight still finds them). A public-to-private move does not purge Cloudflare's cache: a copy already cached stays readable there until its TTL ends (accepted, documented).
- R2 lifecycle rule: delete `incoming/` after 1 day (backstop for the sweep).

## 4. Module and data model

New domain module `modules/media` (`media-api`, `media-impl`), depends on `common` only (plus the AWS S3 SDK for the R2 endpoint). `user-impl` and `group-impl` call `media-api`; `MediaController` (in media-impl) calls `UserService` for the deactivated-caller check, and `MediaServiceImpl` does **not** depend on `UserService`, so there is no bean cycle with `UserServiceImpl` → `MediaService`.

Table `media` (owned by media-impl; written by the confirm, claim, release and sweep paths; read by `getUrls` and the sweep; queried by id, by owner and by status):

| Column | Meaning |
|---|---|
| `id` uuid | the `mediaId` (unguessable) |
| `owner_user_id` uuid | the uploader (an id, no foreign key) |
| `purpose` | `USER_AVATAR`, `USER_COVER`, `GROUP_AVATAR`, `GROUP_COVER` |
| `bucket` | `PUBLIC` or `PRIVATE` (from the purpose) |
| `status` | see below |
| `content_type`, `size_bytes`, `width`, `height` | declared at upload-url, real values after confirm |
| `attempts`, `failure_reason` | sweep retries and why a row ended without being used |
| `created_at`, `confirmed_at`, `status_changed_at` | clocks for the sweep |

Statuses (each means one thing):

| Status | Meaning | Can move to |
|---|---|---|
| `PENDING` | the presigned URL was issued; nothing verified | `READY`, `DELETED` |
| `READY` | bytes checked, variants written; can be attached | `ATTACHED`, `DELETED` (never attached after 24 h) |
| `ATTACHED` | a user or group references it | `RELEASED` |
| `RELEASED` | replaced or removed; the sweep deletes its objects | `DELETED` |
| `DELETED` | **final**; objects gone (`failure_reason` says if it was rejected or expired) | — |

`DELETED` rows are purged after 90 days by the same sweep (retention rule).

Holder columns (each domain owns its own):

- `users.avatar_media_id`, `users.cover_media_id` (U30). `avatar_url` / `cover_url` stay and hold the public CDN URL (or a Google or legacy string), so chat sync, the Google rule and all existing DTOs are untouched.
- `groups.avatar_media_id`, `groups.cover_media_id` (B35). The group's DTOs resolve the URL through `MediaService.getUrls(...)` in one batch per page; the old `avatar_url` / `cover_url` strings stay for legacy rows.

## 5. API

- `POST /api/media/upload-url` `{purpose, contentType, sizeBytes}` → `{mediaId, uploadUrl, headers, expiresAt}`. Types: jpeg, png, webp. Size cap 5 MB, the declared size is part of the signature.
- `DELETE /api/media/{mediaId}` (MEDIA-6): the owner releases an unused upload (`PENDING`/`READY` to `RELEASED`); attached, released or deleted ones are left alone; not the caller's or unknown is 404 `MEDIA_NOT_FOUND`. `upload-url` also takes an optional `releaseUnused`: the caller's unused uploads of that purpose are released first.
- `POST /api/media/{mediaId}/confirm` → `{mediaId, status, width, height}`. HEAD the object (real size), read the dimensions from the header before decoding (decompression-bomb guard), re-encode through ImageIO (EXIF dropped by construction), write the variants, compare-and-set `PENDING` → `READY`. Runs on the request thread behind a semaphore of 2 (`MEDIA_BUSY`, 503 with a retry hint, when full).
- `media-api` `MediaService`: `claim(mediaId, ownerId, purpose)` (CAS `READY` → `ATTACHED`), `release(mediaId)`, `getUrls(Collection<UUID>)` → `Map<UUID, String>`.
- Attach fields: `avatarMediaId` / `coverMediaId` on `UpdateProfileRequest` (U30) and on the group create, update and general-data requests (B35). How a field is cleared (explicit `removeAvatar` / `removeCover` or a null) is decided at U30's pickup after reading `updateProfile`.
- All new endpoints are authenticated by default (`SecurityConfig` unchanged).

### Error codes (C12 contract; en/vi client copy in the same change)

`MEDIA_TYPE_NOT_ALLOWED`, `MEDIA_TOO_LARGE`, `MEDIA_NOT_FOUND` (also another owner's or another purpose's id: no leak), `MEDIA_NOT_READY`, `MEDIA_INVALID_IMAGE`, `MEDIA_ALREADY_USED`, `MEDIA_BUSY`, `MEDIA_STORAGE_UNAVAILABLE` (503), `MEDIA_NOT_UPLOADED` (400, confirm before the file arrived), `MEDIA_EXPIRED` (409, the caller's own upload is gone: evicted, expired or released; the client uploads again by itself), and `MEDIA_RAW_URL_NOT_ALLOWED` (U30's, not MEDIA-1's). Registered in `documentation/md/ERROR_CODES.md` and `errors:codes` on the client.

## 6. Account lifecycle

`MediaController` rejects a deactivated caller (`UserService`, explicitly; not left to the filter) on upload-url and confirm. The attach paths (U30, B35) run inside services that already gate the caller; each ticket states the check. A group's permission ("who may change the avatar") is checked in `group-impl` before `claim`.

## 7. Background work: the sweep

One scheduled job in media-impl, hourly, on a **dedicated worker** (not the shared `@Scheduled` thread, per `BACKGROUND_JOBS.md`), at most 100 rows per run, rows taken with `FOR UPDATE SKIP LOCKED`:

- `PENDING` older than 1 hour → delete `incoming/{id}`, mark `DELETED` (`failure_reason = EXPIRED`).
- `READY` never attached after 24 hours → delete the objects, mark `DELETED`.
- `RELEASED` → delete the objects, mark `DELETED`.
- A row with `cleanup_bucket` set (a picture moved between buckets, MEDIA-5) older than the grace (`app.media.sweep.cleanup-grace`, 15 min) → delete its `m/{id}/` objects in the old bucket and clear the column; the row keeps its status. The live bucket is never deleted: if `cleanup_bucket` equals `bucket` (moved away and straight back) the column is only cleared.
- `DELETED` older than 90 days → purge the row.

**When it fails:** a delete that fails leaves the row and bumps `attempts`; the next hourly tick retries; after 5 attempts the row keeps its status with `failure_reason` set and an ERROR line is logged (the operator sees the count in the log; the R2 lifecycle rule still removes `incoming/` objects after a day). Row added to `BACKGROUND_JOBS.md` with MEDIA-1.

## 8. Two at once

- Two confirms of the same `mediaId`: both may process (same output keys, idempotent); the compare-and-set `PENDING` → `READY` lets one win, the loser reads the row back and returns the same success.
- Two attaches of one `mediaId`: CAS `READY` → `ATTACHED`; the loser gets `MEDIA_ALREADY_USED`.
- Sweep vs request: the sweep's `SKIP LOCKED` skips a row a request holds; a `READY` row claimed by a request meanwhile fails the sweep's own CAS and is left alone.
- Replace: the old media goes `ATTACHED` → `RELEASED` in the same transaction that stores the new id; the objects are deleted later by the sweep, never in the request.

## 9. Client

A shared upload hook and component: resize on a canvas (center-crop for avatars, fit for covers; no cropper UI), PUT with progress, confirm, return the `mediaId`. Used in the Account Settings modal and the profile (CLIENT-MEDIA-1) and in the group create and settings forms (CLIENT-MEDIA-2). en/vi copy for every error code, MSW handlers, no change to how `<img>` renders a URL (the repo has no CSP `img-src` rule; the production Caddy and Cloudflare setup must allow the `cdn.` host, checked in INFRA-34).

## 10. Production and infra

- **INFRA-33, DNS to Cloudflare** (owner-run, no code). Plan: export every iNET record (A `yoursport.vn`, A `auth`, CNAME `www`, the Brevo SPF / DKIM / DMARC records, **any MX**, any verification TXT, TTLs); check DNSSEC (must be off before the nameserver change) and that iNET accepts custom nameservers for `.vn`; add the zone to Cloudflare's free plan with 2FA; compare Cloudflare's scanned records line by line with the export; set **every record to DNS only** (grey cloud) so Caddy's certificates, Keycloak, chat WebSockets and Brevo mail behave as today; lower TTLs to 300 s; change the nameservers at iNET; verify (`nslookup` against Cloudflare's nameservers and `8.8.8.8`, the guide § 10 `curl --resolve` list, a test mail with SPF and DKIM passing, a Brevo domain re-check, a Keycloak login, the Caddy certificate log); soak 7 days with the iNET records untouched (rollback = nameservers back at iNET). Afterwards `PRODUCTION_DEPLOYMENT_GUIDE.md` (section 0 prerequisites, section 2, the Brevo records in section 7, the section 17 steps and the history; all say "iNET") are corrected (grep `iNET`), iNET is only the registrar, and DNS edits happen in Cloudflare.
- **INFRA-34, R2 setup:** both buckets, the `cdn.yoursport.vn` custom domain on the public bucket, a token scoped to the two buckets, CORS on both buckets (browser PUT from the app origin), the lifecycle rule on `incoming/`, the settings and secrets on the box (the INFRA-14 / INFRA-22 secret pattern), MinIO in the dev compose (rows in `PORTS.md`), and the guide section with every step marked "(not run yet)" until a result exists.
- Release notes (`SERVER.md`, `BOX.md`) in the same PRs as MEDIA-1 and INFRA-34; `BACKGROUND_JOBS.md` row with MEDIA-1; the guide's history table gets a row per ticket.

## 11. What the tests can and cannot prove

- **Proven:** Spock units per service; a real `@SpringBootTest` integration test with a **MinIO Testcontainer** (presign, PUT, HEAD, confirm, re-encode, variants, delete, and the real bean wiring of `UserServiceImpl` → `MediaService`); the authorization boundaries (another owner's `mediaId`, a deactivated caller, a group member who may not edit) through MockMvc; each requirement mutation-checked (a test that fails without the requirement).
- **Needs real PostgreSQL:** the two-thread race on confirm / claim and the `SKIP LOCKED` sweep; if the IT setup runs them on H2 they are named "not run" in the ticket, never claimed.
- **Not provable in the repo:** real R2 behaviour, the browser CORS preflight, the Cloudflare cache and the DNS move; checked once on the box and recorded in the guide as the owner's word or a pasted output.

## 12. Not changing

The chat service (user avatars stay stable public URLs); post, comment and chat images and video (C2, C3, CHAT-16 reuse this later); the Google avatar hotlink (A36); sport icons under `/images/sports`; the share-preview image `earth.png`; existing stored avatar strings; `SecurityConfig`; Caddy; Keycloak.

## 13. Open points (to settle at pickup)

1. ~~Confirm "all group images in the private bucket"~~ confirmed 2026-12-14.
2. iNET: does it accept custom nameservers for a `.vn` domain, and is DNSSEC on? (INFRA-33: the change worked, so iNET accepted custom nameservers; the DNSSEC state was not reported.)
3. Re-encode format: **WebP** (owner, 2026-12-14); needs one library, chosen at MEDIA-1 Phase 2 (arm64 box, `noexec` `/tmp`).
4. Where a non-member can see a **private** group today (invitations, join requests, search, notifications) and what each shows as its avatar. List queries already filter `isPrivate = false`; the rest is a consumer census at B35's pickup.
5. ~~How a field is cleared (§ 5)~~ decided at U30's pickup (2026-12-15): explicit `removeAvatar` / `removeCover` booleans on `UpdateProfileRequest` (a UUID cannot carry the empty string the other fields use, and a null `mediaId` already means "skip"); a `mediaId` together with its remove flag is `400 MEDIA_CHANGE_CONFLICT`. Groups (B35) take the same form unless their request already has a clearing convention.

## History

| Date | Change |
|---|---|
| 2026-12-14 | Designed in `/feature media`; tickets filed (INFRA-33, INFRA-34, MEDIA-1, MEDIA-2, U30, U31, B35, CLIENT-MEDIA-1, CLIENT-MEDIA-2); INFRA-33 run by the owner. |
| 2026-12-25 | MEDIA-5: post purposes `POST_PUBLIC` / `POST_PRIVATE` (1280 / 480 px), the unused-upload cap counted per owner and purpose, `changeBucket` and the `cleanup_bucket` sweep step (V140). |
