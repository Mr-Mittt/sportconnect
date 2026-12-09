# CLIENT-SESSION-78 · Render the session announcement post in the Home feed and open the session on click

**Status:** `TODO`
**Type:** New Feature
**Depends on:** SESSION-100
**Filed:** 2026-12-09, split off SESSION-100: the server adds a new `postType` and the client mirrors it by hand (CLIENT-NOTIF-4).

Add the new post type to the client's mirrored `PostType`, render it in the Home feed as an announcement card (the content follows what SESSION-100 decides to send; en/vi texts), with no edit, delete or comment menu a normal post has, and open the session detail on click. A deleted or unavailable session shows the existing "not available" state.

**Out of scope:** the server rule (SESSION-100); a share card for it.

**Tests:** Vitest card test, a Playwright flow with an MSW mock (click opens the session), en/vi texts.

## What the server now sends (SESSION-100 done, 2026-12-09)

A post with `postType` `SESSION_ANNOUNCEMENT` (add it to the client's mirrored `PostType`), `systemCode` `SESSION_ANNOUNCED` and `systemParams` `{ sessionId, title }` (strings, baked in at write time); `userId` and the author fields are the host; `sportId` is the session's sport; `content` is the English fallback ("New session: {title}"). It reaches the Home feed only through the community branch (the request carries `countryId` or `regionId`). It is never editable or deletable (the server answers 400 `POST_TYPE_NOT_EDITABLE` and `POST_TYPE_NOT_DELETABLE`), carries no comments or likes UI, and the session it points to can be cancelled or finished by the time it is clicked: show the session's current status. Until this ticket ships, a client without the type renders it as a plain post with the English `content`; the server release notes say to release the two together or accept that.
