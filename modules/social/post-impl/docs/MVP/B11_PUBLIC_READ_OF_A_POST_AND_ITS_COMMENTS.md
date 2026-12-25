# B11 · Public read of a post and its comments

**Status:** `DONE` (2026-12-08; the review gate with the owner is still open, see below)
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

## Scope changes at pickup (2026-12-08, owner)

- **Comments (owner, 2026-12-08, revised the same day from "cap at 50"):** on `GET /api/posts/{postId}/comments` a signed-out caller gets only the newest 10 root comments (size clamped to 10) and an empty page for page 1 or later, with the real total; a signed-in caller's `size` is clamped to 50 (it had no maximum) and paging is unchanged. The client sends 20, so it is compatible.
- **Exact `latitude` and `longitude` are `null` for an anonymous caller**; `locationName` stays. A signed-in caller sees what they see today (the client's `Post` type carries the two fields, no screen reads them).

**Consumer census (at pickup):** the client's `usePost`, comments hooks and Swagger docs (the `401` response text) read these endpoints; all stay compatible (a token is still honoured). Update `modules/auth/auth-impl/CLAUDE.md` (public paths) and the Swagger annotations.

**Out of scope:** the preview HTML (B12); the feed, group and profile lists (stay authenticated); writes (like, comment); rate limiting (A40).

**Tests:** `server` integration tests with the real `SecurityConfig` and `MockMvc`: anonymous `200` for a public post and its comments; the neutral `403` for a friends-only, private and group post; `404` for a deleted post and for a `SESSION_POST`; `/api/posts/feed` and `/mine` still `401` without a token; a deactivated user's token behaves as anonymous; the raw JSON has no email or phone. `PublicSurfaceAccessIntegrationTest` gets the two new paths. Mutation-check that dropping the numeric variable makes the sibling-path test fail.

**Release notes:** `documentation/release-notes/SERVER.md` under `## Unreleased` (public read; rollback: the previous server works, the client then redirects strangers to login; `Depends on` the client release).

## Done (2026-12-08)

- **Built:** `SecurityConfig` permits exactly `GET /api/posts/{postId:[0-9]+}` and `.../comments`; `PostController` handlers had no `@PreAuthorize`, so nothing was removed there; `PostGate`, `getPostById` and `getPostComments` already took a null viewer, no change. **Scope changes:** a signed-out caller gets the newest 10 root comments and an empty page after the first, a signed-in caller's page size is clamped to 50 (`CommentServiceImpl`; owner, 2026-12-08), and `latitude` / `longitude` are `null` for an anonymous caller (`PostServiceImpl.mapToResponse`). Swagger texts and `modules/auth/auth-impl/CLAUDE.md` updated. No migration, no new error code, no client change (the client's post window calls only these two endpoints).
- **Call census:** the client's post window reads `GET /posts/{id}` and `GET /posts/{id}/comments` only (replies come nested in the comments page, images from the public `/images`). No other path needed to be opened.
- **Tests (scoped runs):** Spock `CommentServiceImplSpec` (59) and `PostServiceImplSpec` (129) passed, with the clamp cases for both callers and the empty later page and the coordinates case. `PostAccessGateIntegrationTest` (27) and `PublicSurfaceAccessIntegrationTest` (11) passed with 9 new cases: a public post (no coordinates, not liked), a signed-in reader still gets the coordinates, no email or phone in the raw JSON, the anonymous comments page is the newest 10 with an empty page 1, a signed-in page capped at 50 and still paging, friends-only / private / group posts `403`, deleted / inactive-group / session / unknown `404`, a deactivated friend's token counts as anonymous, the sibling paths and every write stay `401`.
- **Mutation checks (all killed):** the numeric path variable made plain `{postId}` fails `thePublicPostRead_isOnTheList_andOnlyTheTwoNumericPaths`; the coordinates rule removed fails the Spock case; the anonymous branch removed fails the clamp rows.
- **E2E:** not applicable (no client change); the full `:server:test` suite was not run (scoped runs only).
- **Visual-regression expectation:** none (server only).
- **Not proven here:** the real Caddy and real crawlers (B12, INFRA-31), a second instance (reads only), and rate limiting (A40).
- **Review gate (owner):** the public surface is open to review before the client work builds on it: an anonymous caller can read any public `USER_FEED` post and its comments by id, with the author's name and avatar, the place name, the comments and their authors' names.


## Delta (A21, 2026-12-25)

The public read no longer covers a `USER_FEED` post with no sport: for it `PostGate` allows only the author and an accepted friend, whatever `visibility` says, so a stranger and an anonymous reader get `403 POST_FORBIDDEN` on the post and its comments. A public post with a sport is unchanged.
