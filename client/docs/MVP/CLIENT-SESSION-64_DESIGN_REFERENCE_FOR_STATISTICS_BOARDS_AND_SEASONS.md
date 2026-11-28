# CLIENT-SESSION-64 · Design reference for the statistics, leaderboard and season screens

**Status:** `TODO`
**Type:** Design · **Depends on:** none (step 1 of the UI chain, CLIENT-SESSION-63)
**Filed:** 2026-11-28, owner decision in the UI chain: "a design step first" for the statistics, board and season screens.

The frozen `design-reference-*.html` files the visual-regression convention needs (`client/CLAUDE.md` § Testing), made once for the whole chain, from the design tokens only (no hard-coded colour), at 375, 768 and 1280 px, light theme as the other references, with the states each screen has. The build tickets (41, 65, 42, 66, 43, 67, 68, 69, 70) reference these files and are not started without them.

**The screens to draw (one reference file per row, in `client/design-reference/`):**
| File | What it shows | States |
|---|---|---|
| `design-reference-statistics.html` | the Profile "My statistics" section: all, ranking and normal side by side; pairs or partners; the history list with the ranking badge; the group's member list and member detail (the same table) | no statistics yet, 24-hour lag hint, a sport with statistics off, a stat with no value (dash), the `sessions` column |
| `design-reference-leaderboard.html` | a board: rank, the rank change from the last build (`prevRank`), the player or the pair, the sort columns, "my row", the "ranked at" time, the owner/admin Refresh button with the cooldown countdown; SINGLE and PARTNER; region and country boards | empty board, ties (1, 1, 3), a new entry, a long list with "load more", the viewer outside the page |
| `design-reference-group-statistics-tab.html` | the group's Statistics tab and its segments (Members, Leaderboard, Seasons), the switch-off empty state with the owner's "turn on" action | statistics off, on and empty, on and filled |
| `design-reference-season.html` | the season list (status chip, dates, mode), the create and edit form (dates, AUTO or MANUAL, inherit the group's ranks, the pre-filled stat list and rule with the "from the group" tip), the season detail header, the MANUAL links picker, the finalise action with the early-finalise warning, the board with the rank change and **the rank the season started from (`initRank`)** next to it, the KPI progress and the recap (drawn now, built later) | each status (SCHEDULED, ONGOING, COMPLETED, FINALISED, CANCELLED), an empty season, a season that inherits and one that does not |

**Questions the design settles (the build tickets must not re-decide them):** how the rank change and `initRank` are shown together without colour being the only signal; how a pair row differs from a single row; how the sport's columns are labelled when they are many on a phone; what a "dash" is; where the lag hint sits.

**Out of scope:** the head-to-head screen and the shareable cards (their own tickets).

**Tests:** the references render in the `visual-regression` project's reference pass (no component exists yet to diff against); an a11y check of each file (contrast of every token pair used, colour never the only state signal). The owner approves the four files before any build ticket of the chain starts.
