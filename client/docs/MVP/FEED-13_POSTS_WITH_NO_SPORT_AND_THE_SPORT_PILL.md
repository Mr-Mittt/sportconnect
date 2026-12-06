# FEED-13 · Posts with no sport and the sport pill

**Status:** `DONE` (2026-12-06, with post-impl B9, one release)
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

## Implementation summary (2026-12-06)

Owner's direction (2026-12-06): the composer's **Location** and **Tag sport** buttons become chips; the location chip is also the Home feed's community selector.
- **Sport chip** (`PostSportPicker`): shows the current sport's own icon and name with a red cross that clears it; clicking lists the author's active sport profiles. Pre-filled from the Home pill; a choice stays until the post is sent. Empty it reads "Tag sport".
- **Location chip** (`CommunityPicker`, `shared/components`): "{country}-{region}" (or the country alone) with a red cross; empty it reads "Location". Clicking lists the regions of the profile's country, led by two defaults (the country, and "{country}-{region}" of the profile when it has a region); the country cannot be changed there (owner: rare, accepted trade-off). A profile with no country lists the countries first, then their regions. In the composer it defaults to the author's profile country and region, and it is disabled while the post has no sport (the server refuses a target on a sportless post). The target is sent only with a sport.
- **Home feed**: no selector (owner, 2026-12-06, removed with its label): the feed asks for the community of the reader's profile country and region (`useHomeCommunity`), part of the query key. With only a country the server shows the country-wide posts; a region adds that region. A profile with no country gets no community posts.
- **Group composer**: Location and Tag sport are removed (`showSportAndLocation={false}`), since a group post has neither.
- **Profile Posts tab** composer: the same chips (`usePostComposerTarget`, shared with Home), pre-filled with the profile's sport pill. The Groups "All" view has no composer of its own.
- Group post and profile feed *loading* by cursor is filed as post-impl B10 and FEED-17.
- Tests: Vitest for both pickers, the composer, `usePostComposerTarget`, `usePersonalFeed`, the picker options; e2e `post-community.spec.ts` (request bodies and feed query strings read off the wire). Visual baselines listed in `BASELINE-UPDATE-2`. Census row added in `I18N_READINESS.md`.
