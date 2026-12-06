# FEED-13 · Posts with no sport and the sport pill

**Status:** `TODO`
**Type:** Enhancement (to be scoped by the owner)
**Depends on:** none; FEED-16 depends on this (CLIENT-SESSION-42 removed the "All" sport pill and keeps no-sport posts visible on Home Feed)
**Filed:** 2026-12-01, a stub filed at the pickup of CLIENT-SESSION-42: removing the "All" pill from Home Feed and Groups would have hidden every personal post (they carry no sport; FEED-3's "Tag sport" is still inert). The owner chose to keep no-sport posts visible under every sport pill on Home Feed for now (`Feed`'s `showSportless`) and asked for this ticket to look at posts again. **Requirements: the owner fills them in later.**

## To check (from the pickup, not decisions)
- Personal posts (`USER_FEED`) have `sportId: null`; today they show on Home Feed under every sport pill, and not at all on the Profile Posts tab for a specific sport.
- Whether a post should be taggable with a sport (FEED-3's inert "Tag sport"), and what the sport pill should then filter.
- Whether the Groups page and the Profile Posts tab need the same rule.

**Out of scope:** everything not listed by the owner.

## Requirements (owner, 2026-12-06, `/feature` "feed region and country")
- The composer sets a sport on a personal post: pre-filled from the Home sport pill, clearable, and optional. The sport must be one the author has an active profile for (checked by post-impl B9).
- A post with no sport reaches only its author and the author's friends; it is never a community post.
- The sport pill filters on the server (`sportId`, FEED-15); a post with no sport stays visible under every pill.
- Taken by the chain FEED-14, FEED-15, FEED-13, FEED-16; still to check from the list above: the Groups page and the Profile Posts tab.
