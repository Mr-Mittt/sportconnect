# SESSION-98 · Share preview pages for a session and for the region and country boards

**Status:** `TODO`
**Type:** New Feature
**Depends on:** SESSION-97 (the public rule), B12 (the shared renderer and `app.public-base-url`). **Needed by:** `INFRA-31`. **Release with:** the rest of the chain.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

## What it does

The same crawler page as B12, for the other two shareable items:

- `GET /api/share/sessions/{sessionId:\d+}`: title (the session's title), description (sport, date and time, location name, free slots), image (the sport's icon, absolute URL).
- `GET /api/share/leaderboards/{regions|countries}/{id:\d+}?sportId=`: title "{sport} · {place}", description with the **top 3 names**, image the sport's icon. The place name comes from `reference-api`; the names from the board read (deactivated players are not shown).
- The same rules as B12: only what the gate shows an anonymous caller (public standalone session; a board of a sport with statistics on); everything else, an unknown id included, returns the generic card with `200`; all text escaped; `noindex`; `Cache-Control: public, max-age=300`; `200` generic card on a render failure, logged.

**Account lifecycle:** these are public reads, so there is no caller to check. A signed-in caller whose token is deactivated or stale is left anonymous by `JwtAuthenticationFilter` and gets exactly the stranger view of public items; every write stays authenticated, so a deactivated user gains no interaction.

**Out of scope:** group and season boards; a session of a group; the Caddy route (INFRA-31).

**Tests:** as B12: escaping, the generic card for a private session, a group session, a deleted one and statistics off, the top-3 names, an absolute image URL, no token needed. Not provable here: real crawlers.

**Release notes:** `SERVER.md`.
