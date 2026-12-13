# Group third-party API key: design

**Status:** Approved plan 2026-12-13 (owner), nothing built yet
**Tickets:** B33 (key table and admin CRUD, group), A40 (the `/api/external/**` filter chain, auth), B34 (external fund read, group), SESSION-103 (external statistics and leaderboard, session), CLIENT-ADMIN-GROUP-KEY-1 (admin page, client)

## Why

A third party needs to read one group's fund summary and statistics without a SportConnect login. Keycloak has no static, non-expiring key (even an offline token expires after its idle and max lifespans), so the backend checks a per-group secret itself. An ADMIN creates, rotates and revokes the key from the admin page. Keycloak and the realm do not change.

Owner decisions (2026-12-13): exactly one key per group; read-only; no rate limit; data is the fund summary, the group statistics and the leaderboard; admin CRUD; the admin page is hardcoded English like the other admin pages; a deactivated owner does not stop the key.

## Design

**Key.** `sck_` + 32 random bytes, base64url. Only its SHA-256 is stored (the key is high-entropy, so a plain hash is enough, and the lookup is by the unique hash, so there is no timing leak). The raw key is returned once, on create and rotate. The first 8 characters are stored as `key_prefix` so an admin can tell which key is live. Sent as `Authorization: Bearer sck_...` (the standard form, so ordinary HTTP clients and gateways work; owner, 2026-12-14, after comparing with GitHub's tokens); `X-Group-Api-Key: sck_...` is accepted too, for a client that cannot set `Authorization`. If both are sent, `Authorization` wins.

**Table `group_api_keys`** (V131, group-impl, no foreign keys): `id`, `group_id` UNIQUE, `key_hash` UNIQUE, `key_prefix`, `label` (nullable), `created_by` (admin uuid), `created_at`, `rotated_at`. It is a table, not a column on `groups`, so the key never rides on the wide `Group` entity that every group read loads. No status column: a row is a valid key, and revoking deletes it. No `last_used`: it would add a write to every external read, and nobody asked for it.

**External endpoints.** The key names the group, so there is no group id in the path and no "key for another group" case.
- `GET /api/external/group/fund`
- `GET /api/external/group/stats` (pageable)
- `GET /api/external/group/leaderboard?kind&cursor&size`

**Admin endpoints** (`@PreAuthorize("hasRole('ADMIN')")`), `/api/admin/groups/{groupId}/api-key`: `GET` (metadata only, 404 if none), `POST` (create, 409 `GROUP_API_KEY_EXISTS`, raw key once), `POST /rotate` (raw key once), `PATCH` (label), `DELETE` (revoke). A missing or inactive group is 404 `GROUP_NOT_FOUND`.

**Filter chain.** A second `SecurityFilterChain` for `/api/external/**` in auth-impl `SecurityConfig`, the same pattern as the `/internal/**` chain: stateless, CSRF off, `ApiKeyAuthFilter` created with `new` (never a `@Component`, see the Javadoc on `InternalServiceAuthFilter`), its own 401 JSON body (no `sendError`). The main chain moves one order up. A Bearer value on `/api/external/**` that does not start with `sck_` (a user JWT, say) is 401 without any database lookup; a Bearer `sck_...` is ignored on every other path (that chain only sees a token it cannot verify, so 401). The filter calls `GroupApiKeyService.verify(rawKey)` on a group-api interface (auth-impl then depends on group-api, api only; if that makes a module cycle, a small verifier interface in `common` instead). Principal is the group id, authority `ROLE_GROUP_API`.

**Caller-free reads.** The member-facing services need a member caller, so each gets a separate external method with the shared mapping extracted, not copied: `GroupFundServiceImpl.getExternalState(groupId)` (a new `GroupFundExternalResponse` without the caller flags or the Treasurer id); `SessionStatisticsServiceImpl` and `LeaderboardServiceImpl` external variants that skip the member check, pass no caller (no "my place"), and check the group is active and the sport has statistics themselves. Members are named by the group member numbers (SESSION-81), so no personal data leaves.

**Account lifecycle.** The external caller is not a user, so there is nothing to deactivate; the owner's deactivation is ignored (owner's decision). An inactive or deleted group is 404 on every external read; its key row stays. Admin endpoints are ADMIN-gated and `JwtAuthenticationFilter` already refuses a deactivated admin.

## Design review

- **Table or column:** a table (above). **Status:** none. **Async work:** none, so `BACKGROUND_JOBS.md`, `REDIS_KEYS.md` and `PORTS.md` do not change.
- **Two at once:** two creates for one group race; the guard is the unique `group_id`, create is `INSERT ... ON CONFLICT DO NOTHING`, so the loser gets a clean 409, not a 500. Rotate and delete are single-row updates (last write wins, fine for an admin action).
- **Failure and visibility:** a missing, wrong or revoked key is one 401 `GROUP_API_KEY_INVALID` (so a key cannot be probed); a WARN log with the key prefix only, never the key.
- **What the tests prove:** H2 and one thread prove every status code, the hash lookup, rotate and revoke killing the old key, and the chain separation. The `ON CONFLICT` race needs real PostgreSQL: a Testcontainers test like `GroupFundTaskPostgresRaceTest` if it fits, otherwise named "not run".
- **Against our own plan:** a table plus two unique keys is the smallest shape for "one, rotate, revoke". No cache (one indexed lookup per call; add one only if measured), no queue, no job.

## Consumer census (do it again at each pickup)

New contracts only; no existing endpoint or DTO changes. New methods on `GroupFundService`, `StatisticsService` and `LeaderboardService`; their existing signatures stay. If the mapping is extracted, re-grep their callers. The `SecurityConfig` order change needs `PublicSurfaceAccessIntegrationTest` and the `/internal/**` tests re-run.

## Not changing

Keycloak and the realm, the user JWT flow, the member-facing group, fund and statistics endpoints, rate limiting, key expiry, several keys per group, write endpoints, posts, sessions and member lists, keys managed by the group owner, notifications (none of these events notifies anyone, so nothing to add to `NOTIFICATION_USE_CASES.md`).

## Release order

The group fund (B29 to B32, CLIENT-GROUP-FUND-1 to 5) is released first (owner, 2026-12-14); this key chain follows in a later release, so its release notes go under `## Unreleased` when its tickets land and wait for that release.

## Chain and review gate

B33 -> A40 -> B34 + SESSION-103 -> CLIENT-ADMIN-GROUP-KEY-1. Review with the owner after B33 (the data model is fixed there). The server tickets can land as one PR; the client is its own PR.
