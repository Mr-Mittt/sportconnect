# FEED-13 · Posts with no sport and the sport pill

**Status:** `TODO`
**Type:** Enhancement (to be scoped by the owner)
**Depends on:** none (CLIENT-SESSION-42 removed the "All" sport pill and keeps no-sport posts visible on Home Feed)
**Filed:** 2026-12-01, a stub filed at the pickup of CLIENT-SESSION-42: removing the "All" pill from Home Feed and Groups would have hidden every personal post (they carry no sport; FEED-3's "Tag sport" is still inert). The owner chose to keep no-sport posts visible under every sport pill on Home Feed for now (`Feed`'s `showSportless`) and asked for this ticket to look at posts again. **Requirements: the owner fills them in later.**

## To check (from the pickup, not decisions)
- Personal posts (`USER_FEED`) have `sportId: null`; today they show on Home Feed under every sport pill, and not at all on the Profile Posts tab for a specific sport.
- Whether a post should be taggable with a sport (FEED-3's inert "Tag sport"), and what the sport pill should then filter.
- Whether the Groups page and the Profile Posts tab need the same rule.

**Out of scope:** everything not listed by the owner.
