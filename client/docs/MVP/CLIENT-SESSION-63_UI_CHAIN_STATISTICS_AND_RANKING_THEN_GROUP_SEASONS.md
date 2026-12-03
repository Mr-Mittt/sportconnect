# CLIENT-SESSION-63 · UI chain: statistics and ranking first, then group seasons

**Status:** `CHAIN` (a tracker, not a pickup: `/workon` picks the member tickets below, in this order)
**Type:** Chain · **Depends on:** the server chain is done (SESSION-53, 54, 72, 73, 78, 82 to 84, B25, SESSION-55)
**Filed:** 2026-11-28, owner request after SESSION-55 merged: "prepare a UI chain ticket, start with statistic and ranking, and then group season". Placement, the design step, the splits and the position of the group-geo form were decided by the owner the same day (below).

The server side of statistics, rankings and seasons is built and merged; **no screen for any of it exists in `client/src` yet.** This chain turns the filed client tickets into one ordered build, fills the gaps between them, and splits the two that were too big (CLIENT-SESSION-42 and 43). Every ticket keeps its own contract notes (the endpoints, shapes and error codes); the shapes are all in `documentation/md/STATISTICS_JSONB_REFERENCE.md` (section 9 for the reads, section 12 for seasons).

## Decisions (owner, 2026-11-28)
1. **Placement.** The group page gets **one new "Statistics" tab** with segments **Members | Leaderboard | Seasons**. **"My statistics"** is a **section of the Profile page**. The **region and country boards** live on a Leaderboards page reachable from the Profile statistics section and from the group board's "wider boards" link (its exact route is decided in CLIENT-SESSION-42's pickup).
2. **A design step first** (CLIENT-SESSION-64): a design reference for the statistics table, the boards (rank, `prevRank` and `initRank` deltas), the season list and detail, in the same way as the other `design-reference-*.html`.
3. **CLIENT-SESSION-42 and 43 are split** into slices (below); the KPI and recap screens become their own ticket after SESSION-86.
4. **The group country and region form (CLIENT-GROUP-GEO-1) opens the season phase**: seasons use the group's timezone, so the form that sets it comes before the season screens.

## The chain, in build order
**Phase 1 · statistics and ranking**
| # | Ticket | What | Depends on (inside the chain) |
|---|---|---|---|
| 1 | CLIENT-SESSION-64 | Design reference: statistics, boards, seasons (**DONE 2026-11-29**, four files approved) | none |
| 2 | SPORT-19 | Admin: the sport's statistics switch (**DONE 2026-11-29**) | none |
| 3 | CLIENT-SESSION-60 | The group's statistics switch in the group settings (**DONE 2026-11-29**) | none |
| 4 | CLIENT-SESSION-61 | The stats catalog mirror (with `sessions`, single-only) (**DONE 2026-11-29**) | none (its old dependency on 41 is dropped) |
| 5 | CLIENT-SESSION-54 | Propose and confirm ranking games (**DONE 2026-11-30**; it also built CLIENT-SESSION-57) | none |
| 6 | CLIENT-SESSION-41 | My statistics and my games (Profile section) (**DONE 2026-11-30**: a Statistics tab; the shared `StatsTable` exists now) | 61, 64 |
| 7 | CLIENT-SESSION-65 | The group's Statistics tab: Members list and member detail (**DONE 2026-12-01**: `SegmentTabs`, `StatsEmptyState`, clickable `StatsTable` rows, the responsive tab bar) | 41, 60, 64 |
| 8 | CLIENT-SESSION-42 | Leaderboards: group, region, country, the refresh countdown (**DONE 2026-12-01**: `LeaderboardBoard`, `useLeaderboard`, the region/country modal; the "All" sport pill is gone; CLIENT-SESSION-72 filed for the admin rule screen) | 65, 64 |
| 9 | CLIENT-SESSION-62 | The group's own list of stats in the settings (moved before 66 by the owner, 2026-12-01: the ranking rule must use the stats the group collects) (**DONE 2026-12-01**: it also built the rule editor and the popup, and made every settings toggle a switch) | 61, 60 |
| 10 | CLIENT-SESSION-66 | The group's own ranking rule editor (after 62: its keys are the group's collected stats) (**DONE 2026-12-01, folded into CLIENT-SESSION-62**) | 42, 62 |

**Phase 2 · group seasons**
| # | Ticket | What | Depends on |
|---|---|---|---|
| 11 | CLIENT-GROUP-GEO-1 | Country and region on the group (**DONE 2026-12-02**: the create form also shows the sport) | none |
| 12 | CLIENT-SESSION-43 | Season management: list, create, edit, cancel, status, announcements (**DONE 2026-12-02**) | 11, 65, 64 |
| 13 | CLIENT-SESSION-67 | Season sessions and finalise: the season's Sessions section, the session footer's season area, the early-finalise warning (**DONE 2026-12-02**) | 43 |
| 14 | CLIENT-SESSION-68 | The season's statistics and leaderboard (`initRank`) (**DONE 2026-12-02**: the pills Statistics, Leaderboard, Sessions in the season detail) | 43, 42 |
| 15 | CLIENT-SESSION-69 | The season's thread: comments and likes | 43 |
| 16 | CLIENT-SESSION-70 | Season KPI progress and the season recap | 43, 68, **SESSION-86 (server, not built)** |
| 17 | CLIENT-SESSION-71 | The right rail shows a leaderboard card instead of Trending and Group broadcasts (added 2026-11-29, owner request at the pickup of 64; it only needs 42 and 64, so it can be built right after 42) (**DONE 2026-12-03**, with the sport's `record.leaderboard` choosing Single or Pairs) | 42, 64 |

**Not in the chain, after it:** CLIENT-SESSION-56 (head-to-head screen: needs SESSION-76 and SESSION-87 on the server), CLIENT-SESSION-48 (shareable cards), CLIENT-SESSION-55 (who can see my statistics: needs SESSION-74), CLIENT-SESSION-44 (point adjustments: needs SESSION-56).

## Rules for every ticket of the chain
- `client/CLAUDE.md` is the source of truth; every user-visible string gets en and vi in the same ticket; every new server error code gets its `errors:codes` entry and an I18N-4 census row; every hand-mirrored enum or value the server added gets its mirror (statuses, `PostType.SEASON_POST`, the `GROUP_SEASON_*`, `GROUP_STATISTICS_*` and `GROUP_STATS_CONFIG_CHANGED` system codes, `initRank`).
- The statistics **table component is built once** (in CLIENT-SESSION-41) and reused by the group (65) and season (68) screens; the **board component is built once** (CLIENT-SESSION-42) and reused by the season board (68). A later ticket that needs a change to them changes the shared component, never copies it.
- The server shapes are final; a mismatch found while building is a server ticket filed at once (not worked around).
- Each ticket's closing summary names the next ticket of the chain.

## Open decisions (settle at the pickup of the ticket named)
- **Where "wider boards" (region, country) route to**: CLIENT-SESSION-42.
- **Whether a season's stat list and ranking rule are editable on the create form or only shown** (the contract allows both): CLIENT-SESSION-43.
- **The 24-hour lag explanation** ("statistics appear up to a day after a session ends; a season trails by the same guard until it is finalised"): wording in CLIENT-SESSION-41 and 68.
