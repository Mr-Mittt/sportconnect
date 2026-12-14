# B35 · A group's avatar and cover come from an uploaded `mediaId` (private bucket, signed reads)

**Status:** `TODO`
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
