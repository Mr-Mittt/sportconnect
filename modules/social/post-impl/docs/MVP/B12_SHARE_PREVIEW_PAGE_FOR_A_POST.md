# B12 · Share preview page for a post (Open Graph)

**Status:** `DONE`
**Type:** New Feature
**Depends on:** B11 (the public rule). **Needed by:** `INFRA-31` (Caddy sends crawlers here). **Release with:** B11, SESSION-97, SESSION-98, INFRA-31, CLIENT-SHARE-1, CLIENT-SHARE-2.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

## What it does

Crawlers of chat apps (Zalo, Messenger, WhatsApp, Telegram, Slack, Discord, iMessage's previewer) do not run JavaScript, and the client is a static page, so a pasted link would show nothing. A new public read returns a small HTML page for them:

- `GET /api/share/posts/{postId:\d+}` (one explicit public path): `200 text/html` with `og:title` (the author's name), `og:description` (the start of the text, 200 characters), `og:image` (an **absolute** URL of the app image, `/earth.png`; **owner, 2026-12-08: no media is persisted yet, so a post's own photo never shows**), `og:url` and `og:type`, `twitter:card`, `<meta name="robots" content="noindex">`, and a link to `/posts/{id}` for a human who lands there. `Cache-Control: public, max-age=300`.
- Only for an item `PostGate` shows to an anonymous caller (public `USER_FEED`). **Any other case** (private, friends-only, group, deleted, unknown id) returns the same **generic YourSport card with `200`**, so the page never reveals that an item exists.
- **All user text is HTML-escaped**; text is cut to a fixed length. A render failure is logged and answers the generic card.
- New setting `app.public-base-url` (env `PUBLIC_BASE_URL`; **required in production, no default** (owner, 2026-12-08); dev `http://localhost:5173`), read through a small `common` helper together with a shared HTML renderer (`SharePreviewHtml`, a shape and the escaping in `common`; each domain supplies its own title, text and image, no shared logic). Document it in `infra/oracle/server.env.example` and the production guide (INFRA-31 does the box side).

**Account lifecycle:** these are public reads, so there is no caller to check. A signed-in caller whose token is deactivated or stale is left anonymous by `JwtAuthenticationFilter` and gets exactly the stranger view of public items; every write stays authenticated, so a deactivated user gains no interaction.

**Out of scope:** the Caddy route (INFRA-31); previews of group posts; a rendered image; search-engine indexing (`noindex`).

**Tests:** unit tests for the renderer (escaping of `<`, `"`, `&`, a very long text, a missing image, the generic card); integration tests: public post gives its title and an absolute image URL, a friends-only post and an unknown id give the identical generic card, the `/api/share/...` path needs no token; mutation-check the escaping. Not provable here: real crawlers.

**Release notes:** `SERVER.md` (new setting, the new path).

## Done (2026-12-08)

- `GET /api/share/posts/{postId:[0-9]+}` (one explicit public path in `SecurityConfig`): `PostSharePreviewController` and `PostSharePreviewService` in post-impl. A real card only when `PostGate.isAvailable` and `isVisibleTo(post, null)` hold (in practice a public `USER_FEED` post, including one aimed at a country or region); title "<author> on YourSport" (the author's real name, a deactivated author included, the SESSION-66 display rule), description the first 200 characters, `og:url` the `/posts/<id>` link, image `<base>/earth.png`. **Every other case, a non-numeric or too-big id, a failure included, is the identical generic card** (title YourSport, a one-line pitch, the site root, the same image), `200`; a non-numeric id never reaches the path (401, like any authenticated path). Headers: `text/html;charset=UTF-8`, `Cache-Control: public, max-age=300`, `X-Robots-Tag: noindex, nofollow`.
- `common/share`: `SharePreviewHtml` (the page shape, `escape`, `excerpt` by code point) and `PublicBaseUrl` (`app.public-base-url`, trailing slashes dropped, an empty value stops the start). `application.yml` default `http://localhost:5173`, `application-prod.yml` `${PUBLIC_BASE_URL}` with no default, `infra/oracle/server.env.example`, production guide (row, not run on the box).
- **Decisions (owner, 2026-12-08):** `PUBLIC_BASE_URL` required in production; no photo in the card (nothing persists media); the generic card says no detail, only the app; `earth.png` is the card image for now. The English text is fixed (a crawler sends no language). A proper 1200x630 card image and a Vietnamese variant are filed as **CLIENT-SHARE-3**.
- **Tests:** `SharePreviewHtmlSpec` (9: escaping in every tag, the card tags, excerpt table, emoji cut, base-url rules); `PostSharePreviewIntegrationTest` (5, real filter chain and DB, no token: a public post gives its card and headers, text escaped and shortened, friends-only / private / deleted / group / inactive group / session post / unknown id are byte-identical to the generic card and leak nothing, a number too big for an id is generic, a non-numeric id is not on the public path); `PublicSurfaceAccessIntegrationTest` (11) re-run green. Mutation checks killed: escaping of `<` removed (spec and IT fail); visibility check removed (IT fails). The `USER_FEED` type check was dropped as redundant: `isVisibleTo(post, null)` already refuses every other type. Real crawlers not tested. Full suite not run.

## Delta (A21, 2026-12-25)

A `USER_FEED` post with no sport now gets the generic YourSport card, like any post a stranger may not see (the service asks `PostGate.isVisibleTo(post, null)`, which A21 made false for it). Only a public post that has a sport gets a real card.
