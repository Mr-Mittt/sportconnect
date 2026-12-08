# B11 · Public read of a post and its comments

**Status:** `TODO`
**Type:** New Feature (security-sensitive: opens a public read)
**Depends on:** none (server). **Client counterpart:** `CLIENT-SHARE-1`. **Release with:** SESSION-97, B12, SESSION-98, INFRA-31, CLIENT-SHARE-2.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

**Review gate:** this is the first ticket of the chain; stop and review the public surface with the owner after it (and SESSION-97) before the client work builds on it.

## What it does

A signed-out visitor who opens `/posts/:id` can read a **public** post and its comments, read-only. Today `GET /api/posts/{postId}` and `GET /api/posts/{postId}/comments` need a Bearer token.

- `SecurityConfig` (auth-impl): one explicit `GET` permit-all path each for `/api/posts/{postId:\d+}` and `/api/posts/{postId:\d+}/comments`, with a **numeric** path variable so the sibling paths (`/feed`, `/mine`, `/broadcast`, `/group/{id}`, `/hashtag/{tag}`) stay authenticated. Any other read the post window makes (replies, likes count) is added the same way after a **call census** of the client's post window at pickup; whatever is not listed stays `401`.
- The two handlers lose `@PreAuthorize("hasRole('USER')")`; the existing service calls already take a nullable caller id (`SecurityUtils.extractUserId` returns `null` for an anonymous caller).
- **No gate change.** `PostGate.isVisibleTo(post, null)` already answers: a public `USER_FEED` post is visible to everyone; `friends`, `private` and every group-scoped type need a viewer, so an anonymous caller gets the same `403` (`ForbiddenException`) a signed-in stranger gets; a deleted post, an inactive group's post and `SESSION_POST` / `SEASON_POST` are `404`. Viewer-specific response fields (liked by me, own post) come back false or empty.
- **Public** means: an available, public `USER_FEED` post. A group post is never public, whatever the group's own flag.

**Account lifecycle:** these are public reads, so there is no caller to check. A signed-in caller whose token is deactivated or stale is left anonymous by `JwtAuthenticationFilter` and gets exactly the stranger view of public items; every write stays authenticated, so a deactivated user gains no interaction.

**Consumer census (at pickup):** the client's `usePost`, comments hooks and Swagger docs (the `401` response text) read these endpoints; all stay compatible (a token is still honoured). Update `modules/auth/auth-impl/CLAUDE.md` (public paths) and the Swagger annotations.

**Out of scope:** the preview HTML (B12); the feed, group and profile lists (stay authenticated); writes (like, comment); rate limiting (A40).

**Tests:** `server` integration tests with the real `SecurityConfig` and `MockMvc`: anonymous `200` for a public post and its comments; the neutral `403` for a friends-only, private and group post; `404` for a deleted post and for a `SESSION_POST`; `/api/posts/feed` and `/mine` still `401` without a token; a deactivated user's token behaves as anonymous; the raw JSON has no email or phone. `PublicSurfaceAccessIntegrationTest` gets the two new paths. Mutation-check that dropping the numeric variable makes the sibling-path test fail.

**Release notes:** `documentation/release-notes/SERVER.md` under `## Unreleased` (public read; rollback: the previous server works, the client then redirects strangers to login; `Depends on` the client release).
