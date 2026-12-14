# CLIENT-MEDIA-2 · Group avatar and cover upload

**Status:** `TODO`
**Type:** Feature · **Depends on:** CLIENT-MEDIA-1 (the shared hook), B35 (server).
**Filed:** 2026-12-14, from `/feature media`. Design: `documentation/md/MEDIA_STORAGE_DESIGN.md` § 9.

## What to build

1. **Group create form and the group Settings tab:** change and remove the group avatar and cover with the CLIENT-MEDIA-1 hook; the forms send `avatarMediaId` / `coverMediaId`, never a raw URL; only the people who may edit the group see the controls (the same rule the settings tab already applies).
2. **Signed URLs expire:** group images come back as **signed URLs** (a private bucket). When a group image fails to load, invalidate that group's query **once** to fetch a fresh URL (no retry loop; a second failure shows the placeholder). Check the TanStack Query `staleTime` of the group lists and detail against the one-hour rounded expiry.
3. **Types, MSW handlers and e2e mocks** for the changed group requests and responses.
4. **i18n (en and vi):** new labels; the MEDIA error codes are already added by CLIENT-MEDIA-1, reuse them and add the `I18N-4` census row for each group form that can show a server error.

## Census (at pickup)

Every component that renders a group avatar or cover (`GroupsPage`, the group header and Settings tab, `GroupSettingsTab`, suggested groups, the share and invite dialogs, notifications that show a group) and the group MSW handlers; verdict for each.

## Tests

Vitest for the form and the one-time refetch on an image error; the happy path first, then **stop for the owner's UI review** before wide verification.

## Out of scope

User images (CLIENT-MEDIA-1); a cropper UI; group share-preview images.
