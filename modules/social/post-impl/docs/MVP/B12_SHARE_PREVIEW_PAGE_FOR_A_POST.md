# B12 · Share preview page for a post (Open Graph)

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B11 (the public rule). **Needed by:** `INFRA-31` (Caddy sends crawlers here). **Release with:** B11, SESSION-97, SESSION-98, INFRA-31, CLIENT-SHARE-1, CLIENT-SHARE-2.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

## What it does

Crawlers of chat apps (Zalo, Messenger, WhatsApp, Telegram, Slack, Discord, iMessage's previewer) do not run JavaScript, and the client is a static page, so a pasted link would show nothing. A new public read returns a small HTML page for them:

- `GET /api/share/posts/{postId:\d+}` (one explicit public path): `200 text/html` with `og:title` (the author's name and the first line of the text), `og:description`, `og:image` (the first image of the post, an **absolute** URL), `og:url` and `og:type`, `twitter:card`, `<meta name="robots" content="noindex">`, and a link to `/posts/{id}` for a human who lands there. `Cache-Control: public, max-age=300`.
- Only for an item `PostGate` shows to an anonymous caller (public `USER_FEED`). **Any other case** (private, friends-only, group, deleted, unknown id) returns the same **generic YourSport card with `200`**, so the page never reveals that an item exists.
- **All user text is HTML-escaped**; text is cut to a fixed length. A render failure is logged and answers the generic card.
- New setting `app.public-base-url` (production `https://yoursport.vn`, dev `http://localhost:5173`), read through a small `common` helper together with a shared HTML renderer (`SharePreviewHtml`, a shape and the escaping in `common`; each domain supplies its own title, text and image, no shared logic). Document it in `infra/oracle/server.env.example` and the production guide (INFRA-31 does the box side).

**Account lifecycle:** these are public reads, so there is no caller to check. A signed-in caller whose token is deactivated or stale is left anonymous by `JwtAuthenticationFilter` and gets exactly the stranger view of public items; every write stays authenticated, so a deactivated user gains no interaction.

**Out of scope:** the Caddy route (INFRA-31); previews of group posts; a rendered image; search-engine indexing (`noindex`).

**Tests:** unit tests for the renderer (escaping of `<`, `"`, `&`, a very long text, a missing image, the generic card); integration tests: public post gives its title and an absolute image URL, a friends-only post and an unknown id give the identical generic card, the `/api/share/...` path needs no token; mutation-check the escaping. Not provable here: real crawlers.

**Release notes:** `SERVER.md` (new setting, the new path).
