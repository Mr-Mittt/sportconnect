# CLIENT-UI-2 · Clickable web addresses in posts, comments, session threads and chat

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** none (extends CLIENT-SHARE-2's in-app link rendering; no server change)
**Filed:** 2026-12-29, owner request ("support url clickable on post, session thread, comment, chat").

## What it does

A web address in user text is shown as a link instead of plain text. Today only our own app links (a post, a session or a
board URL, CLIENT-SHARE-2) are links; every other address is plain text the reader has to copy.

- **Which text:** `http://` and `https://` addresses and bare `www.` addresses (`www.x.com/a` links to `https://www.x.com/a`).
  A bare `x.com` stays plain text (file names and versions like `1.2.3` would be false positives).
- **Where:** the post body (card and window), post comments and replies, the session discussion thread, and chat messages
  (1:1 and group). Chat stores plain text, so for chat it is a display-only change, as in SHARE-2.
- **How it behaves:** an external address opens in a new tab (`target="_blank"`, `rel="noopener noreferrer nofollow ugc"`).
  A same-origin app link keeps SHARE-2's behaviour (router navigation, no full page load, no card): this ticket never takes
  it over. Only the `http` and `https` schemes link; a `javascript:`, `data:` or other scheme is never made a link.
  Trailing punctuation (`.` `,` `)` `!` `?` `;` `:`) and a closing quote stay outside the link, a balanced `)` inside an
  address stays in it. A long address wraps (it never widens a card or a chat bubble). The link uses the existing link
  colour token; no new token. It is keyboard reachable with a visible focus state.
- **Existing markup wins:** a mention (`@name`), a hashtag and any text the mention markup already handles keep their own
  rendering; an address is looked for only in the plain text between them, and a `#` or `@` inside an address stays part of it.
- **i18n:** no new visible text. If the link needs an accessible hint that it opens a new tab, its en and vi copy ship here.

**Out of scope:** a link preview card (title, image; it needs a server-side fetch and its own security review, and would be a
backend ticket); linking a bare domain; editing or composing links (the composer is unchanged); linking inside a post title or a
notification sentence; any server change; making the chat service detect links.

**Tests:** Vitest for the splitter (the address forms above, trailing punctuation, balanced brackets, refused schemes, an address
next to a mention and a hashtag, a same-origin app link left to SHARE-2) with a mutation check of the key rules (scheme
allow-list, punctuation trimming, new-tab attributes); a component test per surface (`PostText`, `CommentItem`, the session
thread, the chat bubble); one e2e step on a post that carries an address. Visual regression is not run: derive at the end which
baselines draw a seeded text with an address and record them in the open `BASELINE-UPDATE-<n>`.
