# A40 · Rate limit the public reads

**Status:** `TODO`
**Type:** Enhancement (Security)
**Depends on:** B11, SESSION-97, B12, SESSION-98 (the public reads exist). **Related:** A5 (login and registration rate limiting; a repo-wide search found no rate limiting at all).
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

The shared-link chain adds anonymous reads of public posts, comments, standalone sessions, the region and country boards and the share preview pages. Nothing on the server or at Caddy limits how fast one address can call them, and session ids are sequential, so a script can walk every public standalone session. The data is what any signed-in user can already see, so this is not a launch blocker; it is the cost and scraping control.

Decide and build: where the limit lives (Caddy, Spring, or both), the key (client address behind Caddy's `X-Forwarded-For`), the numbers, the answer (`429` with `Retry-After`; the client shows a retry line), and whether it shares a mechanism with A5. Redis is a cache here, not a dependency (A11): a Redis outage must not take the public reads down, so use `CacheGuard`.

**Out of scope:** authenticated endpoints; bot detection or CAPTCHA.

**Tests:** to be set at pickup; a real-concurrency or load check is needed (the H2 tests cannot prove a limiter).
