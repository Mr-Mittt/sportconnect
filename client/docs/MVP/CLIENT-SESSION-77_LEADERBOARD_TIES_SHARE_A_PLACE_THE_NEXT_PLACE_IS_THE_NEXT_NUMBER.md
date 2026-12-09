# CLIENT-SESSION-77 · Leaderboards: after a tie the next place is the next number (1, 1, 2)

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** none
**Filed:** 2026-12-09, owner: on a board where two pairs (or two players) have the same statistics and share place 1, the third entry shows place 3 (its row position); it should show place 2.

## What it does

Today equal entries share a place and the next entry takes its row position: 1, 1, 3. This is the documented behaviour of `LeaderboardBoard.tsx` ("Equal entries share a rank (1, 1, 3)", CLIENT-SESSION-42). The owner wants the next place to follow the tied one: 1, 1, 2 (dense ranking). It applies to a single player and to a pair alike, on every board that shows `entry.rank` (`RankBadge`, `RankMedal`, the rail card and the season board).

The client renders the server's `entry.rank` as it is (`RankBadge`, `RankMedal`, `RankChange` with `prevRank`), so the number is assigned on the server (session module, leaderboard build). **Where the fix lives is not decided here**: the server assigns the dense `rank` (the client stays a plain renderer, `prevRank` and the movement arrows stay comparable), or the client derives it from the sort order and ties. Decide at pickup, and run the consumer census (every reader of `rank` and `prevRank`, stored history, the share-preview cards that name the top 3, the season "move since it started" arrow, the right-rail card) before changing it.

**To settle at pickup:** whether the medals (places 1 to 3, by `rank`) give the third entry in 1, 1, 2 a silver medal; whether every board changes (group, region, country, season, right rail) or only some; whether a rebuild is needed for stored boards.

**Out of scope:** how ties are detected (the existing rule stays); any change to the sort order or the columns.

**Tests:** a board with a tie at the top and one below it (single and pair) shows 1, 1, 2 and the right medals; the movement arrow still compares like with like.
