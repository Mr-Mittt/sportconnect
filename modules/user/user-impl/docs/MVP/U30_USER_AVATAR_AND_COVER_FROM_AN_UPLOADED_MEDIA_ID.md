# U30 · A user's avatar and cover come from an uploaded `mediaId`

**Status:** `DONE` 2026-12-15
**Type:** Enhancement · **Depends on:** MEDIA-1 (media backlog; its review gate first). **Client:** CLIENT-MEDIA-1.
**Filed:** 2026-12-14, from `/feature media`. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md` § 4–6.

`avatarUrl` and `coverUrl` on `UpdateProfileRequest` are free text today: the server stores any string a client sends. After this ticket a client sets them by sending a `mediaId` it uploaded through MEDIA-1.

## What to build

1. **Migration:** `users.avatar_media_id` and `users.cover_media_id` (uuid, nullable, no foreign key across domains).
2. **`UpdateProfileRequest`:** `avatarMediaId` and `coverMediaId`. `updateProfile` calls `MediaService.claim(mediaId, callerId, USER_AVATAR | USER_COVER)`, stores the id, and sets `avatar_url` / `cover_url` to the public CDN URL from `MediaService.getUrls`. The previous media of that field (if any) is `release`d in the same transaction. A user's images live in the public bucket, so every existing reader of `avatarUrl` and the chat sync (`user.profile_updated`, published when the avatar changes, as today) keep working unchanged.
3. **Raw URLs:** a client-sent `avatarUrl` / `coverUrl` is accepted only when it equals the stored value (so an edit that does not touch the picture still works, including a Google or legacy URL); any other value is `400` `MEDIA_RAW_URL_NOT_ALLOWED`. The server-side Google fill (`applyGoogleAvatarOnce`, A36) is not a client write and is untouched.
4. **Clearing a picture:** decide at pickup after reading `updateProfile` (an explicit `removeAvatar` / `removeCover`, or a null `mediaId`); the previous media is `release`d.
5. **Account lifecycle:** `updateProfile` is already an authenticated service call; state in the conclusion how a deactivated caller is refused there (do not assume the filter), and that `claim` is only reached after that check.
6. **Errors:** the MEDIA-1 codes surface through this endpoint; the one new code is `MEDIA_RAW_URL_NOT_ALLOWED` (400): MEDIA-1 did **not** register it (checked 2026-12-15; it is this ticket's), so U30 adds it to `ERROR_CODES.md` and to the client's `errors:codes` (CLIENT-MEDIA-1 lists it already).

## Census (at pickup, before writing)

Contracts touched: `UpdateProfileRequest` (new fields, a narrowed meaning of `avatarUrl` / `coverUrl` on write), `users` (two columns). Consumers to list with a verdict each: every caller of `updateProfile`; the client profile and Account Settings forms and the MSW `/users/me` handlers (CLIENT-MEDIA-1); `InternalUserSyncService` and the chat sync (unchanged: the URL field keeps its meaning); the Keycloak-user provisioning path and `AuthServiceImpl` (they set `avatar_url` server-side); `grep -rn "avatarUrl\|coverUrl"` over all modules (about 25 files read them, none should need a change).

## Tests

Spock for the claim, release and equal-value rules; **IT** (MinIO-backed, MockMvc): upload → confirm → `PUT` profile with the `mediaId` → the response and `GET` show the CDN URL; another owner's `mediaId` and a raw foreign URL refused; replacing releases the old media; a deactivated caller refused; an edit that echoes the stored Google URL still works. Mutation-check each. Report the IT changes in the conclusion.

## Out of scope

Copying the Google picture into R2 (U31); the client (CLIENT-MEDIA-1); group images (B35).


---

## Implementation summary (2026-12-15)

**Decisions at pickup.** Clearing a picture (item 4): explicit `removeAvatar` / `removeCover` booleans, because a UUID field cannot carry the empty string that clears other fields and a null `mediaId` already means "skip". A `mediaId` together with its remove flag is `400 MEDIA_CHANGE_CONFLICT` (a new defensive code beside `MEDIA_RAW_URL_NOT_ALLOWED`; both are in `ERROR_CODES.md` and in CLIENT-MEDIA-1's code list). User pictures stay public (owner, 2026-12-15); the media ids are not returned in `UserResponse`, only the URL.

**Design (as approved).**
- `V132`: `users.avatar_media_id`, `users.cover_media_id` (uuid, nullable, no foreign key). Columns, not a table: one id per field, never queried by id or joined.
- `UpdateProfileRequest`: `avatarMediaId`, `coverMediaId`, `removeAvatar`, `removeCover`. `avatarUrl` / `coverUrl` stay but are accepted only when equal to the stored value (blank equals "").
- `updateProfile`: both pictures are decided before any field is touched (`resolvePicture`): conflict, raw URL, the stored id again (nothing to do), removal of nothing (nothing to do). Then `applyPictures`: `claim(id, caller, USER_AVATAR | USER_COVER)`, `release` of the previous uploaded picture, one `getUrls` call for both, the id and the public CDN URL stored. `claim` and `release` join the save's transaction, so a later failure in the same save undoes them.
- Two at once: a request that changes a picture loads the user with `findByIdForUpdate` (and checks the active flag itself). Without it two saves both read the same old id, both release it, and the picture of the one that loses the row stays `ATTACHED` with nothing pointing at it. A request that changes no picture keeps the plain lookup, so the common save takes no lock.
- Account lifecycle: a deactivated caller never reaches the media module: the request filter refuses the token (401), and the service refuses on its own (the lock path filters on the active flag, `404`) before `claim`.

**Census (verdicts).** Callers of `updateProfile`: `UserController` only, updated by the request fields. Readers of `avatarUrl` / `coverUrl` (about 33 files in session, group, user, auth, chat sync): compatible as-is, the URL keeps its meaning. Other writers of `users.avatar_url`: email change (clears a Google URL only: compatible), the A36 Google fill (fills a blank avatar once: compatible), deactivation (does not touch it: compatible). Client: `profileEditDraft.ts` sends `avatarUrl` / `coverUrl` when they differ, which is now `400 MEDIA_RAW_URL_NOT_ALLOWED` for any new value; **deferred to CLIENT-MEDIA-1** (filed, client backlog row 41). The two ship together; the release notes say so.

**What was built differently from the plan.** Nothing in the design changed. One premise of a test did: "a failed claim saves nothing" cannot be shown with mocks (the entity is mutated in memory before the transaction rolls back), so the Spock case asserts only that nothing is released or saved, and the real rollback is the IT's (a later `HEIGHT_OUT_OF_RANGE` in the same save leaves the new picture `READY` and the old one `ATTACHED`).

**Tests.**
- Spock `UserProfilePictureSpec` (13): claim purposes, replace and release order, one URL lookup, same id again, removal (uploaded and legacy URL), conflict, raw URL rule incl. echo, deactivated caller, lock vs plain lookup. The five existing specs that build `UserServiceImpl` got the new constructor argument; two existing cases that sent a raw `avatarUrl` now send a `mediaId`.
- IT `UserProfilePictureIntegrationTest` (10, real MinIO, MockMvc, H2): set avatar and cover and fetch the stored CDN URL (it serves WebP unsigned), replace and remove, echo keeps the picture, another owner's id and another purpose are `MEDIA_NOT_FOUND`, not ready and expired, raw URL and conflict refused, rollback of claim and release when the save fails later, deactivated caller (401 at the filter, `ResourceNotFoundException` from the service).
- Race `UserProfilePicturePostgresRaceTest` (2, real PostgreSQL, two threads, real `UserServiceImpl` and `MediaServiceImpl`; the media service makes both threads meet inside `claim`, so without the lock the overlap is certain): two replacements at once leave exactly one attached picture and it is the stored one; a set and a remove at once end consistent.
- Mutation checks (11 real, run through `$TEMP/mutate-u30.py`): cover purpose, release of the old picture, the raw-URL rule, the conflict check, the row lock (killed only by the race test), the active filter on the lock path, the same-id no-op, URL cleared on removal, one batched URL call, claim for the caller, and the blank echo: every one killed. One mutant (an `.or()` that changed nothing) was equivalent and is not counted.

**Not proven.** Two real server instances (two threads on one real PostgreSQL stand in); Cloudflare R2 and the real CDN host (MinIO stands in); the client form (CLIENT-MEDIA-1).

**Full suite (2026-12-15).** `./gradlew :modules:user:user-impl:test :server:test`: 1464 tests, 1 failed: `GroupErrorCodesIntegrationTest.pinPost_fromAnotherGroup_is400PostNotPinnable` answered 500 instead of 400 (group pinning, which U30 does not touch). Re-run on its own the same class passed 44 of 44. I did not capture the 500's stack, so the cause is not known; it is recorded as an unexplained, order- or load-dependent failure, not as proven unrelated. The run took 1 h 4 min wall clock, inflated by a pause in the session; no clean timing exists.
