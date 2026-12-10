# CLIENT-SESSION-78 · Render the session announcement post in the Home feed and open the session on click

**Status:** `DONE` (2026-12-10)
**Type:** New Feature
**Depends on:** SESSION-100
**Filed:** 2026-12-09, split off SESSION-100: the server adds a new `postType` and the client mirrors it by hand (CLIENT-NOTIF-4).

Add the new post type to the client's mirrored `PostType`, render it in the Home feed as an announcement card (the content follows what SESSION-100 decides to send; en/vi texts), with no edit, delete or comment menu a normal post has, and open the session detail on click. A deleted or unavailable session shows the existing "not available" state.

**Out of scope:** the server rule (SESSION-100); a share card for it.

**Tests:** Vitest card test, a Playwright flow with an MSW mock (click opens the session), en/vi texts.

## What the server now sends (SESSION-100 done, 2026-12-09)

A post with `postType` `SESSION_ANNOUNCEMENT` (add it to the client's mirrored `PostType`), `systemCode` `SESSION_ANNOUNCED` and `systemParams` `{ sessionId, title }` (strings, baked in at write time); `userId` and the author fields are the host; `sportId` is the session's sport; `content` is the English fallback ("New session: {title}"). It reaches the Home feed only through the community branch (the request carries `countryId` or `regionId`). It is never editable or deletable (the server answers 400 `POST_TYPE_NOT_EDITABLE` and `POST_TYPE_NOT_DELETABLE`), carries no comments or likes UI, and the session it points to can be cancelled or finished by the time it is clicked: show the session's current status. Until this ticket ships, a client without the type renders it as a plain post with the English `content`; the server release notes say to release the two together or accept that.

## Scope decisions (owner, 2026-12-10, `/workon` Phase 1)

- **Card:** a separate `SessionAnnouncementCard` with the `PostCard` layout (avatar, host, time), without the options menu, like and comment; **the copy-link button stays**.
- **Title only:** the card shows the session's `title` from `systemParams`, nothing fetched. The location, time, slots and fee lines (owner's Vietnamese wording) are split off to CLIENT-SESSION-80, with the server batch read SESSION-102.
- **Owner follow-up (2026-12-10, after review):** the copy-link button sits right-aligned in the content row (beside the sentence, no footer row), and the card shows no sport icon or name (Home has no "All" pill, so the sport is always the active one; `SessionAnnouncementCard` has no `sport` prop).
- **Home only:** other feeds are not changed.
- **Status / unavailable:** a click opens `SessionDetailModal`, which shows the session's current status and the existing "not available" state.

## Implementation summary (2026-12-10)

**Design (approved):** a separate `SessionAnnouncementCard` in `src/shared/components/` with the `PostCard` header (no sport badge) and no options menu, like or comment; copy link kept, right-aligned in the content row; the sentence from `systemEntryText` (`enums:systemEntries.SESSION_ANNOUNCED`, en "New session: {{title}}", vi "Buổi chơi mới: {{title}}"); the body is one button (`sharedComponents:sessionAnnouncementCard.openSession`) that calls `onOpenSession(sessionId)`. `Feed` gets an optional `onOpenSession`; only Home passes it (`discoverModalData.onViewDetails`), so other feeds show the post as a plain `PostCard`. `PostType` mirrors `SESSION_ANNOUNCEMENT`. A post whose type is not the announcement, or whose `sessionId` is not a positive integer, stays a plain post.

**Built:** the card, its story and Vitest test (title, no menu/like/comment, copy link, click, fallback to `content`), the `Feed` branch tests, en/vi texts, the e2e mock override `sessionAnnouncement` (the shared 3-post feed fixture is untouched) and `e2e/flows/home-feed-session-announcement.spec.ts`; `E2E_OVERVIEW.md`, `PROGRESS.md` and the `CLIENT.md` release note updated.

**Decisions:** title only (the details are CLIENT-SESSION-80, with the server batch read SESSION-102, no per-card fetch); the session's current status and the "not available" state come from the existing `SessionDetailModal` on click; no census row in I18N-4 (no server error shown). Diverged from the design in nothing.

**Mutation check (6 key behaviours):** click handler, copy link, title param, handler required by `Feed`, id validation and post-type check: all killed (the last survived first and got its own test).

**E2E:** affected specs (`home-feed-session-announcement`, `home-feed-journey`): 11 passed; full e2e: CI.

**Visual-regression expectation:** no baselined surface touched (the announcement post exists only behind the new e2e override, no visual spec renders it), no baseline change expected.
