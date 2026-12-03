# CLIENT-SESSION-56 · Head-to-head screen and best partners (BA ST-2, ST-6)

**Status:** `TODO`
**Type:** Feature · **Depends on:** SESSION-76, CLIENT-SESSION-41
**Filed:** 2026-11-23, `/feature` session "statistic and ranking" (owner specification `modules/session/docs/GROUP_AND_REGION_STATISTIC_RANKING.md`; design `modules/session/docs/STATISTIC_RANKING_DESIGN.md`; BA hand-over `modules/session/docs/STATISTIC_RANKING_DELTA.md`).

Pick two players, see opponents and partners records; a player's most frequent and best partners and the opponent they lose to most. en/vi; opens fast on a phone.

**Tests:** Vitest and a scoped e2e.

## Delta 2026-12-03 (SESSION-76 as built): the contract this screen reads
The server side is done (SESSION-76); the endpoints, all `GET`, members only, answered in the `ApiResponse` envelope (shapes and rules: `documentation/md/STATISTICS_JSONB_REFERENCE.md` section 9.7). `{base}` is `/api/sessions/group/{groupId}` for the group's all-time head-to-head, or `/api/sessions/group/{groupId}/seasons/{seasonId}` for a season's; `{userId}` is the player whose side the numbers are from.
- `{base}/h2h/members/{userId}/opponents?page&size`: that player against every opponent: `{sportId, player, items: [{opponent, record}], total}`, most games first (size 1 to 50, default 20).
- `{base}/h2h/members/{userId}/opponents/{opponentId}`: against one player: `{sportId, player, opponent, record}`, `record` is `null` when they never met.
- `{base}/h2h/members/{userId}/partners/{partnerId}/pairs?page&size`: with a partner (doubles) against every opposing pair: `{sportId, player, partner, items: [{opposing: [p, p], record}], total, capped}`.
- `{base}/h2h/members/{userId}/partners/{partnerId}/pairs/{aId}/{bId}`: against one pair (either order): `{sportId, player, partner, opposing: [p, p], record, capped}`.
- `record` is `{wins, losses, draws, games}`, `draws` is `null` in a sport with no draws. A player is `{id, fullName, avatarUrl}`. **`capped: true`** means the member's row holds the limit of 1,000 pair entries, so an old pair may be missing: show "older games may not be listed", never "never played".
- **Empty is not an error:** a player with no row, no games, or a sport with statistics off answers 200 with an empty list or a `null` record. Errors: 403 `SESSION_GROUP_MEMBER_REQUIRED` (already in `errors:codes`), 404 `SESSION_SEASON_NOT_FOUND` (season reads), 404 `SPORT_NOT_FOUND`, 400 `SESSION_SPORT_REQUIRED`; no new error code, so no new en/vi error copy.
- **Scope change (owner, 2026-12-03):** the server builds no best-partners ranking and no "opponent a player loses to most" read. For a `PARTNER` sport the partners with their games and wins already come from the member detail (`.../stats/members/{userId}`, CLIENT-SESSION-41/46); a most-lost-to can be derived from the first page of `/opponents` (sorted by games, so it is not guaranteed to be the one with most losses: ask for pages until the list ends, at most the group's size, or drop that tile).
- Data exists only for games counted from V116 on (SESSION-87): the screen will show empty answers for older games until the rebuild (SESSION-77). Doubles-only reads on a singles sport answer empty.
- Client work to do here: types mirroring the DTOs above, hooks, the screen, MSW handlers under `e2e/mocks/` and the en/vi copy.
