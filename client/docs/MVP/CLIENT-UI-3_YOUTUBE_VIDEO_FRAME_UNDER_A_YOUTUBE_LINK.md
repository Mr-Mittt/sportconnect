# CLIENT-UI-3 · YouTube video frame under a YouTube link (posts, comments, session threads and chat)

**Status:** `DONE` (2026-12-30)
**Type:** Enhancement
**Depends on:** CLIENT-UI-2 (done; the address is already an external link with a 50-character display). No server change.
**Filed:** 2026-12-30, owner request ("support youtube video frame on post, session thread, and comment"); chat added by the owner at filing.

## What it does

A YouTube address in user text (`youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`, `m.youtube.com`)
keeps its CLIENT-UI-2 link (cut at 50 characters with `…`, full address as href and tooltip) and gains a
**Hide / Show** button right after the link (after the `…` when the address is cut). Where: post body (card and window),
comments and replies, the session discussion thread, and both chats.

- **Default on view:** the frame is shown, in the feed too. The reader can hide it with the button; Show brings it back.
  The state is per link, kept only while the text is on screen (not stored).
- **Layout:** the frame is centered and sits directly under the line that holds the link; the rest of the text continues
  under the frame. 16:9, never wider than its container (a card, a comment, a chat bubble, a phone screen). A Shorts
  address uses a tall frame.
- **Player:** an iframe on `youtube-nocookie.com` (YouTube's own thumbnail and play button; the reader clicks to play).
  **Only one video plays at a time on the page:** starting a second one pauses the first (needs the player's
  `enablejsapi` message channel, or an equivalent).
- **Edit:** the edit field holds the raw stored text (the full address) and never shows a frame. When the edit is saved and
  the text is shown again, the default (shown) applies.
- **Address forms:** the video id is read from the address; a start time (`t=` / `start=`) is kept; a playlist or channel
  address stays a plain link with no frame. An address that is not a valid video id stays a plain link.
- **Errors:** a removed, private or embedding-disabled video shows YouTube's own message inside the frame (the link above
  it still opens the video). A reader whose network blocks YouTube sees an empty frame; Hide is still there.
- **i18n:** Hide / Show button labels, and the frame's accessible title, ship in en and vi in this ticket. The button is
  keyboard reachable with a visible focus state and an `aria-expanded` state.
- **Security:** only the allow-listed YouTube hosts become a frame; iframe `sandbox` and `referrerpolicy` are set; no
  other provider. The Caddy / response headers of the client image are checked at pickup for a Content-Security-Policy or
  `frame-src` that would block `youtube-nocookie.com`, and the production guide is updated if one is added.
- **Privacy:** the reader's browser contacts YouTube (nocookie domain) as soon as a frame is on screen, even before play.
  This is accepted by the owner for the feed default; stated here so it is a known decision.

**Out of scope:** other providers (Vimeo, TikTok, Facebook, direct video files); the composer (no preview while typing);
a server-side link preview; storing the Hide choice; autoplay; chat-service changes (chat stays display-only); any server change.

**Tests:** Vitest for the YouTube address parser (each form, id extraction, start time, refused hosts and malformed ids,
playlist left as a link), the Show/Hide button and its placement after the link or the `…`, the one-playing-at-a-time rule
per surface (`PostText`, comment, session thread, both chat bubbles), and no frame in the edit field. Mutation check of the
key rules (host allow-list, id validation, one-at-a-time, edit shows no frame). One e2e step on a post with a YouTube
address (the player request is stubbed by the mock server). Visual regression is not run: derive at pickup which baselines
draw seeded text with a YouTube address and record them in the open `BASELINE-UPDATE-<n>`.

## Scope notes (owner answers at filing, 2026-12-30)

- The frame is **shown by default on view, in the feed too**; "click to load" meant click to play inside YouTube's own player,
  not a click-to-show gate. Hide / Show is per link, not stored.
- "One at a time" means **one video plays at a time**, not one frame open: a frame that starts pauses the one that was playing.
- Chat (both) is in scope (the owner added it at filing).

## Implementation summary (2026-12-30)

