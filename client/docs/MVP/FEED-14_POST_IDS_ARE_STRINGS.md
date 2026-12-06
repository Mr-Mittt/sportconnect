# FEED-14 · Post ids are strings

**Status:** `DONE` (2026-12-06)
**Type:** Enhancement (Architecture)
**Depends on:** post-impl `C11` (same release; the server sends post ids as JSON strings)
**Filed:** 2026-12-06, owner, `/feature` "feed region and country": the client counterpart of C11 (the "Snowflake ID tangent" decided in FEED-0 to keep `number` until C11).

## What it does

A post id is a `string` everywhere on the client: `Post.id`, the `postId` of comments, sessions, seasons and pins, route and query-key params (`/posts/:id`, `feedKeys`, comment dialogs), request bodies that carry a post id, MSW fixtures and handlers (`id: 123` becomes `'123'`), comparisons and sorts, the session and season code that stores a `postId`, and tests. Comment ids, hashtag ids and group ids stay `number`. `tsc -b` finds the call sites; about 68 files reference `postId`. Never convert an id to a number (it loses digits above 2^53).

**Out of scope:** comment and hashtag ids (post-impl C13), group ids (group-impl A1).

**Tests:** the affected Vitest files and e2e specs; a unit test that an 18-digit id survives the query key and the route round trip. Server and client are released together.

## Implementation summary (2026-12-06)

- **Types:** `Post.id`, `Comment.postId` and the season `postId` are `string`; the header of `feed/types.ts` explains why (Snowflake ids exceed `Number.MAX_SAFE_INTEGER`; compare with `===`, order with `BigInt`). Comment, group and hashtag ids stay `number` (C13, group A1).
- **Code:** the post-id parameters of the feed hooks (`usePost`, like/unlike, delete, update, comments), `queryKeys`, `optimisticFeedUpdates`, `optimisticCommentUpdates`, `useCommentsData`, `useHashtagResultsData`, `useGroupsPageData`, `HomeFeedPage` and `useHomeFeedData`, `PostsTab`, and `CommentSection`, `Feed`, `HashtagPostsModal` and `PostCard` take a string; the route param is used as is (no `Number(...)`), and the "no post" fallback `-1` became `''`.
- **Mocks and tests:** the MSW handlers (feed, groups, sessions) and fixtures serve string post ids; about 150 literals in tests, stories and fixtures were quoted, and the numeric expectations on post ids were fixed. New tests: `usePost` (an 18-digit id is requested exactly and cached under its own key), `useLikePost` (two ids that differ in the last digit are told apart), `HomeFeedPage` (a direct link to an 18-digit id loads that post and its comments). Mutation check: turning any of three lines (cache match, request URL, route param) back into a number fails these tests.
- **i18n:** no user-visible text changed. **Census:** every importer found by `tsc` (strict) was updated; no consumer deferred.
- **Verification:** `tsc -b` clean, eslint clean on the touched folders, Vitest on feed, home-feed, profile, shared components and groups pass; e2e: see the line below.
- **E2E:** 7 specs run locally with `--workers=1` (`feed-groups-journey`, `home-feed-journey`, `post-deep-link`, `post-errors`, `post-tags`, `group-seasons`, `matches-journey`): 38 passed first time; one failure in `post-tags` (the "Leave without posting?" dialog after Escape, line 161) passed on its own re-run (4 of 4), so it looks like load timing, not this change. The other e2e specs were not run locally even though `e2e/mocks/**` is shared; they run in CI. No spec file was added or changed, so `E2E_OVERVIEW.md` is unchanged.
- **Visual-regression expectation:** none; no markup, copy or style changed, so every baseline should stay byte-identical.
