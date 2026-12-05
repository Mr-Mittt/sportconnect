# SESSION-94 · Group members who did not join can be named in games

**Status:** `DONE` (2026-12-05)
**Type:** Enhancement
**Depends on:** none. CLIENT-SESSION-75 depends on this.
**Filed:** 2026-12-05, owner (`/feature` "group session: allow add game for all members, not only joined"). Plan approved the same day.

## What it does

In a **group session**, a game can name a player who **joined** the session or is an **active group member**. Games with a member who did not join count in statistics like any other game. The member stays "not joined": no participant row, no slot used.

Standalone sessions are unchanged (joined players only).

## Decisions (owner, 2026-12-05)

- Normal and ranked games, on add and on edit.
- Who may add, prepare, propose or confirm stays as it is: **preparing and proposing a ranked game still need a joined caller.**
- A non-joined player is counted **without joining them**.
- Any current member, including one who left the session or was rejected from it. Never someone outside the group; never a deactivated member who has not joined.
- The `sessions` stat follows the sport's (or group's) existing rule.
- A session you did not join stays out of your History.
- No new notification (candidate logged: `NOTIFICATION_USE_CASES.md` NOTIF-18).
- A non-joined player who has left the group by counting time: the **whole game is ignored**.
- Someone who joined, then left the session but not the group: their games now count.
- The client also gives a non-joined member the Update button and chat commands (CLIENT-SESSION-75). The server already allowed it (`SessionRecordGate`).

## Server work

### 1. Saving and proposing (`record/SessionRecordServiceImpl`)

- **Eligible** = `JOINED` players, plus, for a group session, the named players who are in `GroupService.getMemberUserIds(groupId)` **and** in `UserService.getActiveUserIds(...)`. One call of each per change set, only when a named player is not joined. A joined deactivated player stays accepted, as today.
- `applyChanges` (add and update): refuse with the existing `SESSION_RECORD_PLAYER_NOT_JOINED` in a standalone session, and with the new **`SESSION_RECORD_PLAYER_NOT_MEMBER`** in a group session. Per-record `REJECTED`, as today.
- Keep the **caller** check of a ranked add on the `joined` set, not the eligible set.
- `requestRanking`: **add an explicit "caller is `JOINED`" check** (403 `SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED`) after the "caller is named" check. Today this holds only through the "all players joined" check, so loosening that check alone would let a non-joined player propose. The players check then uses the eligible set (409, the code above).
- `verify`, `SessionRecordGate`, the 24-hour window and the ranked "only named players may change it" rule are unchanged.

### 2. Counting (`stats`)

- `SessionGames.read`: a game counts when every named player is `JOINED`, or, in a group session, is in `getMemberUserIds` at counting time (one call, only when needed). Membership only: a member deactivated after the save still counts. Otherwise ignored with **`PLAYER_NOT_MEMBER`** (group) or `PLAYER_NOT_JOINED` (standalone).
- **`sessions` stat** (`SessionStatsProcessor` and `SeasonStatsCounter.sessionPlayers`): consider joined players **and** game players, with `SessionsRule.counts(joined, hadGame)`. A non-joined player with a game: `joined` rule (default) gives none; `atLeast1Game` or "either" gives one; "both" gives none. Share one helper. Fix the `StatisticsSchema` Javadoc that says "either" and "both" are equivalent.
- **Season removal must not re-check players** (`SeasonStatsCounter.removeFrom`). It re-reads the session through `SessionGames`; with membership in the filter, a player who left the group would make the game unreadable and **their season numbers would never be subtracted**. Removal selects by the ledger's record ids and skips the player check (every other filter stays).

### 3. New read: `GET /api/sessions/{sessionId}/records/players`

- Same gate as reading records (`SessionRecordGate`: 404 before 403).
- Items `{ userId, fullName, avatarUrl, joined, selectable }`.
- All `JOINED` players first, in join order (`joined` true, `selectable` true); then, for a group session, every other member (`joined` false; `selectable` = active account). Deactivated members are included for their name (display rule) with `selectable` false. Standalone: joined players only.
- Batched: one query for joined ids (a projection, ids only), `getMemberUserIds`, `getActiveUserIds`, `getUserSummariesByIds`. No pagination (a group has at most 500 members).
- DTO and method in `session-api`.

