# CLIENT-GROUP-DISCOVERY-1 · "Groups you may want to join" in the Groups page's All groups state

**Status:** `TODO`
**Type:** New Feature
**Depends on:** `B26` (group-impl: the suggested public groups endpoint, `modules/social/group-impl/docs/BACKLOG_MVP.md`); hard-blocked on it, so build against its real DTO, not a guess.
**Filed:** 2026-12-04, the owner's request: on the Groups page, in the "All groups" state, show public groups the user may want to join, with their newest broadcast.

## What it does
`GroupDiscoveryPanel` (the "All groups" state, shown when no group is selected) gets a new section **"Groups you may want to join"** at the **very bottom**, after Invitations, your groups grid and Join requests (owner, 2026-12-04: not directly under the grid). It lists public groups the user is not in, as cards like the current group cards, each with the group's **newest active broadcast message** and an **"Ask to join"** button at the bottom right of the card.

- **Which groups:** the user's active sport pill is sent as `sportId` when the user has a sport profile; a user with no sport profile yet sends none and sees all public groups. The server (B26) excludes groups the user is in, has a pending request to or an invitation from, private and inactive groups.
- **Order and size:** as the server answers: groups with an active broadcast first (newest first), then the groups without one. **10 cards, then a "Load more"** (an infinite query whose pages are fetched on demand, not all at once).
- **The card:** the current group card (avatar, name, sport, member count) plus the broadcast text (clamped to a few lines, with its time), or nothing extra for a group without a broadcast. The button is "Ask to join".
- **Ask to join:** reuses the existing join flow (`useJoinGroup` / the join request of GRP-8). On success the button becomes a disabled "Request sent", the suggestions and the Join requests list are refreshed, and the group moves to the Join requests section. **Delta (2026-12-04, from B26's pickup):** joining is always a request: `createJoinRequest` takes the group name and creates a pending request for the owner or admin for any group, public or not, so "Ask to join" is exactly that call. B26 also leaves **full groups** out of the list (a full group refuses the request), so the client never shows a button that is certain to fail.
- **States:** loading (skeleton cards), empty (the **whole section is hidden**, like Invitations), a failed first load (a small inline retry inside the section, never the page), a failed "Load more" (inline retry under the list), a failed join (the existing inline error pattern, I18N-4 census).
- **Accessibility and locators:** the card's accessible name and its button must not contain the bare group name alone: use `Ask to join {groupName}` for the button and a card name that does not overlap the existing `Open {groupName}` cards (the bug that `GroupDiscoveryPanel` already documents: two controls matching one locator).

## Inputs and outputs
In: the active sport (optional), the page. Out: a page of `{ group fields, broadcast | null }` typed 1:1 from the B26 DTO; a join request on click.

## Checks folded in (filing time)
- **i18n:** every new string gets `en` and `vi` keys in this ticket (section title, button, "Request sent", empty/retry copy, the broadcast time); add the join action's row to the I18N-4 consumer census in `documentation/md/I18N_READINESS.md`.
- **Client-visible enum:** none new.
- **Notification:** none (asking to join already notifies the owners; nothing new here).
- **Account lifecycle:** a deactivated user cannot reach the page; nothing to add on the client.
- **Visual regression:** `groups-discovery-*` at 375, 768, 1280 draw the "All groups" state, so the new section will change them (or not, depending on whether the mock serves suggestions in that state): at pickup derive it from the final diff and add the row to `BASELINE-UPDATE-1`. Do not regenerate here.
- **Design reference first:** a new visual surface; add its section to a frozen design reference (`design-reference-group-feed.html` or a new file) before building, as the statistics chain did.
- **Tests when built:** Vitest for the hook (paging, the sport parameter present and absent, the 10 and Load more, hidden when empty), the card and the section states, stories for each state, an MSW handler for the endpoint, and an e2e spec for the flow (the section appears at the bottom, Load more, Ask to join moves the group to Join requests); update `client/docs/E2E_OVERVIEW.md`.

**Out of scope:** the recommendation logic (the server orders by newest broadcast), search inside the list, joining without a request, any change to the broadcast composer or to who can read a group's posts, a suggestions list anywhere else (Home, Discover).
