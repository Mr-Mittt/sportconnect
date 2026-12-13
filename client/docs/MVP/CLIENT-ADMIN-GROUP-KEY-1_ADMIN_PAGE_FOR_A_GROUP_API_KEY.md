# CLIENT-ADMIN-GROUP-KEY-1 · Admin page for a group's API key

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B33 (the admin endpoints)
**Filed:** 2026-12-13, from `/feature` (design: `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`).

## What it does

An ADMIN page to manage the one third-party key of a group.

- `client/src/features/admin/AdminGroupApiKeyPage.tsx`: enter a group id, show the key's metadata (prefix, label, created and rotated dates) or "no key"; Create, Rotate, edit the label, Revoke (with a confirmation).
- Create and Rotate show the raw key once in a dialog with a copy button and the words that it cannot be shown again; closing the dialog drops it from memory.
- Route in `client/src/router.tsx` (under the existing `ProtectedRoute requiredRole="ADMIN"`), a `NavLink` in `AdminLayout.tsx`, an entry in `AdminIndex.tsx`, query keys in `queryKeys.ts`, API calls and types hand-mirrored from B33 (list the fields in the ticket at pickup).
- Text is hardcoded English like `AdminSportsPage` and `AdminImportPage` (owner, 2026-12-13); check `client/src/locales/noHardcodedText.test.ts` does not scan the admin folder. Server errors (`GROUP_API_KEY_EXISTS`, `GROUP_NOT_FOUND`, `GROUP_API_KEY_NOT_FOUND`) show the server message.
- Update `client/e2e/mocks` MSW handlers for the new endpoints.

## Edge cases

Unknown or inactive group id shows the 404 message; a second Create shows the 409; Rotate and Revoke ask for confirmation; the raw key is never kept in the query cache, local storage or the URL.

## Out of scope

Group-owner self service, several keys, a groups search or picker, i18n for admin.

## Tests

One Vitest for the happy path (create, show once, copy, revoke), then stop for the owner's UI review (project rule); wide Vitest and e2e only after it. CLIENT release-note line.