**Design (as approved).** One seam: `LinkifiedText` already renders every surface, so a YouTube address is an `external` link
segment that carries a `video` (`{ id, start, short }`). `LinkifiedText` draws the link as before, then a Hide / Show button
and, when shown (the default), the frame. The playing rule is a small module-level store. No server change, no new
dependency.

**Built.**
- `shareLinks.ts`: `youtubeVideo(href)` (hosts `youtube.com`, `www.`, `m.`, `youtu.be`; `/watch?v=`, `/shorts/`, `/embed/`,
  `/live/`, `youtu.be/<id>`; the id must be 11 characters of `A-Za-z0-9_-`; a start time from `t=` or `start=` as `90`,
  `90s` or `1m30s`; a playlist or channel address stays a plain link), `youtubeEmbedUrl`, `YOUTUBE_PLAYER_ORIGIN`, and the
  optional `video` on the `external` segment. The display cut and tooltip of CLIENT-UI-2 are unchanged.
- `YoutubeFrame.tsx` (new): an iframe on `youtube-nocookie.com` with `enablejsapi=1`, `playsinline=1`, `rel=0`, the page
  origin and the start time; `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"`,
  `referrerpolicy="strict-origin-when-cross-origin"`, `loading="lazy"`. 16:9 up to 560 px wide, Shorts 9:16 up to 360 px,
  centered. The wrapper is a block `<span>` (the text around it is a `<p>`, a `<div>` would be invalid). On load it sends
  `{"event":"listening"}`; it listens for the player's state messages (only from its own iframe and the nocookie origin).
- `playingVideo.ts` (new): the playing frame's id with subscribe; a frame that reports "playing" becomes the playing one and
  the previous one posts `pauseVideo` to its own player.
- `LinkifiedText.tsx`: `ExternalLink` (link + Hide / Show button with `aria-expanded` + frame).
  **Owner change after the first build (2026-12-30):** the button sits right after the link (after the `…` when cut) with no space,
  in italic and inside parentheses: `link(Hide video)`. The parentheses are `aria-hidden`, so the button's name stays "Hide video".
- en/vi `sharedComponents.youtubeFrame` (`hide`, `show`, `frameTitle`). Stories `WithYoutubeVideo`, `WithYoutubeShort`.
- The edit field was already a textarea holding the raw text, so no frame shows while editing; pinned by tests in both chats.

**Diverged from the plan:** the embed-URL helper and the player origin constant live in `shareLinks.ts`, not in the
component file (the lint rule keeps component files to components only).

**Tests.** Vitest: `youtubeVideo.test.ts` (each address form, start times, refused hosts and ids, the embed URL, the
segment), `YoutubeFrame.test.tsx` (default shown, button placement after the link and after a cut link, Hide / Show,
two videos in one text, Shorts, valid wrapper, no frame for other sites, the one-playing rule with the messages,
ignored messages from a wrong origin), a case each in `PostText`, `MentionText`, `GroupChatTabView` and
`FriendChatPanelView` (frame shown, none in the edit field). Mutation check of 11 rules (host allow-list, id validation,
shown by default, Hide removes the frame, pause sent, message origin checked, nocookie host, message channel on, start
time, no second pause for a stopped video, sandbox): 11 of 11 killed after a passing control run.

**E2E:** the new test in `post-tags.spec.ts` (a post with a YouTube link shows the frame on the nocookie host; Hide, Show;
a comment with a link shows a frame; the player request is stubbed): `post-tags` 6 of 6 passed; full e2e: CI.

**Visual-regression expectation:** no seeded text carries a YouTube address, so no baselined surface changes and no
baseline change is expected; no `BASELINE-UPDATE-10` row added. Visual regression was not run here.

**Not proven here (needs a real browser and YouTube):** that YouTube's player really sends the state messages and obeys
`pauseVideo` (the tests prove our side: what we send and what we accept); the look on a phone; a video that is private,
removed or not embeddable (YouTube's own message in the frame); a reader whose network blocks YouTube.

**Production:** the client image only gains the iframe. The box's Caddy (`infra/oracle/Caddyfile`) sends no
Content-Security-Policy and no `frame-src`, checked in the repo on 2026-12-30, so nothing is blocked and nothing changes
on the box; the deployment guide says that adding a CSP later needs `frame-src https://www.youtube-nocookie.com`.
