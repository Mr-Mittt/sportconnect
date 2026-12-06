# FEED-16 · Aim a post at a community and choose the community feed

**Status:** `TODO`
**Type:** New Feature
**Depends on:** `FEED-15`, `FEED-13` (a sport on the post); post-impl `B9` (same release, after its review gate)
**Filed:** 2026-12-06, owner, `/feature` "feed region and country".

## What it does

- **Composer:** the country and region of the post, pre-filled from the author's profile, changeable and clearable (a region needs its country). It is disabled until the post has a sport (FEED-13: the sport comes from the sport pill, clearable). Sent as `targetCountryId` / `targetRegionId`. Reuse the existing country and region selects (the profile and group forms).
- **Home Feed:** a community selector, default from the reader's profile country and region, switchable, kept in `homeFeedStore` (per page, as the other Home state). It sends `countryId` and `regionId` to the feed. A region view shows posts for the region plus the country-wide ones; a country view shows country-wide ones only. A reader with no country gets no community posts.
- Texts in en and vi (labels, "no sport yet" hint, error codes of B9 in `errors:codes`); I18N-4 census row for the composer.

**Out of scope:** editing the target of a posted post, community pages, groups.

**Tests:** Vitest for the composer and selector; an e2e step in the feed journey; visual baselines are listed in the open baseline ticket.
