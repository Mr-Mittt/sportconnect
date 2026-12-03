# CHAT-24 · Stats cards in group chat: `:h2h @A @B [@season]` and `:stats ...` post a frozen snapshot of head-to-head or player statistics

**Status:** `TODO` · **Type:** New Feature · **Dependency:** the statistics readers (SESSION-76 head-to-head reads, SESSION-54 boards: done); CHAT-16 (attachments, unscoped) must not collide with the card field
**Filed:** 2026-12-03, from a design discussion with the owner while verifying C13. **The design is not final: three decisions are open (below).** This ticket records what was decided and what the discussion found, so a pickup starts from it; at pickup it is split into the chat, session and client tickets once the open decisions are made (file those then, per the API Change Discipline rule).

## What was decided (owner, 2026-12-03)
1. **A frozen snapshot, resolved by the server.** The numbers are read once from the authoritative data and stored with an `asOf` time; the card never changes afterwards. A client-supplied payload is forgeable and a live reference changes meaning (and breaks when statistics are rebuilt: SESSION-77, SESSION-93), so neither is used.
2. **Group chat first** (the chat service, `services/chat`), not group posts. Session discussion threads and posts may use the same card later.
3. **Scope:** all-time by default; `@season` picks one of the group's seasons.
4. **Commands:** `:h2h @A @B [@season]` (head to head of two group members) and `:stats ...` (the exact syntax is open, see below). The command is parsed on the client like the record commands (`:add`, `:upd`, `:del`, CLIENT-GL-39); the server never parses free text, it receives a structured descriptor. One card per message; the rest of the text is a caption.
5. **Tagged players are notified** (owner said yes; the mechanism is open, see below).

## What the discussion found about the chat service
The client talks to the chat service directly; the service never calls the monolith while serving a request; a message is plain `Content string` (no attachments yet); the chat service has no statistics; sync is one-way (monolith to chat) over a Redis stream that today ignores publish failures; the two services already share `INTERNAL_SERVICE_SECRET`.

## Open decisions (owner: "decide later")
**A. How chat trusts the numbers.**
- **A, signed snapshot (recommended):** the client calls a monolith endpoint that checks the caller is an active group member and the players belong to the group, reads the data and returns a snapshot signed with HMAC (a dedicated key, not the auth secret) and a short expiry, bound to one user and one group. The client sends the blob inside the normal chat message; chat verifies it offline and stores it in a new `card` jsonb column on `chat_messages` (migration, history and WebSocket payload carry it; only the caption is editable; an unknown card kind or version shows the caption and a placeholder). Replay is harmless (a copy of true data).
- **B, the monolith creates the message:** the client asks the monolith, which publishes the message over the stream and chat inserts and broadcasts it. Authenticity is inherent and notifications are natural, but the stream would need an outbox (a lost user message is not acceptable) and it is at-least-once: a much bigger build.

**B. The syntax of `:stats`.** Read as `:stats @player [@season]` (one player's record card). The owner's note ("@player/@player 1-@player2 @season") was not understood: confirm whether a second form exists.

**C. Notifying tagged players.** With A the monolith learns that a card was *issued*, not that the message was *sent*, and chat cannot tell the monolith back (one-way sync). Options: B (natural); A without the notification in the first version (the tagged players are group members and see the message anyway); or a small "message sent" event from chat to the monolith, which reverses a direction the chat service rules forbid. Logged as NOTIF-17 in `NOTIFICATION_USE_CASES.md`.

## What a snapshot holds
- **H2h:** A against B (wins, losses, draws, games), optionally the pair record, the scope (all-time or a named season), the sport.
- **Stats:** one player's numbers for the scope (to be fixed with open decision B).
- Names and avatars are looked up when rendered (renames and deactivated players display correctly); only the numbers are frozen.

## Rules and edge cases
Group chat only (the data is members-only). Coded errors, not silent empty cards, for: A equals B, a player not in the group, a pair that never played, a sport with statistics off. The sender must be active (account lifecycle); a deactivated player inside the data is still shown by name. The snapshot is immutable. Client: a design reference first (as the statistics chain did), en and vi strings, the snapshot kind is a new client-mirrored enum (I18N-5), the `@season` picker lists the group's seasons.

**Out of scope:** group posts and session threads (later, same card), a `:board` leaderboard card (the owner replaced it with `:stats` for now), file attachments (CHAT-16).

**Tests (when built):** a real-Postgres migration check for the `card` column; an integration test that a forged or expired snapshot is rejected (A) and that a non-member cannot obtain one; a Go test for the signature verification; client e2e for the command, the picker and the card.
