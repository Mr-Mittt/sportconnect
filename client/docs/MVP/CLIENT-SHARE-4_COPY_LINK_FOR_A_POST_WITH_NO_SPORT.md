# CLIENT-SHARE-4 · No copy-link for a post nobody but friends can open

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** post-impl A21 (done 2026-12-25)
**Filed:** 2026-12-25, from the consumer census of A21. A `USER_FEED` post with no sport is now readable only by its author and the author's friends, so the copy-link action (CLIENT-SHARE-2) on such a post copies a link a stranger cannot open: they get a "not allowed" page instead of the post, and a chat app shows the generic YourSport card.

## What it does

A post with no sport (`PostResponse.sportId` is null, `postType` `USER_FEED`) no longer offers the public copy-link action on the post card (`PostCard`) and in the post window (`CommentSection`), because the link is not public. Open question for the pickup, to decide with the owner: hide the button, or keep it and show a short note that only friends can open the link (en and vi). The server answer for a stranger is `403 POST_FORBIDDEN` and the client's existing error page for that code stays as it is.

Posts with a sport, group posts, session announcements and the session and board links are unchanged.

**Out of scope:** any server change (A21 is done), the home feed (it already shows these posts only to the author and friends), a "friends-only" link flow.

**Tests:** a component test for the card and the post window (sportless: no button, or the note; with a sport: the button), en and vi strings if any text is added, the affected e2e specs (`post-deep-link.spec.ts` and the specs that render `PostCard`), and the baseline impact derived at pickup.
