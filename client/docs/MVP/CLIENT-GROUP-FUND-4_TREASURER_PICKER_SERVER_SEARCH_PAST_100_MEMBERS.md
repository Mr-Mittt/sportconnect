# CLIENT-GROUP-FUND-4 · Treasurer picker: search members on the server when a group can hold more than 100

**Status:** `TODO`
**Type:** Improvement
**Depends on:** CLIENT-GROUP-FUND-1; only needed once something can raise a group's type above STANDARD (today every group is DEFAULT, 50 members; PREMIUM is 500)
**Filed:** 2026-12-11, from the CLIENT-GROUP-FUND-1 pickup (owner decision: search on the client over the loaded list now).

The Treasurer picker of the Settings fund section filters the members of `useGroupMembers`, one page of `size=100`, on the client. A group with more than 100 members would not list everyone. When group types become changeable (or any group can pass 100 members), switch the picker to the server's `GET /api/groups/{groupId}/members/search?q=&size=` (B23: id, full name, avatar, ceiling 20), debounced, and keep the split by role only if the server returns it (it does not today: ask for a role field first, or drop the split for the search result).

**Out of scope:** changing the Members tab's own 100-row cap (GRP-3 open decision #2).

**Tests:** Vitest for the debounced search and the empty and error states; update the picker's stories.
