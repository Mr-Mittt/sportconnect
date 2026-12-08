# INFRA-31 · Caddy: send chat-app crawlers to the server's share preview pages

**Status:** `DONE`
**Type:** Enhancement (box config)
**Depends on:** B12 and SESSION-98 (the pages it points to). **Release with:** the server and client of the chain, and a **box** release.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

## What it does

`infra/oracle/Caddyfile` serves the client as a static page, so a crawler fetching `/posts/123` gets an `index.html` with no item data. Add, **before** the static-client `handle`:

- A request matcher on the `User-Agent` of **social and messenger previewers only** (Facebook and Messenger `facebookexternalhit`, Zalo, WhatsApp, Telegram, Slack, Discord, Twitter, LinkedIn, Skype, Apple's link previewer) **and** a path of `^/(posts|sessions)/[0-9]+$` or `^/leaderboards/(regions|countries)/[0-9]+$`, which rewrites to `/api/share{uri}` and proxies to `sc-server:8080`.
- **Search-engine bots are not in the list**, so shared items do not become searchable (the pages also say `noindex`).
- `PUBLIC_BASE_URL` for the server on the box (`server.env` template, `infra/oracle/server.env.example`, `fetch-secrets` item unchanged) set to `https://yoursport.vn`.

**Production guide:** update `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` and its change-history table in the same change (every step nobody has run is marked "(not run yet)"), including the new variable and a test (`curl -A "facebookexternalhit/1.1" https://yoursport.vn/posts/<id>` shows the `og:` tags; the same without that agent shows the client page).

**Release notes:** `BOX.md` (the new Caddyfile and variable; **Manual actions on the box:** `sportconnect-setup`, then reload Caddy; rollback: the previous box image works, previews are then blank) and `SERVER.md` (`PUBLIC_BASE_URL` in `server.env`).

**Out of scope:** rate limiting at Caddy (A40); search-engine indexing.

**Tests:** `caddy validate` on the Caddyfile and, with Docker, a throwaway Caddy answering the two cases with `curl -A`. Not provable here: the real box, real crawlers, a platform's preview cache (a post made private later may keep its old preview there).

## Done (2026-12-08)

- `infra/oracle/Caddyfile`: a `@preview` matcher (GET/HEAD, `header_regexp` on the preview user agents case-insensitively, `path_regexp` of exactly the four shapes with numeric ids and no trailing slash) and `handle @preview { rewrite * /api/share{uri}; reverse_proxy sc-server:8080 }`, placed before the other handles, between `# BEGIN share-preview` and `# END share-preview` markers. The rewrite keeps the query (`?sportId=`). No search-engine bot, no bare `zalo` (Zalo's in-app browser would match and a person would get the card instead of the app); the Zalo crawler pattern (`zalobot`, `zalolinkpreview`) is a guess, Zalo documents none, to be confirmed by a real paste after the release.
- `PUBLIC_BASE_URL` in `infra/oracle/server.env.example` and the guide were done with B12.
- `infra/scripts/test-caddy-share-route.sh` (new): validates the production Caddyfile with `caddy:2-alpine` and runs 18 cases through a stand-in server and a front Caddy built from the marked lines (no host port). Mutation checks killed: the user-agent condition removed (5 fail), the path widened to `/(posts|sessions|groups)/.*` (6 fail), a bare `zalo` (1 fails). Not provable here: the real box, real crawlers, a platform's preview cache.
- Production guide: new section "Link-preview route for shared links (INFRA-31)" and a history row, every box step marked not run yet. `BOX.md` Unreleased (changes, applied automatically by `sportconnect-setup`, manual action and the check, rollback, depends on server >= 0.5.0). Search-engine indexing and rate limiting stay out of scope (A40).
