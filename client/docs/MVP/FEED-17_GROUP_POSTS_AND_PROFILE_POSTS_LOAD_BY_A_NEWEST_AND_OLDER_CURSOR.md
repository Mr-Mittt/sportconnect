# FEED-17 · Group posts and the profile Posts tab load by a newest/older cursor

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** `FEED-15` (the cursor hook shape), post-impl `B10` (same release)
**Server counterpart:** `post-impl` B10
**Filed:** 2026-12-06, owner, while building FEED-13 / FEED-16: "the group post load and profile feed loading need to be adapted as the home feed".

## What it does
- `useGroupFeed` and `useMyPosts` read their lists with `topId` / `bottomId` like `usePersonalFeed` (FEED-15): "load more" and the scroll sentinel send the largest and smallest loaded id, new posts come first, nothing repeated or skipped, ids as strings. The cache updaters (create, like, delete, comment) and their tests move to the cursor page shape; `getNextFeedCursor` is reused.
- The group page and the profile Posts tab keep their other behaviour (the profile tab's sport pill filter stays on the client unless B10 serves it).
- MSW handlers for the two endpoints answer the cursor shape; one e2e step per surface; Vitest for both hooks.

**Out of scope:** hashtag results and broadcasts (V1 C12).
