# A40 · The `/api/external/**` API-key filter chain

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B33 (`GroupApiKeyService.verify`)
**Filed:** 2026-12-13, from `/feature` (design: `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`).

## What it does

A second `SecurityFilterChain` in `SecurityConfig` for `/api/external/**`, the same pattern as the `/internal/**` chain.

- `securityMatcher("/api/external/**")`, stateless, CSRF off, `anyRequest().authenticated()`; the main chain moves one `@Order` up.
- `ApiKeyAuthFilter` reads `Authorization: Bearer sck_...` (the documented form; owner, 2026-12-14) or, if that header is absent, `X-Group-Api-Key: sck_...`, calls `GroupApiKeyService.verify`, and on success sets an `Authentication` with the group id as principal and authority `ROLE_GROUP_API`. It is created with `new` in the config and is never a `@Component` (see the Javadoc on `InternalServiceAuthFilter`: a bean would register as a global servlet filter). It writes its own 401 JSON body `GROUP_API_KEY_INVALID` (no `sendError`, which would re-enter the main chain's entry point). A missing, wrong and revoked key look the same.
- Add a small helper so controllers read the group id from the authentication.
- auth-impl depends on group-api (api only). If that makes a module cycle, put a small verifier interface in `common` instead and say so in this ticket.
- WARN log with the key prefix only, never the key. CORS: none for this chain (server to server); decide at pickup if a browser caller is expected.

## Edge cases

A Bearer value that does not start with `sck_` (a user JWT) is 401 without a database lookup (the cheap prefix check also keeps junk off the hash lookup); `Authorization` wins when both headers are sent; the key on any other path is ignored (so 401 there); a user token and a key together use the key chain only. A malformed header (`Bearer` with no value, a different scheme) is the same 401 `GROUP_API_KEY_INVALID`.

## Consumer census at pickup

The `@Order` change touches every request: re-run `PublicSurfaceAccessIntegrationTest` and the `/internal/**` integration tests; add the new path to the public-surface pin. List every other `SecurityFilterChain` bean and test that assumes `@Order(2)`.

## Out of scope

The endpoints themselves (B34, SESSION-103), rate limiting.

## Tests

`ApiKeyAuthFilter` unit test; an integration test through the real chain with a stub controller or B34: valid via `Authorization: Bearer`, valid via `X-Group-Api-Key`, both headers (Authorization wins), missing, wrong, revoked, rotated-old key, a user JWT as Bearer (401, no lookup), a malformed header, key on `/api/groups/**`; mutation-check. Update `modules/auth/auth-impl/CLAUDE.md` if it lists the chains. SERVER release-note line.
