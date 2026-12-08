# SESSION-97 · Public read of a standalone session and of the region and country leaderboards

**Status:** `DONE` (2026-12-08; the review gate with the owner is still open)
**Type:** New Feature (security-sensitive: opens a public read)
**Depends on:** none (server). **Client counterpart:** `CLIENT-SHARE-1`. **Release with:** B11, B12, SESSION-98, INFRA-31, CLIENT-SHARE-2.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

**Review gate:** with B11, stop and review the public surface with the owner before the client work builds on it.

## What it does

A signed-out visitor who opens `/sessions/:id` or a region or country board link reads it, read-only.

- **Session:** `GET /api/sessions/{sessionId:\d+}` and the reads the session detail window needs become public, one explicit `SecurityConfig` path each, numeric variable, `@PreAuthorize` removed. A **call census** of the client's session detail at pickup lists them; a read is made public only when its existing gate already lets a signed-in non-participant see the data (the player list follows `SessionDetailGate`; the discussion thread follows `SessionGate`, which needs a participant, so it stays hidden for a stranger). The rest stay `401` and the client says "sign in to see".
- **`SessionDetailGate.isVisibleTo(session, null)`** returns `isPublic && groupId == null` instead of `false`. A group session is always `isPublic = false`, so it needs a member; a standalone session is public by default and private only when its host made it so (SESSION-69). A deleted session or an inactive group's session is `404`.
- **Boards:** `GET /api/leaderboards/regions/{regionId:\d+}` and `/countries/{countryId:\d+}` (`sportId` required) become public. `me` (the caller's own row) is empty for an anonymous caller; a sport with statistics off is `404 SPORT_NOT_FOUND`, as today. Deactivated players and members who left are still not shown. **Group and season boards stay members-only.**
- Caller-specific response fields (`callerParticipation` and the like) come back empty.

**Account lifecycle:** these are public reads, so there is no caller to check. A signed-in caller whose token is deactivated or stale is left anonymous by `JwtAuthenticationFilter` and gets exactly the stranger view of public items; every write stays authenticated, so a deactivated user gains no interaction.

**Cross-domain precedent:** `sportId`, `regionId` and `countryId` already mean what the board service checks today (statistics on for the sport, ids from `reference-api`); no new rule.

**Consumer census (at pickup):** the client's session detail and `WiderBoardsModal` hooks, `PublicSurfaceAccessIntegrationTest`, Swagger text; all compatible. Session ids are sequential numbers, so public standalone sessions can be enumerated; accepted (any signed-in user can already discover them), rate limiting is A40.

**Out of scope:** previews (SESSION-98); group and season boards; any write; the session discussion thread for a stranger.

**Tests:** integration tests with the real `SecurityConfig`: anonymous `200` for a public standalone session and for a board; neutral `403` for a private session and a group session; `404` for a deleted one and for statistics off; `me` null; sibling paths (`/upcoming`, `/discover`, `/joined`, `/group/{id}`) still `401`; deactivated token = anonymous; no email or phone in the raw JSON. Unit tests for the gate's `null` branch. Mutation-check the gate and the numeric path variable.

**Release notes:** `SERVER.md` `## Unreleased` (same release as B11).

## Done (2026-12-08)

- **Built:** `SecurityConfig` permits four GET paths with numeric ids (`/api/sessions/{id}`, `.../participants`, `/api/leaderboards/regions/{id}`, `/countries/{id}`); `@PreAuthorize` removed on those four handlers; `SessionDetailGate.isVisibleTo(session, null)` is true for a public session (`isPublic`, any type); `LeaderboardServiceImpl.tokenOf` is null-safe (so `me` is empty). Swagger texts updated. Group and season boards, the discussion thread, `thread-people`, the records reads and every write stay authenticated. No migration, no new error code.
- **Call census (client):** the session detail window reads `/sessions/{id}`, `/sessions/{id}/participants` (public now), plus `/comments`, `/thread-people`, `/records/*` (still `401`: the client's public shell shows "sign in to see", CLIENT-SHARE-1), and the board modal reads the two board paths (public now). All compatible as-is for signed-in callers.
- **Tests (scoped runs):** Spock `SessionDetailGateSpec` (null viewer: public standalone true; private, group and public-group false; no lookups). ITs `SessionAccessGateIntegrationTest` (18), `LeaderboardRankingIntegrationTest` (55) and `PublicSurfaceAccessIntegrationTest` (11) passed with 5 + 1 new cases: anonymous public session and its players (no `callerParticipation`, not liked, no email or phone), private and group sessions `403`, unknown and inactive-group sessions `404`, a non-JOINED player list `403`, board paths reach the handler (unknown sport `404`) and the sibling paths (`/upcoming`, `/requested`, `/history`, `/discover`, `/joined`, `/group/1`, group leaderboard, `/comments`, `/thread-people`, `/records/ranked`) stay `401`, and a signed-out caller gets both boards with `me` null.
- **Mutation checks (all killed):** plain `{sessionId}` variable, the gate's null branch removed, the `tokenOf` null guard removed.
- **Decision (owner, 2026-12-08):** the gate's null branch is `isPublic` alone, so a group session that is flagged public is visible to a stranger like to any signed-in non-member; a group session is created with `isPublic = false`, so in practice only a standalone one is. (The ticket text said `isPublic && groupId == null`; changed at the owner's word.)
- **Not run:** the full `:server:test` suite. Not proven here: real Caddy and crawlers (SESSION-98, INFRA-31), two instances (reads only), rate limiting (A40). Session ids are sequential, so public standalone sessions can be enumerated (accepted in the ticket).
- **E2E / visual baselines:** not applicable (server only).
- **Review gate (owner):** an anonymous caller can now read any public standalone session by id: title, description, venue, time, fee, capacity, the creator's name, and the player list with names and avatars; and the region and country boards with player names.
