# B35 · A group's avatar and cover come from an uploaded `mediaId` (private bucket, signed reads)

**Status:** `DONE (built 2026-12-15; branch feature/B35-group-avatar-cover-media, not merged yet)`
**Type:** Enhancement · **Depends on:** MEDIA-1 (its review gate first); B35 can follow U30. **Client:** CLIENT-MEDIA-2.
**Filed:** 2026-12-14, from `/feature media`. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md` § 3–6. Owner rule (2026-12-14): **a private group's cover and avatar must not be public**; the design stores **all** group images in the private bucket (not yet confirmed by the owner for public groups, design § 2).

## What to build

1. **Migration:** `groups.avatar_media_id` and `groups.cover_media_id` (uuid, nullable). `groups.avatar_url` / `cover_url` stay for existing rows (legacy strings).
2. **Requests:** `avatarMediaId` / `coverMediaId` on the group create request, `UpdateGroupRequest` and `UpdateGroupGeneralDataRequest` (the column `groups.cover_url` already exists and `getGroupGeneralData` already returns it; verify at pickup what create and update accept). Same raw-URL rule as U30: a client `avatarUrl` / `coverUrl` is accepted only when equal to the stored value, else `400` `MEDIA_RAW_URL_NOT_ALLOWED`. Same clearing rule as U30.
3. **Permission:** whoever may change the group today (owner, and admins where `updateGroup` / `updateGroupGeneralData` allow it) is checked in `group-impl` **before** `MediaService.claim`; the creator of a new group claims inside `createGroup`. The previous media is `release`d in the same transaction.
4. **Reads:** every place that builds a group avatar or cover (about 22 sites in `GroupServiceImpl` plus `SuggestedGroupRow`, `GroupInfoResponse`, `GroupGeneralDataResponse`, `GroupMemberSearchResultResponse`, `SuggestedGroupResponse`) resolves the URL through **one batch `MediaService.getUrls(ids)` per page** (a map, never a call per group: the N+1 rule), falling back to the legacy string when there is no media id. A helper in `GroupServiceImpl` keeps the 22 sites to one path.
5. **Private groups:** browse and suggested queries already filter `isPrivate = false`, so a non-member never gets such a group in a list. Census at pickup every other place a **non-member** can see a private group's avatar (invitations, join requests, search, notifications, session pages that name the group) and decide each: signed URL for a member or invitee, nothing for others.
6. **Group flips public/private:** nothing moves (all group images are in the private bucket); a test proves it.
7. **Account lifecycle:** state how a deactivated caller is refused on each write path (explicit `UserService` check, not assumed from the filter).

## Census (at pickup, before writing)

Contracts touched: the three group request DTOs and every group response DTO (a URL that is now signed and **expires**: the hour-rounded expiry is in the design), `groups` (two columns). Consumers to list with a verdict each: `session-impl` and `post-impl` (read the group name or avatar through `group-api`, `GroupService.getPublicActiveGroupIds`, B26's suggested-groups read), the notification payloads that carry a group avatar (a stored signed URL would expire: carry the id and resolve at read time, or leave the avatar out), the chat service (confirm that group avatars are not part of its sync; `services/chat/internal/sync/types.go` only carries the user avatar), the client group forms and MSW handlers (CLIENT-MEDIA-2).

## Tests

Spock for the helper and the batch resolve (no per-item calls); **IT** (MinIO-backed, MockMvc): a member sees a signed URL for a private group, a non-member of a private group cannot read it, an owner changes the avatar and the old media is released, a non-admin member is refused, a deactivated caller is refused, flipping private → public → private changes no object; a page of groups resolves its URLs with one `getUrls` call. Mutation-check each. Report the IT changes in the conclusion.

## Out of scope

User images (U30); the client (CLIENT-MEDIA-2); moving legacy `avatar_url` strings into media; group share-preview images.

## Scope change 2026-12-15 (owner, at Phase 3): dedicated avatar and cover endpoints

**Why.** Owner's decision: changing a group's picture is its own call, not a field on the general update. This also removes the two problems the general update had: the remove flags with their `MEDIA_CHANGE_CONFLICT` case, and a client echoing a signed URL back on an unrelated edit.

**Replaces item 2 (requests) and the clearing rule.**
- `PUT /api/groups/{groupId}/avatar` and `PUT /api/groups/{groupId}/cover`, body `{ "mediaId": uuid }`; `DELETE` on the same two paths removes the picture. Owner or admin only (`canManageMembers`, as `updateGroup`), checked before `claim`; the group row is locked while it runs; the previous uploaded picture is `release`d in the same transaction.
- `updateGroup` and `updateGroupGeneralData` no longer take media fields and no remove flags. Their raw `avatarUrl` / `coverUrl` keep working only when equal to the stored legacy string (an old client keeps working); any other value is `400 MEDIA_RAW_URL_NOT_ALLOWED`.
- `MEDIA_CHANGE_CONFLICT` is not used by groups.
- **`createGroup` takes no pictures (owner, 2026-12-15, option B):** a new group starts without them and the client calls the dedicated endpoints right after; so a failed picture upload after creation leaves a group without its picture, retried from Settings (CLIENT-MEDIA-2 must say so). The create request and `createGroup` are unchanged by this ticket, except that a raw `avatarUrl` / `coverUrl` on create is refused (there is no stored value to equal).

Everything else in this ticket (reads through one batch `getUrls` per page, private bucket for all group images, the private-group census, account lifecycle, tests) is unchanged.

## Implementation summary (2026-12-15)

**Design as built.** A group's avatar and cover are uploaded pictures, set only through four dedicated endpoints (owner or admin): `PUT /api/groups/{groupId}/avatar` and `/cover` (body `{mediaId}`), `DELETE` on the same paths. The group row stores only the media ids (`groups.avatar_media_id`, `cover_media_id`, V133, two nullable columns, no new table); a signed URL expires, so **every read resolves the URL**, never a stored one. All group pictures are in the private bucket (public groups included), so a private/public flip moves no object. The FULL variant is used for every read (THUMB is not read by anyone yet).

**What was built.**
- `GroupPictures` (group-impl): `set` (claim with `GROUP_AVATAR` / `GROUP_COVER`, release the previous one, clear the legacy URL; the same id again is a no-op), `remove`, `urlsFor(groups)` / `urlsForIds` (**one** `MediaService.getUrls` call per page), `avatarUrl` / `coverUrl` (signed URL, else the legacy string), `requireRawUrlUnchanged` (`400 MEDIA_RAW_URL_NOT_ALLOWED`).
- `GroupServiceImpl.setGroupPicture` / `removeGroupPicture`: lock the group row (`findActiveByIdForUpdate`), then `canManageMembers`, then an explicit active check (`UserService.getActiveUserIds`); both failures are `403 GROUP_ADMIN_REQUIRED`; only then `claim`. `claim` / `release` join the caller's transaction.
- Every response builder that carries a picture (`GroupResponse`, `GroupSearchResponse`, `SuggestedGroupResponse`, `GroupInfoResponse`, `GroupGeneralDataResponse`, and the user's group list) resolves its URLs through `GroupPictures` with one batch per page; `SuggestedGroupRow` now carries `avatarMediaId`.
- `createGroup` takes no picture and no URL; `updateGroup` and `updateGroupGeneralData` take no media fields; a raw `avatarUrl` / `coverUrl` is accepted only when equal to the stored legacy string.
- group-api: `GroupPicture` enum, `SetGroupPictureRequest`, two `GroupService` methods with Javadoc. group-impl now depends on `media-api`.
- No new error codes (`MEDIA_RAW_URL_NOT_ALLOWED` gains group endpoints in `ERROR_CODES.md`; the media codes come from `claim`).

**Divergences from the filed ticket.** The filed ticket put `mediaId` fields and remove flags on the general update; the owner replaced that with the dedicated endpoints (see the scope change above), so `MEDIA_CHANGE_CONFLICT` is unused for groups and there are no remove flags. `createGroup` takes no pictures (option B).

**Consumer census.** group-impl only: the five response mappers, the three list reads, `createGroup`, `updateGroup`, `updateGroupGeneralData` (updated here). Other backend modules: none read a group's `avatarUrl` / `coverUrl` (checked by grep). Client: `UpdateGroupPayload` / `UpdateGroupGeneralDataPayload` in `client/src/features/feed/types.ts` still list `avatarUrl` / `coverUrl` and the group forms still send them; compatible for an unchanged value, refused otherwise: CLIENT-MEDIA-2 (filed) moves them to the new endpoints.

**Tests.** `GroupServiceImplSpec` +14 cases (permission before claim, active check, release, no-op, raw URL, one batch call, legacy fallback). `GroupPictureIntegrationTest` (new, 15 cases, real pipeline + MinIO): signed URL that serves and an unsigned one that does not, owner/admin/member/non-member, another owner's, wrong-purpose, pending, released and already-used pictures, raw URL on create/update/general data, legacy echo, deactivated owner, private group visibility, public group seen by a stranger (read and suggested), private/public flip moves no object, one `getUrls` call for a page of four groups. `GroupPicturePostgresRaceTest` (new, real PostgreSQL, 2 cases): two admins replacing at once, and a set against a remove, leave no attached picture nobody points at. Mutation check: 21 mutations of the requirements (purpose, release, no-op, raw URL on all three paths, legacy clearing and fallback, batch resolve, lock, active check, permission, every response mapper, private-group gate) all killed.

**Not proven.** The real R2 / CDN host (only MinIO); two real server instances (two threads on one real PostgreSQL stand in for them); the INFRA-34 private bucket on the box has not been run by the owner.
