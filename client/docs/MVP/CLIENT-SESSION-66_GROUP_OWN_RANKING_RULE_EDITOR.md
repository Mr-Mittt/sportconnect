# CLIENT-SESSION-66 · The group's own ranking rule editor

**Status:** `DONE` (2026-12-01, folded into CLIENT-SESSION-62)
**Type:** Feature · **Depends on:** CLIENT-SESSION-42 (the board it changes), CLIENT-SESSION-64 (the design); server: SESSION-54 slice B (done), SESSION-84 (done)
**Filed:** 2026-11-28, UI chain CLIENT-SESSION-63. Extracted from CLIENT-SESSION-42's "the group's own order (new, owner/admin)" paragraph, which that ticket kept out of its scope.

For the group's owner or admin: see and change **how the group's board is ordered**. `GET / PUT / DELETE /api/sessions/group/{groupId}/leaderboard/rules`: `PUT` body `{kind, sort:[{key,dir}|{sum,dir}], require:[{key,op,value}]}` (up to four sort keys, each a stat of the group's own list or a weighted sum; up to six conditions a player must meet to be listed, e.g. games at least 5). The editor shows the rule in force and **where it comes from** (the group's own, else the sport's: `DELETE` removes the group's own and the sport's applies again), lets the owner pick the keys from the stats the group's list holds (`effectiveStatsConfig.columns` of the settings answer), the direction, the conditions, and saves per kind (SINGLE, PARTNER). The rule applies at the next build (the answer says it starts soon); the board screen shows the "ranked at" time.

**Errors (en and vi, I18N-4 row):** `SESSION_RANKING_SORT_INVALID` and `SESSION_RANKING_REQUIRE_INVALID` (400, `reason`: `STAT_NOT_COLLECTED`, `STAT_NOT_FOR_KIND` (a stat that applies to a single player only cannot rank a PARTNER board), others), `SESSION_RANKING_KIND_INVALID`, `SESSION_GROUP_ADMIN_REQUIRED`, `SESSION_GROUP_STATISTICS_OFF`. **A group whose list lacks a stat the sport's rule names** has a shorter effective sort list, or no board at all: the screen says so (CLIENT-SESSION-62's note).

**Out of scope:** the sport's and a country's rules (server-only, an admin API), a season's rule (CLIENT-SESSION-43).

**Tests:** hook, editor components with stories, MSW, Vitest, a scoped e2e (edit, save, clear), en and vi. Baselines in `BASELINE-UPDATE-1`.

## Decisions at the pickup (owner, 2026-12-01)
- **Branch:** built on `feature/sport-19-admin-statistics-switch` (carries CLIENT-SESSION-41, 54, 65 and 42).
- **Where the editor lives:** **inside the "Statistics and leaderboard" section of the group's Settings tab** (the section CLIENT-SESSION-60 built), not in a dialog on the board.
- **On the Leaderboard segment:** a button on the right of the board opens a **popup that shows the ranking rule in force** (and where it comes from); for an owner or admin the popup has a **"Change" button that navigates to the Settings tab and opens the Statistics and leaderboard section (un-collapsed)**. A plain member sees the popup read-only.
- **Design:** none was drawn for the editor, so **a `design-reference-ranking-rule.html` is drawn first** and approved before the build.

## Order change (owner, 2026-12-01, at this ticket's pickup)
**CLIENT-SESSION-62 (the group's own list of stats) is built first, then this ticket.** The ranking rule must use the stats the group collects: the editor's keys come from `effectiveStatsConfig.columns`, a stat cannot leave the list while the rule names it (409 `SESSION_GROUP_STAT_IN_USE`), and a rule inherited from the sport silently loses keys the group lacks. The pickup decisions above stand. Chain: CLIENT-SESSION-62 is now position 9 and this ticket position 10.

## Closed 2026-12-01: built inside CLIENT-SESSION-62
The owner moved the group's list of stats before this ticket and, with the settings layout he described (the **Ranking · Single / Cá nhân** and **Ranking · Pair / Đôi** parts in the Settings tab's "Statistics and leaderboard" section, four fixed slots with a dropdown and an ASC / DESC toggle each, "Listed from N games"), the rule editor became part of that ticket. The Leaderboard's **"Ranking rule" popup** (the rule in force and where it comes from, and **Change** for an owner or admin, which opens the Settings tab on that kind's ranking part) is built there too. This ticket's own errors (`SESSION_RANKING_SORT_INVALID`, `SESSION_RANKING_REQUIRE_INVALID`, `SESSION_RANKING_KIND_INVALID`, `SESSION_GROUP_ADMIN_REQUIRED`, `SESSION_GROUP_STATISTICS_OFF`) and their I18N-4 row are covered there. Nothing is left: see `CLIENT-SESSION-62_GROUP_SESSIONS_STAT_CONFIG_FIELD.md` § Summary.
