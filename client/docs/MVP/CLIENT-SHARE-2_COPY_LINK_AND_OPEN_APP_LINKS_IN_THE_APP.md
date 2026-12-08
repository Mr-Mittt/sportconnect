# CLIENT-SHARE-2 · Copy link actions and opening our own links inside the app

**Status:** `TODO`
**Type:** New Feature
**Depends on:** CLIENT-SHARE-1 (the routes). **Release with:** the rest of the chain.
**Filed:** 2026-12-08, from the `/feature` plan "shared link for post, session and region/country leaderboard" (owner-approved the same day). The chain: B11, SESSION-97 (public reads) → B12, SESSION-98, INFRA-31 (preview pages and the Caddy route) → CLIENT-SHARE-1, CLIENT-SHARE-2 (client); released together (server, client and box). Plan record: memory `project-shared-links-chain`.

## What it does

- **Copy link:** a Copy link action on the post card, the post window, the session detail and the board modal, building `<origin>/posts/<id>`, `/sessions/<id>` or `/leaderboards/<regions|countries>/<id>?sportId=<id>`. On a phone with `navigator.share` it opens the system share sheet; elsewhere it copies to the clipboard and shows a short confirmation. A private or non-shareable item still gets the link (it opens the neutral not-available page for others); the action is not shown on items the user cannot open.
- **In-app links:** a same-origin URL of those four shapes typed in a post, a comment or a chat message is rendered as a link that goes through the router (no full page load, no card). Other URLs behave as today. The chat service stores plain text and does not change.
- **i18n:** en and vi labels and confirmation.

**Visual baselines:** the Copy link action changes the post card and detail baselines at every width (`home-feed-*`, `post-modal-*`, `session-detail-*`, the board modal); add the rows to `BASELINE-UPDATE-3`.

**Out of scope:** link cards inside messages; a share count; short links.

**Tests:** Vitest for the link builder and the link parser (a foreign origin, a malformed id, a trailing punctuation mark); Playwright: Copy link puts the right URL on the clipboard, a pasted own link in a comment opens the item in place. Mutation-check the parser's origin check.

**Release notes:** `CLIENT.md`.
