# U30 · A user's avatar and cover come from an uploaded `mediaId`

**Status:** `TODO`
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
