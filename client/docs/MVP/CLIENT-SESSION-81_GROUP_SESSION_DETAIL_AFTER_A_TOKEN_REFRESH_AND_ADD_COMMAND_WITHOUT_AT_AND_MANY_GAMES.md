# CLIENT-SESSION-81 · Group session detail after a token refresh, and the `:add` command without `@` and with many games

**Status:** `DONE` (2026-12-10)
**Type:** Bug Fix + Enhancement
**Depends on:** none (related: CLIENT-NOTIF-6, the same family of stale-token defect for the sockets; CLIENT-GL-39 and CLIENT-GL-50, the command and the chip composer this extends)
**Filed:** 2026-12-10, found in production use (owner's report, `/ticket`): a group session detail shows "You don't have access" after the token expired and was refreshed, and the record commands are awkward to type.

## 1. Bug: the group session detail keeps the old token

When a group session detail is open and the access token expires, the refresh succeeds, but the modal shows "You don't have access to this" (a 403/401 shown as no access). After the new token arrives the modal must recover on its own: no click, no reload, no message. It retries what failed with the new token. Where the old token is held (a query keyed or built with it, a request that is not retried after the refresh, an error state that is never cleared) is for pickup to find; CLIENT-NOTIF-6 (read the token store on every use, refresh on a refused call) is the precedent to check first. Reproduce first: open a group session, let the token expire, watch which request produces the message.

## 2. `:add` and `:upd` open the players list without `@`

The record commands (CLIENT-GL-39) and the chip composer (CLIENT-GL-50) open the players list on `@`. After this ticket the list also opens after the first character that follows the command and a space: typing `:add H` lists the players whose name starts with H; picking Huy makes a Huy chip followed by a space; typing `K` then lists the players starting with K. In `:upd <id> ...` the list starts after the id. `@` keeps working. `:del <id>` has no players and is unchanged.

## 3. `:add` takes many games in one message

A new game starts after Enter or `;`. Typing `;` inserts a new line and keeps the `;`. Each line is validated like a single `:add` line today (the record schema's `validateRecord`). A line that is invalid is dropped silently (owner, 2026-12-10: the user does not need to know) and the valid lines go out as one change-set to the existing `POST /api/sessions/{id}/records/changes`, one `add` operation per game (the server accepts up to 50 operations in one call, `MAX_OPERATIONS`; more than 50 is refused locally). The change-set is all-or-nothing on the server: if it fails, the existing local error is shown and nothing is saved. If every line is invalid, the existing local validation message shows as today. `:upd` stays one record per message (one id).

No server change, no API change, no mirrored enum.

**Edge cases:** a deactivated user cannot reach the thread (the existing gate); a trailing empty line is ignored; the token-refresh retry must not send a change-set twice.

**i18n:** any new hint or message ships en and vi in this ticket; no server prose.

**Out of scope:** a server-side parser or an "add many" endpoint, other commands, the Result dialog, `:del` with several ids, and a message telling the user which lines were dropped.

**Tests:** Vitest for the list trigger after the command and a space (first letter, after a chip, in `:upd`), the `;` and Enter splitting, the dropped-invalid-line rule, all-invalid, the 50 limit, and one request for N games; a Vitest or e2e for the stale-token recovery of the session detail; a scoped e2e for a multi-game `:add`. Baselines: derive at the end (the composer and hint surfaces only).

## Implementation summary (2026-12-10)

**1. Bug (root cause, not reproduced in a browser).** The session read became public in SESSION-97, so an expired access token is read as an anonymous caller: the server answers 403, never the 401 that starts the silent refresh, and the modal kept the error after the new token arrived. Two client changes: `apiClient.ts` renews a token whose `exp` has passed (5 s skew; a token that is not a JWT counts as live; the refresh call itself is skipped) before the request leaves, as the last-registered, so first-run, request interceptor; and `useSessionDetailModalData.ts` reads a failed session or players query again once a different access token is held (one retry per token, so a real 403 is never looped).

**2. `:add` / `:upd` without `@`.** `MentionInput` takes `commandWords`: the word being typed after the command (after a space, a new line or a chip) is the query, unless it starts with a digit, `:`, `;`, `,` or `@`, or is `vs`. An `@name` still being typed (no digit, `;` or new line after it) stays the `@` search, so `@Priya Shah` is one query. `:del` and normal comments are unchanged.

**3. Many games.** Shift+Enter or a typed `;` (the `;` stays, a new line is added) starts a game in a `:add` text, and the box grows like a multi-line one. `recordCommand.splitAddGames` splits on a new line or `;`; `useRecordCommands` parses each game, drops the invalid ones without a word, and sends the valid ones as one change-set (at most 50, else the `comments.command.tooMany` notice; none valid keeps today's invalid notice). `:upd` stays one record. The players list starts again for each game (`playerIdsOfCurrentGame`), and a command-mode word that matches nobody shows one disabled "Not found" row (`emptyLabel`, `comments.command.notFound`). en and vi added.

**Delta / design.** Owner choices of 2026-12-10: Shift+Enter (not Enter) for a new game, `:upd` single, the list resets per game, the "Not found" row. No server, API or enum change. I18N-4 census: no form that shows a server error is touched.

**Verification.** Vitest over `src/features/session`, `src/shared/components` and `src/app`: 172 files, 2109 tests green (before the last `MentionInput` change, then the touched files re-run). Scoped e2e: `session-results.spec.ts` has a new spec for `:add` without `@`, `;`, Shift+Enter and "Not found". The full `e2e` project ran once (src/app and src/shared are touched): 306 of 308; the 2 failures were a real regression of this change (a pasted `@Priya Shah` was cut at the space by the command-word search, fixed and pinned by a Vitest) and a ranked-games timeout that did not reproduce alone (load flake, passed on re-run). The `@`-composer specs were then re-run: green.
**Mutation check:** 15 mutants of the key requirements (expiry detection, skipping the refresh call, interceptor wiring, `;` splitting, per-game reset, the 50 limit, single vs many games, the list trigger, `;` and Shift+Enter, "Not found" row, the composer switch, the token-change re-read, no re-read on the same token, the open-`@` rule): all killed (one survived at first and got its own test).
**E2E:** `e2e/flows/session-results.spec.ts` (new spec, CLIENT-SESSION-81); `E2E_OVERVIEW.md` needs no row, the file is already listed.
**Visual-regression expectation:** none; derived from the diff and recorded in BASELINE-UPDATE-5 (no visual spec draws the command list, the "Not found" row or the multi-line box).
