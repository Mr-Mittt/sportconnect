# CLIENT-SHARE-2 · Copy link actions and opening our own links inside the app

**Status:** `DONE` (2026-12-08)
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

## Scope decisions at pickup (owner, 2026-12-08)

- **Session:** the existing icon-only Share button in the session detail (CLIENT-SESSION-49) becomes a **dropdown menu** with two items: **Share with friends or crew** (opens the existing in-app share dialog, unchanged) and **Copy link**. It stays shown only where it is shown today (a group session or a public standalone session), so a private standalone session still has no share action.
- **Post:** Copy link is shown on **every post the user can open** (post card and post window), including friends-only, private and group posts; for people who may not see such a post the link opens the neutral not-available page (the server's generic card on a chat app).
- **Board modal:** a Copy link action in the wider boards window (a direct button; there is nothing else to share there).

## Done (2026-12-08)

**Built**
- `shared/lib/shareLinks.ts`: builders (`postLink`, `sessionLink`, `boardLink`) and the own-link parser (`ownLinkPath`, `splitOwnLinks`: same origin only, the four shapes with numeric ids, a board needs `sportId`, trailing punctuation stays outside the link). `shared/lib/shareOrCopy.ts`: the system share sheet when `navigator.share` exists **and** the pointer is coarse (a phone or tablet; desktop Safari and Edge copy instead); closing the sheet is silent, any other failure or a desktop copies to the clipboard with a "Link copied" toast, a refused clipboard gives an error toast.
- `CopyLinkButton` (icon, never login-gated) on the post card action row, the post window (next to the like heart, also for a stranger) and the board window (next to the place name; a region link carries its country).
- Session detail: `ShareSessionButton` is now a dropdown, **Share with friends** (a standalone session) or **Share with crew** (a group session) (the existing dialog, unchanged) and **Copy link**; the trigger keeps the label "Share this session" and the same visibility rule (a group session or a public standalone one).
- `LinkifiedText` renders our own links as router links (no page load) in post text (`HashtagText`), comments (`MentionText`) and the friend and group chat messages; plain text outside a Router, other URLs untouched.
- en/vi: `share:copyLink.*`, `session:detail.share.withFriends`.

**Tests:** Vitest +14 (builders, parser, `shareOrCopy` incl. share sheet / cancel / fallback / refused clipboard, `LinkifiedText`) and +1 (session menu Copy link) with the two session share tests adapted to the menu; chat views, post card, comment, hashtag, leaderboard suites: 30 files, 299 passed. Playwright: new `copy-link.spec.ts` (post card + window, session menu, board, own link in a comment opens in place with no page load), `session-share.spec.ts` adapted (10 passed). Mutation killed: the parser's origin check (3 tests fail). The share-sheet branch is covered by unit tests only (desktop Chromium has no touch pointer); not tried on a real phone. Not run: the full e2e project (CI), Storybook.

**Visual baselines:** listed in `BASELINE-UPDATE-3`.

**Not done / limits:** no link cards inside messages; a typed link is shown as typed (the full URL).

**Follow-up changes (owner, 2026-12-08):** the menu item is **Share with friends** for a standalone session and **Share with crew** for a group session (it follows the share dialog's kind); the signed-out public shell keeps the signed-in content width (`max-w-frame`, header content too) instead of the full viewport. Vitest +1 (label per kind); the group opener in `session-share.spec.ts` now clicks "Share with crew".
