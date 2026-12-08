# A40 · Rate limit the public reads

**Status:** `TODO`
**Type:** Enhancement (Security)
**Depends on:** B11, SESSION-97, B12, SESSION-98 (the public reads exist). **Related:** A5 (login and registration rate limiting; a repo-wide search found no rate limiting at all).
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

The shared-link chain adds anonymous reads of public posts, comments, standalone sessions, the region and country boards and the share preview pages. Nothing on the server or at Caddy limits how fast one address can call them, and session ids are sequential, so a script can walk every public standalone session. The data is what any signed-in user can already see, so this is not a launch blocker; it is the cost and scraping control.

Decide and build: where the limit lives (Caddy, Spring, or both), the key (client address behind Caddy's `X-Forwarded-For`), the numbers, the answer (`429` with `Retry-After`; the client shows a retry line), and whether it shares a mechanism with A5. Redis is a cache here, not a dependency (A11): a Redis outage must not take the public reads down, so use `CacheGuard`.

**Out of scope:** authenticated endpoints; bot detection or CAPTCHA.

**Tests:** to be set at pickup; a real-concurrency or load check is needed (the H2 tests cannot prove a limiter).

## Held (owner, 2026-12-08)

Picked up and put back to `TODO` the same day: there are not many users yet, so the owner will consider it later. Nothing was built. Pickup notes from the scoping talk, so it does not start cold:
- **Scope question still open:** only the anonymous public reads and previews (the original ticket), or an app-wide mechanism with tiers (anonymous per address, signed-in per user id, `/api/auth/*` per address). The app-wide mechanism could also close A5 (login and registration are Keycloak's now, so only our callback and refresh remain).
- **Where:** stock `caddy:2` has no rate-limit module, so a Caddy limiter means a custom `xcaddy` image on the box. A Spring filter with Redis through `CacheGuard` (fail open) needs no new image, knows the user and the endpoint, and is testable in CI; it does not cover the chat service or Keycloak. Candidate: Spring first, a Caddy flood limit only if traffic shows the server needs shielding.
- **Candidate numbers (not agreed):** anonymous reads 60 per minute per address, previews 120 per minute (crawlers share addresses), `429` with `Retry-After`; signed-in users not limited by this ticket. The client's retry line would be a client ticket to file at pickup.
- **Test note:** the H2 tests cannot prove a limiter; plan a real two-thread test against one key.
