# CLIENT-SESSION-68 · The season's statistics and leaderboard, with the rank each subject started from

**Status:** `TODO`
**Type:** Feature · **Depends on:** CLIENT-SESSION-43 (the season screens), CLIENT-SESSION-42 (the board component), CLIENT-SESSION-41 and 65 (the statistics table), CLIENT-SESSION-64 (the design); server: SESSION-55 (done)
**Filed:** 2026-11-28, UI chain CLIENT-SESSION-63. Extracted from CLIENT-SESSION-43; the contract is its Delta of 2026-11-28 (slices 2 and 3).

In the season detail: the season's **members' statistics** (`GET .../seasons/{id}/stats` and `.../stats/members/{userId}`, the same shapes as the group's, through the season's own stat list; the table of CLIENT-SESSION-41 and the list and detail of 65) and the season's **leaderboard** (`GET .../seasons/{id}/leaderboard?kind=&cursor=&size=`, the board of CLIENT-SESSION-42, no new board component). The one new thing on the board is **`initRank`**: for a season created with "start from the group's ranks" it is the rank the player or pair had on the group's board when the season started, shown with the season rank and the change since the last build as the design (CLIENT-SESSION-64) draws it; `null` shows nothing. An owner or admin can **build the board now** (`POST .../seasons/{id}/leaderboard/refresh`, one-hour cooldown, the same countdown as the group's: 429 `SESSION_RANKING_COOLDOWN`, 409 `SESSION_RANKING_IN_PROGRESS`). The board is built nightly and once right after a finalise; a season that has counted nothing answers an empty board, not an error. **The numbers trail a session's end by the 24-hour guard until the season is finalised** (the screen says so; the owner's "Finalise now" is CLIENT-SESSION-67).

**Out of scope:** links and finalise (67), the thread (69), the KPI and recap (70), a season's rule editor.

**Tests:** hooks for the three reads, the `initRank` rendering with stories (inherits, does not inherit, subject not on the group's board), MSW, Vitest, a scoped e2e, en and vi, I18N-4 rows. Baselines in `BASELINE-UPDATE-1`.

## Delta 2026-11-29 (owner, at the design of CLIENT-SESSION-64): where `initRank` is shown
`initRank` is used **only on a `FINALISED` season's board**, and **only for a subject that has both an `initRank` and a season rank**: the movement (arrow and number) next to the rank is then the move **since the season started** (`initRank` minus the final rank), and the card or row also shows "Started: #N" (a "Started" column on a table). On an `ONGOING` or `COMPLETED` season the arrow is the move since the last build (`prevRank`), as on the group's board. A season that did not inherit, or a subject with no `initRank`, shows no season move. Drawn in `design-reference-season.html`.
