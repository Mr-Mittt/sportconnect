# B33 · Group API key: the table and the admin CRUD

**Status:** `TODO`
**Type:** New Feature
**Depends on:** none (A40, B34, SESSION-103 and CLIENT-ADMIN-GROUP-KEY-1 build on it)
**Filed:** 2026-12-13, from `/feature` (design: `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`). **Review gate:** stop and review with the owner after this ticket, because it fixes the data model.

## What it does

One secret key per group that a third party can use to read the group's fund and statistics (the reads are A40, B34 and SESSION-103). This ticket makes the key and lets an ADMIN manage it.

- V131 `group_api_keys` (no foreign keys): `id`, `group_id` UNIQUE, `key_hash` UNIQUE, `key_prefix`, `label` nullable, `created_by`, `created_at`, `rotated_at`. Mirror it in `server/src/test/resources/schema.sql`.
- Entity and repository in group-impl; `GroupApiKeyService` in group-api with `verify(rawKey)` returning the group id (used by A40) and the admin methods; implementation in group-impl.
- Key = `sck_` + 32 random bytes base64url; only the SHA-256 is stored; the raw key is returned once (create, rotate); the first 8 characters are kept as `key_prefix`.
- `GroupApiKeyAdminController`, `@PreAuthorize("hasRole('ADMIN')")`, `/api/admin/groups/{groupId}/api-key`: `GET` (metadata only, 404 `GROUP_API_KEY_NOT_FOUND` if none), `POST` (create, 409 `GROUP_API_KEY_EXISTS`), `POST /rotate`, `PATCH` (label), `DELETE` (revoke, deletes the row).

## Edge cases

- Create races: `INSERT ... ON CONFLICT DO NOTHING` on `group_id`; the loser gets the 409, never a 500.
- A missing or inactive group is 404 `GROUP_NOT_FOUND` on every admin call.
- A deactivated admin is already refused by `JwtAuthenticationFilter`; a USER is 403.
- The raw key and the hash are never logged or returned by `GET`.
- Rotate keeps the row and the `group_id`; the old key stops working at once.

## Consumer census at pickup

New table and new contracts only. Grep `-api` for any existing `GroupApiKey` name, and check no other table or query uses `group_api_keys`. New coded errors go in `documentation/md/ERROR_CODES.md`.

## Out of scope

The external reads (A40, B34, SESSION-103), the admin page (CLIENT-ADMIN-GROUP-KEY-1), several keys per group, key expiry, `last_used`, rate limiting.

## Tests

Spock for the key generation and hashing and the service rules; `GroupApiKeyAdminIntegrationTest` through real MockMvc: USER 403, ADMIN works, duplicate 409, rotate kills the old key (`verify` of the old one is empty), revoke, inactive group 404, label edit, `GET` never shows the raw key; a two-thread create race (H2) and, if it fits, a real-PostgreSQL test of the `ON CONFLICT` SQL like `GroupFundTaskPostgresRaceTest`, otherwise named "not run"; mutation-check each rule. Add the SERVER release-note line under `## Unreleased` (V131 applies automatically, no manual action).