Someone who has left the group is not in the list and shows as "Former player" in the client, as someone who left a session does today.

## Consumer census (to re-run at pickup)

| Consumer | State |
|---|---|
| `POST .../records/changes`: client dialog, chat commands, MSW handlers | loosened; new code's en/vi in this PR, UI in CLIENT-SESSION-75 |
| `POST .../ranking-request`: client propose | explicit 403 (existing code and copy); button hidden in CLIENT-SESSION-75 |
| `SessionGames.read`: `SessionStatsProcessor`, `SeasonStatsCounter` | updated here |
| `GET .../participants` | unchanged |
| Admin import (SESSION-70) | unaffected (marks players joined) |
| Statistics, head-to-head, leaderboard reads | compatible as is (built from the counted rows) |

An old client with this server shows a non-joined player as "Former player" until CLIENT-SESSION-75 ships.

## Accepted consequences

- A season that counts or links a session later checks membership then, so it can ignore a game the group statistics counted.
- A rebuild (SESSION-77) would drop games of non-joined players who have since left (noted on that ticket).
- Editing an old game that names a non-joined player who has since left or been deactivated is refused until they are taken out.
- A soft-deleted group has no members: at counting time its games with non-joined players are ignored.

## Design checks

No new table, column or status (one new ignore reason). No new async or scheduled work. Two at once: a member leaving during a save or a count gives either valid outcome; season removal keeps its season row lock.

## Out of scope

The client (CLIENT-SESSION-75). Standalone sessions. Recounting past ignored games (SESSION-77). Notifications. History lists. Participant list and capacity.

## Tests

- **Spock:** each eligibility case (joined; member; non-member; deactivated non-joined; deactivated joined; standalone), ranked add by a non-joined caller still refused, propose by a non-joined named player 403.
- **Integration (`:server`):** the new endpoint's gate and content; saving a game with a non-joined member; counting it; ignoring it after the player left; the `sessions` rule both ways; **a season unlink after the player left subtracts fully** (must fail without the fix).
- **Not run:** PostgreSQL, two real instances.

## Docs

`SESSION_RECORDS_DESIGN.md`, `STATISTICS_JSONB_REFERENCE.md` (reason token), `STATISTIC_RANKING_DESIGN.md` where it states the joined rule, `ERROR_CODES.md`, `session-impl/CLAUDE.md`, `BA_GAME_LOGGING_DELTA.md`, `documentation/release-notes/SERVER.md`, `PROGRESS.md`.

## Implementation summary (2026-12-05)

Built as planned.

- **Rule:** `record/SessionPlayerEligibility` (saving: joined, or a member with an active account; counting: joined, or a member).
- **Saving and proposing:** `SessionRecordServiceImpl`; `requestRanking` has its own "caller joined" 403.
- **Counting:** `SessionGames.read` / `readCounted` (removal, no player check), `GameCounting.sessionPlayers` shared by the engine and the season counter.
- **Read:** `GET /api/sessions/{sessionId}/records/players` (`SessionRecordPlayerDto`).
- **Client:** en/vi copy and the code union only.
- **No** migration, table, security or `common` change.

**Consumer census:** as in the table above; nothing new found. `SessionRecordService` has one implementation.

**Verified:** full `:modules:session:session-impl:test` and `:server:test` pass; client `tsc -b` and 6 related Vitest files (148 tests). The season-removal test was mutation-checked (fails when removal re-checks players). The other new tests were not mutation-checked.

**Integration tests:**
- `SessionRecordsIntegrationTest`: the old "never-joined member cannot be named" case now expects `CREATED`; added deactivated member and non-member refused, standalone unchanged, the players read (group content and flags, standalone content and 404, 403).
- `SessionStatsIntegrationTest`: a non-joined player's game counts and the `sessions` stat under four rules; a non-joined player who left the group ignores the game. Two comments updated.
- `SeasonCountingIntegrationTest`: unlinking after a non-joined player left the group subtracts exactly.

**Visual-regression expectation:** no baselined surface changes (copy for a new error code only).

**E2E:** not run; the client change is two locale strings and a type union, and no screen can produce the code until CLIENT-SESSION-75.

**Not run:** PostgreSQL, two real instances, the real client.
