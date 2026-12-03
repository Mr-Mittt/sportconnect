# CLIENT-SESSION-71 · The right rail shows a leaderboard card instead of Trending and Group broadcasts

**Status:** `IN PROGRESS`
**Type:** Enhancement · **Depends on:** CLIENT-SESSION-42 (the board and the region board reads), CLIENT-SESSION-64 (the card's design)
**Filed:** 2026-11-29, UI chain CLIENT-SESSION-63 (owner request at the pickup of CLIENT-SESSION-64). Chain position 17, after 42.

The rail of `HomeFeedPage`, `GroupsPage`, `FriendsPage` and `ProfilePage` is Upcoming, then Trending hashtags, then Group broadcasts. **Replace the last two with one leaderboard card** (name and rank), as CLIENT-SESSION-64 draws it. Which board (owner, 2026-11-29): **the group's board when the page is inside a group** (the Groups page with a group selected), **otherwise the active sport's board for my region** (falling back to the country board when I have no region). **Top 10 rows plus my row** (pinned below a divider when I am outside the ten), my row highlighted, rank change as the board draws it, an empty state, a "See all" link to the full board (CLIENT-SESSION-42's screens). Reuse the board's data hooks and row, no second board component.

**Removed:** the `TrendingHashtags` and `GroupBroadcasts` rail widgets, their stories and tests, and the hooks only they use (`useTrendingHashtags`, `useGroupBroadcasts` and the rail-only parts of `useHomeFeedData` / `useGroupsPageData`). **Kept:** hashtag links inside posts and the `HashtagPostsModal`; the broadcast toggle in group settings and whatever reads `useActiveBroadcasts` for it (census at pickup: grep every importer of the removed hooks and list each as updated or kept).

**Touched at pickup:** `e2e/flows/feed-groups-journey.spec.ts` step 7 (asserts both regions), the visual specs that render the rail (derive the baselines, record them in `BASELINE-UPDATE-1`), `client/docs/E2E_OVERVIEW.md`, en and vi copy, the `i18n.ts` comment that names the two components.

**Out of scope:** removing hashtags or broadcasts as features, a board picker in the card.

**Tests:** hook for the card's board choice (group, region, country fallback), the card's stories (filled, I am outside the ten, empty, loading, error), MSW, Vitest, the updated e2e step, en and vi. Baselines in `BASELINE-UPDATE-1`.

## Delta 2026-12-03 (owner, at the verification of this ticket): the empty copy, and which board the card shows is the sport's choice
1. **Empty state copy.** "No ranking yet. Set up a ranked game and write your name on the board." (en; vi: "Chưa có xếp hạng. Hãy lập một ván xếp hạng và ghi tên bạn lên bảng."), one line, replacing "No ranking yet. It appears after the first ranking game." Applied.
2. **Which leaderboard the card shows is set in the sport's result schema, `record.leaderboard`** (next to `record.scoreboard` and `record.ranking`): `"SINGLE"` or `"PARTNER"`. **The fallback is SINGLE**: the key absent, a value the client does not know, or `"PARTNER"` on a sport whose `record.scoreboard.groupBy` has no `PARTNER` (no pair board exists to show). Read from `GET /api/sports/{sportId}/result-schema` (member-facing); the server stores the keys it does not read (`SportServiceImpl.replaceResultSchema` validates only what the server reads), so **no server change**; `documentation/md/RECORD_SCHEMA_CONTRACT.md` documents the key. Setting it for a real sport (for example badminton: `"leaderboard": "PARTNER"`) is an admin edit of that sport's schema, not a migration.
3. **One setting everywhere (owner, 2026-12-03).** The same key sets the pill (Single or Pairs) every board opens on: the rail card, the group's Leaderboard segment, the wider boards modal and the season's board; the pills still let a user switch. Fallback SINGLE as above. The card's subtitle does not change for Pairs (the rows show two names). While the sport's schema loads the boards wait for it (no Single flash before Pairs); a schema that fails to load is SINGLE.
