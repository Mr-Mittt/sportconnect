# FRIEND-4 · User info card on every user name

**Status:** `DONE` (2026-12-21)
**Type:** New Feature · **Depends on:** U36 (user module)
**Filed:** 2026-12-21, owner request: wherever a user's name shows, it should open a small profile card with friend actions.

A shared `<UserName>` component replaces the plain name text wherever a user is shown: post author and @tags, comment and reply authors, session thread, players and participants, group members, leaderboard, friends and statistics rows, and the @mention chips inside post and comment text. It renders a link-styled name. Hovering it for 1 second or clicking it opens a small popover at the pointer (a click opens it at once and does not navigate; a tap opens it on touch devices).

The card shows the cover, avatar, full name, @username, bio and sport pills (all from `UserInfoResponse` via the existing `useUserInfo`) and one action area driven by U36's relationship: NONE → "Add friend"; PENDING_SENT → "Cancel request"; PENDING_RECEIVED → "Accept" and "Decline"; FRIENDS → "Chat" (opens the existing 1:1 chat, as on /friends). The actions reuse the existing friend hooks (send, accept, decline, cancel) and invalidate the relationship and friends caches, so FRIEND-3's "chat not ready after accept" case is covered here.

The caller's own name opens the card with no actions. A deactivated user's card shows the real name and no actions (display rule); a deactivated caller cannot reach it (the access gate). Errors use the existing `friendErrors` coded copy.

Localization: all new copy in en and vi in the same ticket. Keyboard: the name is focusable, Enter/Space opens the card, Escape closes it; the card has an accessible name.

**Scope changes at pickup (2026-12-21, owner):** (1) the actor name inside a notification sentence is **removed** from this ticket: the sentence is one translated string with the name embedded, so linking it means splitting every notification copy in en and vi; filed as **FRIEND-5**. @mention chips are **added** (they are already separate elements). (2) The card replaces a name's existing navigation or selection everywhere: where a name used to open the profile panel or select a row, it now opens the card (the row, not the name, keeps its own action). (3) All surfaces are adopted in this ticket through one shared `UserName` (about 40 files render a name today); the owner reviews the UI before the wide test run.

(4) The hover delay is **1 second** (filed as 3 seconds; owner, 2026-12-21, after trying it). (5) At most one card is open at a time (opening another closes it), and scrolling the page or any panel closes it (owner, 2026-12-21).

**Out of scope:** notification sentences (FRIEND-5), a public profile page or "View profile" link, unfriend/block from the card, prefetching the relationship before the card opens, backend changes (U36).

**Tests:** Vitest per relationship state and per action (each fails without the feature); open by 1 s hover, by click and by keyboard; MSW handler for the relationship endpoint; Playwright for one surface (post author → send request); a Storybook story per state; an I18N-4 census row only if a form shows a raw server error.

## Implementation summary (2026-12-21)

**Built.** `UserName` (`shared/components/UserName.tsx`) is a button that opens a Radix popover anchored at the pointer (`virtualRef`); below `md` it is centered across the viewport (`align="center"`, anchor x = viewport centre). Opens on click or tap, on keyboard Enter/Space (anchored to the name), and by mouse hover after 1 second (`pointerType === 'mouse'` only). One card at a time (`app/userCardStore.ts`, Zustand); any scroll outside the card closes it. `UserInfoCardContainer` mounts only while open (`useUserInfo` + `useUserRelationship`, key `friendKeys.relationship`) and wires the four friend mutations; Chat sets `friendsPageStore.selectedPersonId` and navigates to `/friends`. `UserInfoCard` is presentational: cover, avatar with name and @username beside it, bio, icon-only sport icons on the left and the actions on the right (icon only below `md`). Signed out, no id or a removed account: plain text, so public shared pages are unchanged. `MentionChip` is a `UserName` when signed in.

**Adopted sites.** Post author and comment header (`PostCard`, `CommentSection`), `CommentItem`, `SessionAnnouncementCard`, `SessionDetailModal` (roster chips, attendee rows), `GroupMembersTab` (members and admins), `StatsPlayers` (not `MembersList`), `BoardPlayers`, `GamesHistory`, `RecordCard`, `ResultScoreboard`, and rendered mentions in `PostText` / `MentionText`. **Left plain on purpose:** selectable pickers, the Friends page's own rail and header, the own-profile header, admin import panels, the group approval queue and invitation rows, the statistics members table (the row is already a button), notification sentences (FRIEND-5).

**Delta.** The client cannot tell a deactivated user from a stranger (U36 reports `NONE` for both), so a deactivated user's card offers "Add friend" and pressing it shows the existing not-found toast. The ticket text said "no actions"; this needs a server signal and is not done here.

**Tests.** Vitest: `UserName.test.tsx` (18), `UserInfoCard.test.tsx` (10); the wide run over `src/shared`, `features/{friends,session,groups,leaderboard,profile,feed}` and `src/app`: 438 files, 4424 tests pass. Storybook: `UserInfoCard.stories.tsx` (8 states). Mutation checks (each killed by a test): 1 s hover delay, non-mouse hover, click bubbling, scroll close. **E2E:** new `e2e/flows/user-info-card.spec.ts` (2 tests: group members Add friend / Cancel request / one card / scroll, and a friend's Chat hand-off); `post-tags` and `session-thread-tags` now find a rendered chip as a `button`; with `friends-journey`, `group-members` and `session-results` the 17 specs pass. **Visual-regression expectation:** see BASELINE-UPDATE-9 (names are buttons with the same text styles; no pixel change is intended, any difference is a defect).

**Not run:** against the real backend with U36 (only the MSW mock), `client-visual`, the full e2e project (CI).
