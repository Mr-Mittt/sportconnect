# CLIENT-SESSION-65 · The group's Statistics tab: the members' statistics list and the member detail

**Status:** `TODO`
**Type:** Feature · **Depends on:** CLIENT-SESSION-41 (the statistics table component), CLIENT-SESSION-60 (the group's switch), CLIENT-SESSION-64 (the design); server: SESSION-73 (done)
**Filed:** 2026-11-28, UI chain CLIENT-SESSION-63. Extracted from CLIENT-SESSION-42 ("Group member statistics", added 2026-11-24), which kept the boards.

The group page gets **one new "Statistics" tab**, with segments **Members | Leaderboard | Seasons**. This ticket builds the tab itself (route state, the segment switch, the empty states) and its **Members** segment; the Leaderboard segment is CLIENT-SESSION-42 and the Seasons segment CLIENT-SESSION-43, and until they land the tab opens on Members and the segment control shows only the segments that exist.

**Members segment.** A list of the group's members: one row per member with totals and the sport's columns, `GET /api/sessions/group/{groupId}/stats?page=&size=` (paged; **no `sportId`: the sport is the group's**; a group with no sport answers 400 `SESSION_SPORT_REQUIRED`), the columns the answer names (the group's own list since SESSION-84, so they can differ from the sport's), a member row opens the **member detail**: that member's totals and their partner or pair statistics, `GET /api/sessions/group/{groupId}/stats/members/{userId}?page=&size=` (a member who left or was deactivated is shown). Both reuse the table of CLIENT-SESSION-41. A non-member gets the refusal the other group screens show (403 `SESSION_GROUP_MEMBER_REQUIRED`). While the group's switch is off the tab shows "Statistics are off for this group", with the switch for an owner or admin (CLIENT-SESSION-60); what was already counted stays shown. A stat the group left out of its list has no column; a value that is `null` is a dash.

**Out of scope:** the boards, the seasons, the group's own stat list editor (CLIENT-SESSION-62), head-to-head.

**Tests (client/CLAUDE.md convention):** types and the `useGroupStatisticsData` hook, the segment container, the member list and detail components with stories for every state, MSW handlers for both endpoints, Vitest, a scoped e2e (open the tab, open a member), the I18N-4 row for the two errors, en and vi for every string. Baselines: derive and record in `BASELINE-UPDATE-1`.

## Delta 2026-11-29 (from CLIENT-SESSION-60, owner decision at its pickup)
The empty state "Statistics are off for this group" (with the owner's turn-on action) belongs to this ticket's screens, not to CLIENT-SESSION-60, which builds only the switch in the group Settings tab (a collapsible "Statistics and leaderboard" section, hidden while the sport's switch is off). Read the switch from the settings answer (`GET /api/sessions/group/{groupId}/settings`, `statisticsEnabled`: `true`, `false`, or `null` when the sport has statistics off); the empty state is drawn in `design-reference-group-statistics-tab.html`. What was already counted stays shown while the switch is off.

## Delta 2026-11-29 (from CLIENT-SESSION-61, done)
Build the columns with `columnsFor(columns, 'player' | 'combo')` and label them with `statColumnLabel(key)` from `shared/lib/statsCatalog.ts`: a pair, partner or team row (the `pairs` and `partners` lists, the PARTNER board) never shows the single-only `sessions` stat, and the label is "Sessions" / "Số buổi". 

## Delta 2026-11-30 (from CLIENT-SESSION-41, done)
The shared statistics table exists: `StatsTable`, `StatsPlayers` and `StatValue` in `src/shared/components/stats/` (rows of `{ key, who, values }`, the sport's `columns`, `subject` `'player'` or `'combo'` for the single-only `sessions` stat, a card per row below 640px of its own width and a table from 640px, a dash for a null), with the formats in `src/shared/lib/statsFormat.ts` (`formatStatValue`: a `winRate` ratio as a percentage, the differences signed). Build the group's Members list and member detail on them; do not rebuild a table. Its tests (columns in order, a combo hiding `sessions`, the dash, the card and table forms) are in `StatsTable.test.tsx`. The profile's i18n namespace is `statistics` (`src/locales/{en,vi}/statistics.json`): add the screen's own strings there or in the screen's namespace, and reuse the shared keys (`noValue`, `groups.formerPlayer`).
