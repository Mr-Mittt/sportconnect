# CLIENT-MEDIA-2 · Group avatar and cover upload

**Status:** `DONE` (2026-12-16, not yet merged)
**Type:** Feature · **Depends on:** CLIENT-MEDIA-1 (the shared hook, now merged), B35 (server, built 2026-12-15, `PUT/DELETE /api/groups/{groupId}/avatar|cover`; ships with this ticket's release).
**Filed:** 2026-12-14, from `/feature media`. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md` § 9.

## What to build

1. **Group create form and the group Settings tab (scope changed 2026-12-15 by B35):** the picture is NOT a field of the group forms. Upload with the CLIENT-MEDIA-1 hook (and its crop dialog, cover ratio 3:1), then call `PUT /api/groups/{groupId}/avatar` or `/cover` with `{mediaId}` (and `DELETE` on the same paths to remove); the answer is the group's general data with the new signed URL. The forms stop sending `avatarUrl` / `coverUrl` (`UpdateGroupPayload` / `UpdateGroupGeneralDataPayload` in `client/src/features/feed/types.ts`): the server refuses any value other than the stored legacy string with `MEDIA_RAW_URL_NOT_ALLOWED`. **Create:** `POST /api/groups` takes no picture; the form creates the group, then calls the two endpoints with the chosen pictures; if an upload or a call fails after the group exists, the group stays without that picture and the user is told to retry from Settings (the group is never rolled back). Only owner or admin see the controls (the server answers `403 GROUP_ADMIN_REQUIRED` otherwise). The group page cover is a 96 px-high strip (`h-24`, object-cover), the crop dialog still uses the 3:1 cover ratio.
2. **Signed URLs expire:** group images come back as **signed URLs** (a private bucket). When a group image fails to load, invalidate that group's query **once** to fetch a fresh URL (no retry loop; a second failure shows the placeholder). Check the TanStack Query `staleTime` of the group lists and detail against the one-hour rounded expiry.
3. **Types, MSW handlers and e2e mocks** for the changed group requests and responses.
4. **i18n (en and vi):** new labels; the MEDIA error codes are already added by CLIENT-MEDIA-1, reuse them and add the `I18N-4` census row for each group form that can show a server error.

5. **Resize constants for profile AND group (owner, 2026-12-15, with server ticket MEDIA-3, `modules/media/docs/MVP/`):** change `client/src/shared/lib/imageResize.ts` from `AVATAR_SIDE = 512` / `COVER_LONGEST_SIDE = 1600` to **avatar 256** and **cover 1200** (the cover is cropped to 3:1, so 1200 x 400), and fix the file's comments and `imageResize` tests. This is one shared hook, so profile (CLIENT-MEDIA-1) and group both change. The server keeps its own copy of the numbers (variants FULL 256 / THUMB 96 for an avatar, FULL 1200 x 400 / THUMB 480 x 160 for a cover): the client's resize decides what is uploaded, the server's what is stored; do not make one read the other.

## Census (at pickup)

Every component that renders a group avatar or cover (`GroupsPage`, the group header and Settings tab, `GroupSettingsTab`, suggested groups, the share and invite dialogs, notifications that show a group) and the group MSW handlers; verdict for each.

## Tests

Vitest for the form and the one-time refetch on an image error; the happy path first, then **stop for the owner's UI review** before wide verification.

## Out of scope

User images (CLIENT-MEDIA-1); group share-preview images. (The cropper exists since CLIENT-MEDIA-1 and is reused, not built here.)

## Implementation summary (2026-12-16, not yet merged)

**Built.** `imageResize.ts` avatar 256 / cover 1200 (profile too). New hooks `useSetGroupPicture` / `useRemoveGroupPicture` (`PUT|DELETE /groups/{id}/avatar|cover`, answer cached in `groupInfo`, `feedKeys.userGroupsAll()` invalidated) and `useApplyGroupPictures` (after create: avatar then cover, a failure keeps the group and toasts `pictures.partialFailure`). New `GroupPictureFields` (two `ImageUploadField`s + crop dialog; one silent re-upload on `MEDIA_NOT_FOUND`; apply failure shown under the picture) used by `GroupPicturesSection` (Settings > General, owner/admin only, applied at once, no Save) and `CreateGroupModal` (ids held until the group exists; Create disabled while an upload runs; `onSubmit(payload, pictures)`). `ImageUploadField` gained `doneText`. `useGroupImageRefresh`: one refetch of `feedKeys.all` per group and picture on an image error, re-armed by a load, a no-op without a QueryClient (so stories stay bare); wired into `GroupCoverBanner`, `SuggestedGroupCard`, `GroupDiscoveryPanel`. `avatarUrl` / `coverUrl` removed from `UpdateGroupPayload` and `UpdateGroupGeneralDataPayload`. en/vi `groups:pictures.*`, `createGroup.picturesHint`; I18N-4 census row added.

**Decisions (owner, at the plan).** Settings applies each upload at once; the discovery list circle shows the avatar (it showed the cover); a picture whose upload had failed before Create is simply not applied (no toast: the failure was already under its field). **Added at the UI review (owner, 2026-12-16):** `GroupCoverBanner` takes the profile header layout (3:1 cover, 120 px avatar two thirds over it, name, members and place on one line).

**Census.** Group picture renderers: `GroupCoverBanner`, `SuggestedGroupCard` (also the Join dialog list), `GroupDiscoveryPanel`: updated here. Notifications, invite dialogs, the group switcher and member lists show no group picture: compatible as-is. `avatarUrl` / `coverUrl` writers: only the two payload types (dropped) and the MSW `PUT /groups/:id` and `generalData` handlers (dropped).

**Verification.** `tsc` and `eslint` clean on the changed files. Vitest: `src/features/groups` and the image-field and profile-modal tests green after fixing two create-modal tests for the new second argument (new: picture hooks, refresh guard, `GroupPictureFields`, a create-modal picture case). Playwright `e2e`, scoped: `group-settings`, `feed-groups-journey`, `group-errors`, `group-geo`, `group-pictures` (4 new cases), `a11y`: 62 passed. Not run: the full Vitest and e2e suites (CI runs them), visual regression (expected baselines listed in BASELINE-UPDATE-6), mutation checks, a real R2 upload, the real server (MSW only).
