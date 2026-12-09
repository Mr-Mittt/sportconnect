# CLIENT-SESSION-78 · Render the session announcement post in the Home feed and open the session on click

**Status:** `TODO`
**Type:** New Feature
**Depends on:** SESSION-100
**Filed:** 2026-12-09, split off SESSION-100: the server adds a new `postType` and the client mirrors it by hand (CLIENT-NOTIF-4).

Add the new post type to the client's mirrored `PostType`, render it in the Home feed as an announcement card (the content follows what SESSION-100 decides to send; en/vi texts), with no edit, delete or comment menu a normal post has, and open the session detail on click. A deleted or unavailable session shows the existing "not available" state.

**Out of scope:** the server rule (SESSION-100); a share card for it.

**Tests:** Vitest card test, a Playwright flow with an MSW mock (click opens the session), en/vi texts.
