# INFRA-31 · Caddy: send chat-app crawlers to the server's share preview pages

**Status:** `TODO`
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
