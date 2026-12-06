# FEED-14 · Post ids are strings

**Status:** `TODO`
**Type:** Enhancement (Architecture)
**Depends on:** post-impl `C11` (same release; the server sends post ids as JSON strings)
**Filed:** 2026-12-06, owner, `/feature` "feed region and country": the client counterpart of C11 (the "Snowflake ID tangent" decided in FEED-0 to keep `number` until C11).

## What it does

A post id is a `string` everywhere on the client: `Post.id`, the `postId` of comments, sessions, seasons and pins, route and query-key params (`/posts/:id`, `feedKeys`, comment dialogs), request bodies that carry a post id, MSW fixtures and handlers (`id: 123` becomes `'123'`), comparisons and sorts, the session and season code that stores a `postId`, and tests. Comment ids, hashtag ids and group ids stay `number`. `tsc -b` finds the call sites; about 68 files reference `postId`. Never convert an id to a number (it loses digits above 2^53).

**Out of scope:** comment and hashtag ids (post-impl C13), group ids (group-impl A1).

**Tests:** the affected Vitest files and e2e specs; a unit test that an 18-digit id survives the query key and the route round trip. Server and client are released together.
