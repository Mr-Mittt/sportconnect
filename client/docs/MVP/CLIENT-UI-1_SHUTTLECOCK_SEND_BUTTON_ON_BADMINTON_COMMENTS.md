# CLIENT-UI-1 · Comment send button is a shuttlecock on a badminton post

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** none (client only; no server change)
**Filed:** 2026-12-22, owner request: "the send button now is arrow, I want a shuttlecock when the active sport is badminton, the rest keep the current". Scope narrowed the same day by the owner to comments, with the sport taken from the post's own sport id.

## What it does

The send button of a **comment** shows a shuttlecock instead of the current send icon when the thing being commented on is a badminton one; every other sport, and a post with no sport id, keeps the current icon (`IconSend`). The sport comes from the item's own `sportId` (a post's `Post.sportId`, which is nullable; a session's `sportId`), turned into a sport key with the existing `sportKeyForId()` / `useSportCatalog()` (the A12 precedent), not from the page's active sport pill. The three send buttons in scope: the new-comment box (`CommentSection`), the reply box inside a comment (`CommentItem`) and the session comment box (`SessionCommentComposer`).

Tabler has no shuttlecock, so a **custom outline SVG** is drawn in Tabler's style (24px grid, 2px stroke, `currentColor`, `aria-hidden`) as one shared component, used through one small hook or helper that maps a sport id to the send icon, so a sport added later is a one-line change. This is a recorded exception to the single-icon-set rule of `client/CLAUDE.md` (owner's request); the exception is one icon, not a second set.

The button keeps its "Send" accessible name and every behaviour. While the sport catalogue has not loaded, or the sport id is missing or unknown, the current icon shows (no flicker).

## Decisions (owner, 2026-12-22)

- Comments only: the new-comment box, the reply box and the session comment box. **Not** chat (group chat, friend chat): no sport id can determine its sport, so it keeps the arrow. Not text buttons ("Post", "Save", "Create") either.
- The sport is the item's own `sportId`, never the page's sport pill. No sport id means the current icon.
- Badminton only; every other sport keeps the current icon.

## To confirm at pickup

- The shuttlecock drawing (the owner may supply the asset instead of the custom SVG).
- Whether a group post (its `sportId` is the group's) and a profile or public post page (`PublicPostPage`, `PostsTab`) are covered: they use the same `CommentSection`, so they get it through the same prop, as long as the post carries its sport id.

**Out of scope:** chat send buttons, other icons by sport, an icon set for the other sports, any server change, any new text (the accessible name does not change).

**Tests:** Vitest for the helper (badminton, another sport, null id, unknown id, catalogue not loaded), for the three buttons (shuttlecock on a badminton item, current icon otherwise) and for the icon's `aria-hidden`; stories for the two states of the comment box; mutation check per rule. Affected e2e specs per the grep of the comment components, one worker. Visual regression is not run here: the comment and session-comment baselines of a badminton item are listed in the open baseline ticket (`BASELINE-UPDATE-9`) at pickup. No notification use case, no enum, no new text.
