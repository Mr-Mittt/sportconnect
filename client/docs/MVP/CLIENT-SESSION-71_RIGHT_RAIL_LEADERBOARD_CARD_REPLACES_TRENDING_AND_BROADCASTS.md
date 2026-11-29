# CLIENT-SESSION-71 · The right rail shows a leaderboard card instead of Trending and Group broadcasts

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** CLIENT-SESSION-42 (the board and the region board reads), CLIENT-SESSION-64 (the card's design)
**Filed:** 2026-11-29, UI chain CLIENT-SESSION-63 (owner request at the pickup of CLIENT-SESSION-64). Chain position 17, after 42.

The rail of `HomeFeedPage`, `GroupsPage`, `FriendsPage` and `ProfilePage` is Upcoming, then Trending hashtags, then Group broadcasts. **Replace the last two with one leaderboard card** (name and rank), as CLIENT-SESSION-64 draws it. Which board (owner, 2026-11-29): **the group's board when the page is inside a group** (the Groups page with a group selected), **otherwise the active sport's board for my region** (falling back to the country board when I have no region). **Top 10 rows plus my row** (pinned below a divider when I am outside the ten), my row highlighted, rank change as the board draws it, an empty state, a "See all" link to the full board (CLIENT-SESSION-42's screens). Reuse the board's data hooks and row, no second board component.

**Removed:** the `TrendingHashtags` and `GroupBroadcasts` rail widgets, their stories and tests, and the hooks only they use (`useTrendingHashtags`, `useGroupBroadcasts` and the rail-only parts of `useHomeFeedData` / `useGroupsPageData`). **Kept:** hashtag links inside posts and the `HashtagPostsModal`; the broadcast toggle in group settings and whatever reads `useActiveBroadcasts` for it (census at pickup: grep every importer of the removed hooks and list each as updated or kept).

**Touched at pickup:** `e2e/flows/feed-groups-journey.spec.ts` step 7 (asserts both regions), the visual specs that render the rail (derive the baselines, record them in `BASELINE-UPDATE-1`), `client/docs/E2E_OVERVIEW.md`, en and vi copy, the `i18n.ts` comment that names the two components.

**Out of scope:** removing hashtags or broadcasts as features, a board picker in the card.

**Tests:** hook for the card's board choice (group, region, country fallback), the card's stories (filled, I am outside the ten, empty, loading, error), MSW, Vitest, the updated e2e step, en and vi. Baselines in `BASELINE-UPDATE-1`.
