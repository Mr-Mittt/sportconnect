# A40 · The `/api/external/**` API-key filter chain

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B33 (`GroupApiKeyService.verify`)
**Filed:** 2026-12-13, from `/feature` (design: `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`).

## What it does

A second `SecurityFilterChain` in `SecurityConfig` for `/api/external/**`, the same pattern as the `/internal/**` chain.

- `securityMatcher("/api/external/**")`, stateless, CSRF off, `anyRequest().authenticated()`; the main chain moves one `@Order` up.
- `ApiKeyAuthFilter` reads `X-Group-Api-Key`, calls `GroupApiKeyService.verify`, and on success sets an `Authentication` with the group id as principal and authority `ROLE_GROUP_API`. It is created with `new` in the config and is never a `@Component` (see the Javadoc on `InternalServiceAuthFilter`: a bean would register as a global servlet filter). It writes its own 401 JSON body `GROUP_API_KEY_INVALID` (no `sendError`, which would re-enter the main chain's entry point). A missing, wrong and revoked key look the same.
- Add a small helper so controllers read the group id from the authentication.
- auth-impl depends on group-api (api only). If that makes a module cycle, put a small verifier interface in `common` instead and say so in this ticket.
- WARN log with the key prefix only, never the key. CORS: none for this chain (server to server); decide at pickup if a browser caller is expected.

## Edge cases

A Bearer JWT on `/api/external/**` is 401; the key header on any other path is ignored (so 401 there); a user token and a key together use the key chain only.

## Consumer census at pickup

The `@Order` change touches every request: re-run `PublicSurfaceAccessIntegrationTest` and the `/internal/**` integration tests; add the new path to the public-surface pin. List every other `SecurityFilterChain` bean and test that assumes `@Order(2)`.

## Out of scope

The endpoints themselves (B34, SESSION-103), rate limiting.

## Tests

`ApiKeyAuthFilter` unit test; an integration test through the real chain with a stub controller or B34: valid, missing, wrong, revoked, rotated-old key, Bearer-only, key on `/api/groups/**`; mutation-check. Update `modules/auth/auth-impl/CLAUDE.md` if it lists the chains. SERVER release-note line.
