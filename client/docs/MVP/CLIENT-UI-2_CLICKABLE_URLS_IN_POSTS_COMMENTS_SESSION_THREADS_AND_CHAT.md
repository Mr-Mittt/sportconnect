# CLIENT-UI-2 · Clickable web addresses in posts, comments, session threads and chat (and member names in the group approval queue)

**Status:** `DONE` (2026-12-30)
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

## Scope changes

- **2026-12-29, owner, at pickup: an external link opens straight away** in a new tab, with no "You are leaving SportConnect" confirmation (stated here so a later reader does not add one).
- **2026-12-29, owner, at pickup: fold in a small bug on the group Members tab.** A name in the **approval queue** (a join request, or an invitation in `pending_owner`) and in the **sent invitations** section is plain text: no hover, no click, no user info card. Root cause: both `MemberRow` calls in `GroupMembersTab.tsx` pass no `userId`, and `UserName` stays plain text without one; the active members and administrators rows pass `member.userId` and work. The ids are already in the DTOs (`JoinRequest.userId`, `GroupInvitation.inviteeId`), so the fix is client only: pass `item.data.userId` for a join request and `item.data.inviteeId` for an invitation, in both places. Nothing else changes in those rows (the Accept and Decline buttons, the "invited by" line). Needs a Vitest case per row kind (the name opens the card), a check that the row's own buttons still work, and the baselines that draw the Members tab to be derived. No new text, no server change. Not a duplicate: FRIEND-5 is the actor name inside notification sentences, a different surface.

**Out of scope:** a confirmation page before leaving the site; a link preview card (title, image; it needs a server-side fetch and its own security review, and would be a
backend ticket); linking a bare domain; editing or composing links (the composer is unchanged); linking inside a post title or a
notification sentence; any server change; making the chat service detect links.

**Tests:** Vitest for the splitter (the address forms above, trailing punctuation, balanced brackets, refused schemes, an address
next to a mention and a hashtag, a same-origin app link left to SHARE-2) with a mutation check of the key rules (scheme
allow-list, punctuation trimming, new-tab attributes); a component test per surface (`PostText`, `CommentItem`, the session
thread, the chat bubble); one e2e step on a post that carries an address. Visual regression is not run: derive at the end which
baselines draw a seeded text with an address and record them in the open `BASELINE-UPDATE-<n>`.

## Implementation summary (2026-12-30)

**Design (as approved).** One seam: `LinkifiedText` already rendered every surface (post and comment body through `HashtagText`/`PostText`, the session thread through `MentionText`, both chats directly). `shareLinks.ts` gets `splitLinks(text, { own })`, replacing `splitOwnLinks`: a candidate is `http(s)://` or a word-start `www.` (not inside an email or a longer word); trailing `. , ; : ! ? ' "` and `]` are trimmed, and a `)` only while it has no `(` to close; the `href` comes from `new URL`, kept only for `http:` and `https:` (a `www.` address opens over `https`); one of our four own shapes stays an `own` router link; every other address is an `external` segment. `LinkifiedText` draws an external one as `<a href target="_blank" rel="noopener noreferrer nofollow ugc" title=<full address>>` with the same link classes, outside a Router too. **Owner decisions at pickup:** the address is cut at 50 characters with an ellipsis (`displayLink`, by code points, at the end only, so the domain is always visible) with the full address as `href` and tooltip; an external link opens straight away (no leaving-the-site page); the edit field keeps the stored text whole (the cut is display only); and the Members-tab bug folded in: `GroupMembersTab` passes `userId` (join request) / `inviteeId` (invitation, both in the approval queue and in sent invitations) to `MemberRow`, so those names open the user info card like a member's.

**Built.** `shareLinks.ts` (`splitLinks`, `displayLink`, `MAX_LINK_DISPLAY_LENGTH`, segment kinds `text`, `own`, `external`), `LinkifiedText.tsx`, `GroupMembersTab.tsx`, two stories in `HashtagText.stories.tsx` (`WithWebAddress`, `WithLongWebAddress`), the `CLIENT.md` release note, `BASELINE-UPDATE-10`.

**Diverged from the plan:** one detail. Outside a Router our own address is now an ordinary link (the plan said plain text); nothing in the app renders outside a Router, so it only shows in stories and bare tests. No other change. The server and the stored text are untouched, so there is no consumer census beyond `splitOwnLinks`'s one caller (`LinkifiedText`) and its test.

**Tests.** Vitest: `shareLinks.test.ts` (`splitLinks` and `displayLink`: forms, `www.`, bare domain, email, refused schemes, trailing punctuation, balanced and unbalanced `)`, `#` and `@` inside an address, two addresses, own link kept, 50 vs 51 characters, surrogate pairs), `LinkifiedText.test.tsx`, one test per surface (`PostText`, `MentionText` for the session thread, `GroupChatTabView` and `FriendChatPanelView` including that the edit field holds the full address), `GroupMembersTab.test.tsx` (the three row kinds are name buttons for a signed-in reader). Touched folders (`src/shared`, `src/features/groups`, `friends`, `session`): 355 files, 4055 tests passed; `tsc -b` and `eslint` clean. **Mutation check (13 mutants plus 2 follow-ups): 12 of 13 killed on the first run.** M1 (the pattern broadened to any scheme) survived because `externalHref`'s protocol check is a second guard for the same rule; removing only that check also survives, for the same reason, and removing both is killed (the `ftp://` case), so the two guards are redundant by design, not untested. Killed: trailing punctuation, the `)` rule, the `rel` attributes, the new-tab target, the `href` being the full address, the cut length, own links staying router links, `www.` over `https`, the email lookbehind, a name with no id in either members-tab row kind, the tooltip.

**E2E:** affected specs run, all passed: `post-tags` (a new test: a post with `www.` and a long address, then a comment), `group-members` (names of a join request and a sent invitation are buttons), `session-share`, `group-invitations`, `copy-link`, `post-deep-link` (12 + 9 + 8 tests across the runs; the first `post-tags` run failed once on a wrong button name in my new test, fixed, then passed); full e2e: CI. Not covered by any spec: a click opening the real external site (headless, no network), and the user info card actually opening from a members-tab name (a Vitest test proves the name is the card's button, `UserName.test` proves the card).

**Visual-regression expectation:** no seeded text carries an address, so no feed, comment or chat baseline changes. `groups-members-tab-{375,768,1280}.png` draw the approval-queue and sent-invitation names, which are now the card button (same text styling, but not proven identical): expected byte-identical, recorded in `BASELINE-UPDATE-10` as a possible change; every other baseline must come back byte-identical. Visual regression was not run here.

**Not proven here:** a click-through to a real external site, behaviour on a phone (the tooltip does not show on touch, by design), and the Members-tab card against the real backend.
