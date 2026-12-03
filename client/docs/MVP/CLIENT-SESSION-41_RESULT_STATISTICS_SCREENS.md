# CLIENT-SESSION-41 · Statistics screens: my statistics and my games

**Status:** `DONE` (2026-11-30)
**Type:** Feature · **Depends on:** SESSION-73 (and review gate 1)
**Filed:** 2026-11-12 as "player totals and head-to-head"; **rewritten 2026-11-23** by the `/feature` session "statistic and ranking" (`modules/session/docs/STATISTIC_RANKING_DESIGN.md`). The earlier group-only note and the scope picker (all-time, season, session) are superseded; head-to-head moved to CLIENT-SESSION-56.

The signed-in player's statistics for a sport: all games and ranking games side by side (normal derived), their pairs, the columns the sport's schema names, the "as of" time, and their games history newest first (paged), each with its ranking badge. Where it lives (a profile section or its own page) is decided at pickup with the owner. The group's member statistics screen shares the table component and arrives in CLIENT-SESSION-42. Statistics appear up to 24 hours after a session ends, so the screen says so when a recent session is missing. en/vi.

**Out of scope:** other players' statistics (SESSION-74, CLIENT-SESSION-55), head-to-head, seasons.

**Contract built by SESSION-73 (2026-11-24; the exact shapes are section 9 of `documentation/md/STATISTICS_JSONB_REFERENCE.md`).** `GET /api/stats/me?sportId=` and `GET /api/stats/me/games?sportId=&cursor=&size=`. What the screen must do with them:
- **Columns come from the response** (`columns`, in order: the sport's `record.scoreboard.columns`, a plain list of catalog keys, empty while the sport's statistics switch is off); every `values` map is keyed by those keys and a value can be `null` (show a dash). The **label of a column is the client's**, keyed by `key` in en and vi (`games`, `wins`, `losses`, `winRate`, `winDiff`, `scoreFor`, `scoreAgainst`, `scoreDiff`: the catalog, the same list as `record-ui-v1.json`; there are no custom metrics, so a key you have no label for is not expected). A player with no counted game has `null` values (show a dash), not zeros. The scope `REGION` / `COUNTRY` and the game `outcome` (`WIN`, `LOSS`, `DRAW`) are mirrored values that need en/vi labels (I18N-5).
- **Totals are three maps**: `all`, `ranked` and `normal` (all minus ranked; derived columns are computed on the difference). A `MAX`/`MIN` metric is `null` in `normal`.
- **A sport has one grouping**, so a response has either `partners` (badminton: one teammate each) or `pairs` (football: a team's players, the asking player included), never both, and neither for a sport with no `groupBy`. Each is **one page, most played first** (`page` from 0 and `size` 1 to 50, default 20, on `GET /api/stats/me`); **`pairsTotal` / `partnersTotal` say how many exist**, so page until the list reaches the total.
- **Places** (`scopes`) carry `countryId` and `regionId` only: resolve the names from `/api/reference` in the app's language.
- **History paging**: send the previous page's `nextCursor` as `cursor` (a record id, not an offset); stop when it is `null`. A page can hold fewer than `size` games. `outcome` is `null` when the sport's schema no longer reads the record. `ranking` is the badge.
- **`asOf`** is when the player's numbers were last updated, `null` for a player with no counted game: show the "up to 24 hours after a session ends" note then. No sport schema or a missing sport is `404 SPORT_NOT_FOUND`.

**Tests:** Vitest and a scoped e2e.

## Chain update 2026-11-28 (UI chain CLIENT-SESSION-63)
**Chain position 6.** Depends on CLIENT-SESSION-61 (the catalog mirror, built first) and CLIENT-SESSION-64 (the design). **Placement decided: a section of the Profile page** ("My statistics"), with the region and country boards reached from it (CLIENT-SESSION-42). This ticket builds the **shared statistics table component** (all, ranking and normal side by side, pairs or partners, a dash for a null value, the sport's columns by key) that the group's Members segment (CLIENT-SESSION-65) and the season statistics (CLIENT-SESSION-68) reuse unchanged; the Vitest for the pair or partner table hiding the single-only `sessions` column moved here from CLIENT-SESSION-61. Next in the chain: CLIENT-SESSION-65.

## Delta 2026-11-29 (from CLIENT-SESSION-61, done)
Build the columns with `columnsFor(columns, 'player' | 'combo')` and label them with `statColumnLabel(key)` from `shared/lib/statsCatalog.ts`: a pair, partner or team row (the `pairs` and `partners` lists, the PARTNER board) never shows the single-only `sessions` stat, and the label is "Sessions" / "Số buổi". The test that a pair or partner table hides the `sessions` column lives in this ticket (the first table).

## Decisions at the pickup (owner, 2026-11-30)
- **Which sport:** each of the user's sport profiles shows **its own** statistics: the "My statistics" section follows the Profile page's active sport pill (`useProfileActiveSport`), so switching the pill switches the numbers; no second sport selector.
- **Board links:** the links to the region and country boards (CLIENT-SESSION-42) are drawn as **disabled placeholders** now, so the layout is final; CLIENT-SESSION-42 enables them.
- **Paging:** a **"Load more" button** on each list: the games history (by `nextCursor`) and the pairs or partners (by page, until `pairsTotal` / `partnersTotal`).
- Branch (owner, 2026-11-30): built on `feature/sport-19-admin-statistics-switch`, which already carries CLIENT-SESSION-61, 54 and SERVER SESSION-88.

## Summary (closed 2026-11-30)

**The approved plan, restated.** A **Statistics** tab on the Profile page (a fourth tab, between Memories and Settings, owner's choice A) that follows the page's sport pill, so each sport profile shows its own numbers. Types typed against the SESSION-73 DTOs; two `useInfiniteQuery` hooks (`useMyStatistics` by page number, `useMyGames` by cursor); a shared statistics table; the profile cards; en and vi; the tab is self-contained (no Zustand change). Owner decisions at pickup: each sport profile shows its own statistics, **disabled "View board" placeholders** (CLIENT-SESSION-42 enables them), a **Load more** button on each list.

**What was built.**
- Types `src/shared/types/statistics.ts`; `src/shared/lib/statsFormat.ts` (a missing value is an en dash, never a zero; a `winRate` ratio is a percentage; the differences are signed; dates).
- Hooks in `features/profile/statistics/`: `useMyStatistics(sportId)` (the totals, columns, places and `asOf` from the first page, the one filled list of pairs or partners concatenated until `pairsTotal` / `partnersTotal`, an empty page ends it) and `useMyGames(sportId)` (the cursor chain; the end is a null cursor, never a short page).
- **The shared statistics table** `src/shared/components/stats/` (`StatsTable`, `StatsPlayers`, `StatValue`): the sport's columns by key through `columnsFor` and `statColumnLabel` (CLIENT-SESSION-61), **a card per row below 640px of its own width and a table from 640px** (a container query), a combo row never shows the single-only `sessions` stat. CLIENT-SESSION-65 and 68 reuse it unchanged.
- Profile components `features/profile/statistics/components/`: `StatisticsTab` (states: loading, error with retry, statistics off, no counted game, filled), `TotalsTable` (All / Ranking / Normal), `PlacesCard` (names from `useCountries` and `useRegions`: the country by `Intl.DisplayNames`, the region's English name or, in Vietnamese, its native name; disabled board links), `StatsGroupList` (Pairs or Partners, "n of total", Load more), `GamesHistory` (outcome word and icon, Ranking badge, title fallback, teams and scores, Load more), `LoadMoreButton`.
- The tab: `ProfileTabs` gets `statistics` (bar-chart icon), `ProfilePage` renders it. New `statistics` i18n namespace (en, vi) registered in `app/i18n.ts`; the tab label in `profilePage`.
- MSW `e2e/mocks/handlers/stats.ts` (Badminton: 25 partners, two places, 45 games; every other sport: statistics off), the e2e flow `profile-statistics.spec.ts`, the visual spec `app-profile-statistics.spec.ts`, stories for the table, totals, group list, places and history.

**Divergences from the approved plan, said plainly.**
1. The card's own sport pills of the design are dropped (the Profile pill drives the tab); the design file was not edited. Disabled board links and Load more on the partners were added beyond the design, as the owner asked.
2. **Not in the plan, found at Phase 5:** the owner's earlier Vietnamese edits (`tham gia` for `người tham gia`) were still pinned by two tests in `src/shared` (`SessionCardI18n.test.tsx`, `sessionLibsI18n.test.ts`); updated to the owner's wording. The empty-history line had to use `EmptyHint` (`emptyHintGuard.test.ts`).
3. No story for `StatisticsTab` itself (it reads its data through hooks and the active-sport store; its states are covered by Vitest and the e2e flow).

**Consumer census.** New code only; nothing existing changed shape. Updated: `ProfileTabs` (`ProfileTabKey` gains `'statistics'`; its test and `ProfilePage`), `app/i18n.ts` and `i18n.test.ts` (the namespace), the e2e mock registry. Compatible as-is: `useProfileActiveSport`, `sportIdForKey`, `statsCatalog`.

**Tests run (scoped, the owner's rule).** Vitest in two groups: `src/features/profile`, `src/shared`, `src/app`, `src/locales` (168 files, 1,482 tests) and `src/features/session`, `notifications`, `groups`, `friends`, `home-feed`, `feed` (172 files, 2,047 tests), all green; `tsc -b` and `eslint src e2e` clean. New tests: `statsFormat`, `StatsTable`, `useMyStatistics`, `useMyGames`, `GamesHistory`, `PlacesCard`, `StatisticsTab` (11), the updated `ProfileTabs` test. **E2E:** the `e2e` project, one worker: `profile-statistics.spec.ts` (new), `profile-journey.spec.ts` (2) and `complete-profile.spec.ts` (5): 8 passed. **Mutation check:** 16 mutants (formats, both paging rules, the combo columns, the badge and outcome, the disabled links, the off and no-game states, the sport asked); 13 killed, 2 are equivalent (the server fills exactly one of pairs and partners, so their order does not matter; a null check that duplicates another) and the third, a gap (nothing pinned that a sport with statistics off shows no places or partners), got two tests and is now killed.

**E2E line:** `e2e` project, 3 profile spec files, 8 passed, none failed. **Visual-regression expectation:** baselines `profile-posts-*`, `profile-memories-*` and `profile-settings-*` at 375, 768 and 1280 (9 files) change (the rail has a fourth tab); the three new `profile-statistics-*` files are added; every other baseline must come back byte-identical. Recorded in `BASELINE-UPDATE-1`. Visual regression was not run here.

**Not run, said plainly:** the full Vitest and Playwright suites, the visual-regression project, Storybook itself (the stories only compile and lint), a keyboard and screen-reader pass, and a check against the real backend (the running server answers 401 to every unauthenticated stats route, and this session cannot sign in through Keycloak; the shapes follow the DTOs and SESSION-73's integration test, not a live call).
