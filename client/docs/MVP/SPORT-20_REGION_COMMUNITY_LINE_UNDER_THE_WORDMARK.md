# SPORT-20 · Region community line under the wordmark

**Status:** `DONE` (2026-12-24)
**Type:** New Feature
**Depends on:** A26 (sport backlog), the `region-count` endpoint
**Filed:** 2026-12-24, client half of the same `/feature` session as A26.

## What
Under `BrandWordmark` in `TopBar` a small muted line shows `📍 Country – Region · N` (Tabler `IconMapPin`,
`aria-hidden`; the line ends "N players" (or the sport's own noun, Shuttlers for badminton), en/vi). N is the live count of profiles for the
active sport of the current page in the user's region; it refetches on every mount and sport change (`staleTime: 0`, no
polling).

- Region and country come from `useMyProfile` (`countryId`, `regionId`); localized names from the existing reference
  hooks (`useRegions` and its countries counterpart; confirm they are reusable at pickup).
- The active sport is handed to the shell through a tiny non-persisted Zustand store, `topBarSportStore
  { activeSportId | null }`, written by `SportSwitcher` in an effect and cleared on unmount. Each page still owns its
  own active sport (client CLAUDE.md, 2026-07-25): this store only publishes it to the shell, so a page with no sport
  selector shows no line.
- `useRegionCommunityCount(sportId, regionId)` wraps TanStack Query and returns `{ data, isLoading, isError }`.
- `TopBar` gets a small column wrapper (wordmark above the line); the sport slot and feedback button stay on the
  wordmark's row.

## Edge cases
No region → the whole line is hidden (no count, no prompt). Page without a sport selector, request error or loading →
hidden. A long Country–Region name truncates. Deactivated caller: the A25 gate refuses the request, so the line is simply
absent.

**Out of scope:** other regions' counts, a region picker, a per-sport breakdown, notifications, any change to how pages
keep their active sport.

**Tests:** Vitest for the component, hook and store; Storybook states (with count, no region, loading); MSW handler and
one scoped e2e check; en/vi strings with the ticket (no server error copy, no I18N-4 census row). The top bar grows
taller on small screens: list the affected baselines in `BASELINE-UPDATE-2`, do not regenerate them. Release note under
`## Unreleased` in `CLIENT.md` (needs the server with A26).

## Implementation summary (2026-12-24)

**Built as designed**, with two owner changes made while reviewing the UI: the line is **italic**, and the sport's noun
is **on the line itself** (not a tooltip), with no "in this region": `📍 Vietnam – Ho Chi Minh City · 128 players`,
badminton `· 128 shuttlers` (vi: `người chơi` / `lông thủ`).

- `SportSwitcher` mirrors its `active` sport into `src/app/topBarSportStore.ts` (non-persisted, cleared on unmount); each page
  still owns its own active sport. `TopBar` got an optional `regionLine` slot (a column under the wordmark); `AppShell` fills it
  with `RegionCommunityLineContainer`, so the admin layout shows none.
- `useRegionCommunityLine` combines the store, `useMyProfile` (country/region ids), `useSportCatalog` (key to id), `useCountries`
  and `useRegions` (names: `Intl.DisplayNames` by iso2, region `nativeName` in vi) and `useRegionCommunityCount`
  (`GET /sports/profiles/region-count`, `staleTime: 0`, no retry). One hide rule: it returns `null` on no region, no sport
  selector, loading or any error.
- The noun is an i18next `context` keyed by the **sport key** (`shell:topBar.regionCount_badminton_*`), falling back to
  `regionCount_*` ("players"); a new sport's noun is two locale entries, no code. Not keyed by sport id (ids differ per database).
- Mock server: `region-count` handler (128 / 57 / 9 per sport id in region 102), `inRegion` override for `GET /users/me`.

**Follow-up the same day (owner):** the TopBar search icon is removed (it had no handler anywhere: `onSearchClick` was never passed),
and the line's place depends on the width. From `md` it sits under the wordmark with the country (`📍 Vietnam – Hanoi · 128 players`); below
`md` it is its own second row under the whole bar (wordmark, sport dropdown, feedback, bell, account on the first row) and drops the
country (`📍 Hanoi · 128 players`). `TopBar` is now a two-column grid (the line in column 1 / row 2 from `md`, spanning both below `md`;
the right-hand controls span both rows from `md`). The vi bundle gained the `_one` keys the en/vi parity test requires. Also removed
the `shell:topBar.searchLabel` key.

**E2E:** affected specs `region-community-line` (2) and `smoke` (1): 3 passed; full e2e: CI. Vitest: regionCommunity, `TopBar`,
`SportSwitcher` and their importers (9 files, 128 tests) passed before the wording change, regionCommunity + `TopBar` (30) after.
**Not run:** the mutation check, the real server against this client, visual regression.

**Visual-regression expectation (updated):** the removed search icon moves every baseline that draws the TopBar (no visual spec seeds a region, so the line itself draws nothing). Executed in `BASELINE-UPDATE-9` (2026-12-24, `9b2a08e`): 66 files regenerated, 201 byte-identical, together with the release's other TopBar changes. Earlier text: no baseline was expected to change (the fixture user has no region, so the line renders
nothing); the only change for every baseline is a wrapper `div` around the wordmark that keeps its size and position. Recorded in
`BASELINE-UPDATE-2` as "none expected, check in the artifact". Visual regression was not run here.
