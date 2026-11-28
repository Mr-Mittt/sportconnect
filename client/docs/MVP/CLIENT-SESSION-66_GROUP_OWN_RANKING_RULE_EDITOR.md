# CLIENT-SESSION-66 · The group's own ranking rule editor

**Status:** `TODO`
**Type:** Feature · **Depends on:** CLIENT-SESSION-42 (the board it changes), CLIENT-SESSION-64 (the design); server: SESSION-54 slice B (done), SESSION-84 (done)
**Filed:** 2026-11-28, UI chain CLIENT-SESSION-63. Extracted from CLIENT-SESSION-42's "the group's own order (new, owner/admin)" paragraph, which that ticket kept out of its scope.

For the group's owner or admin: see and change **how the group's board is ordered**. `GET / PUT / DELETE /api/sessions/group/{groupId}/leaderboard/rules`: `PUT` body `{kind, sort:[{key,dir}|{sum,dir}], require:[{key,op,value}]}` (up to four sort keys, each a stat of the group's own list or a weighted sum; up to six conditions a player must meet to be listed, e.g. games at least 5). The editor shows the rule in force and **where it comes from** (the group's own, else the sport's: `DELETE` removes the group's own and the sport's applies again), lets the owner pick the keys from the stats the group's list holds (`effectiveStatsConfig.columns` of the settings answer), the direction, the conditions, and saves per kind (SINGLE, PARTNER). The rule applies at the next build (the answer says it starts soon); the board screen shows the "ranked at" time.

**Errors (en and vi, I18N-4 row):** `SESSION_RANKING_SORT_INVALID` and `SESSION_RANKING_REQUIRE_INVALID` (400, `reason`: `STAT_NOT_COLLECTED`, `STAT_NOT_FOR_KIND` (a stat that applies to a single player only cannot rank a PARTNER board), others), `SESSION_RANKING_KIND_INVALID`, `SESSION_GROUP_ADMIN_REQUIRED`, `SESSION_GROUP_STATISTICS_OFF`. **A group whose list lacks a stat the sport's rule names** has a shorter effective sort list, or no board at all: the screen says so (CLIENT-SESSION-62's note).

**Out of scope:** the sport's and a country's rules (server-only, an admin API), a season's rule (CLIENT-SESSION-43).

**Tests:** hook, editor components with stories, MSW, Vitest, a scoped e2e (edit, save, clear), en and vi. Baselines in `BASELINE-UPDATE-1`.
