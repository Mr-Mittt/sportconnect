# FEED-16 · Aim a post at a community and choose the community feed

**Status:** `DONE` (2026-12-06, with post-impl B9, one release)
**Type:** New Feature
**Depends on:** `FEED-15`, `FEED-13` (a sport on the post); post-impl `B9` (same release, after its review gate)
**Filed:** 2026-12-06, owner, `/feature` "feed region and country".

## What it does

- **Composer:** the country and region of the post, pre-filled from the author's profile, changeable and clearable (a region needs its country). It is disabled until the post has a sport (FEED-13: the sport comes from the sport pill, clearable). Sent as `targetCountryId` / `targetRegionId`. Reuse the existing country and region selects (the profile and group forms).
- **Home Feed:** a community selector, default from the reader's profile country and region, switchable, kept in `homeFeedStore` (per page, as the other Home state). It sends `countryId` and `regionId` to the feed. A region view shows posts for the region plus the country-wide ones; a country view shows country-wide ones only. A reader with no country gets no community posts.
- Texts in en and vi (labels, "no sport yet" hint, error codes of B9 in `errors:codes`); I18N-4 census row for the composer.

**Out of scope:** editing the target of a posted post, community pages, groups.

**Tests:** Vitest for the composer and selector; an e2e step in the feed journey; visual baselines are listed in the open baseline ticket.

## Implementation summary (2026-12-06)

Owner's direction (2026-12-06): the composer's **Location** and **Tag sport** buttons become chips; the location chip is also the Home feed's community selector.
- **Sport chip** (`PostSportPicker`): shows the current sport's own icon and name with a red cross that clears it; clicking lists the author's active sport profiles. Pre-filled from the Home pill; a choice stays until the post is sent. Empty it reads "Tag sport".
- **Location chip** (`CommunityPicker`, `shared/components`): "{country}-{region}" (or the country alone) with a red cross; empty it reads "Location". Clicking lists the regions of the profile's country, led by two defaults (the country, and "{country}-{region}" of the profile when it has a region); the country cannot be changed there (owner: rare, accepted trade-off). A profile with no country lists the countries first, then their regions. In the composer it defaults to the author's profile country and region, and it is disabled while the post has no sport (the server refuses a target on a sportless post). The target is sent only with a sport.
- **Home feed**: no selector (owner, 2026-12-06, removed with its label): the feed asks for the community of the reader's profile country and region (`useHomeCommunity`), part of the query key. With only a country the server shows the country-wide posts; a region adds that region. A profile with no country gets no community posts.
- **Group composer**: Location and Tag sport are removed (`showSportAndLocation={false}`), since a group post has neither.
- **Profile Posts tab** composer: the same chips (`usePostComposerTarget`, shared with Home), pre-filled with the profile's sport pill. The Groups "All" view has no composer of its own.
- Group post and profile feed *loading* by cursor is filed as post-impl B10 and FEED-17.
- Tests: Vitest for both pickers, the composer, `usePostComposerTarget`, `usePersonalFeed`, the picker options; e2e `post-community.spec.ts` (request bodies and feed query strings read off the wire). Visual baselines listed in `BASELINE-UPDATE-2`. Census row added in `I18N_READINESS.md`.
