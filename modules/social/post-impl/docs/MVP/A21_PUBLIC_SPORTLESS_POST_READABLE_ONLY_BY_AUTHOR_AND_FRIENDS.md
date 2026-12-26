# A21 · A post with no sport is readable only by its author and friends

**Status:** `DONE` (2026-12-25)
**Type:** Enhancement (Security)
**Depends on:** none
**Filed:** 2026-12-25, from `/feature media "Allow post image"`. The owner's rule: a user post with neither a sport nor a region is an author-and-friends post, but `PostGate` lets anyone with the link read it when its `visibility` is `public` (B11, B12).

## What it does

`PostGate.isVisibleTo` allows a `USER_FEED` post with no sport and no target only for its author and their friends, whatever its `visibility` field says. The home feed already shows such a post only to its author and friends (the client sends either sport + region or neither).

**Breaks on purpose:** copy-link and the crawler card (B12) for these posts fall back to the generic card, and a stranger's read (B11) answers as for a post they may not see. Run the consumer census at pickup against the shared-links work (client `shared links` chain) before it lands; file what it finds.

**Out of scope:** the picture rule (B13 already hides private pictures), changing what the client sends.

**Tests:** an integration test for every reader type (author, friend, stranger, anonymous) through the real pipeline, plus a mutation check on the new condition.

## Implementation summary (2026-12-25)

**Approved design.** One predicate change in `PostGate.isOwnerOrPublicOrFriend`, no migration, no new error code, no API shape change. For a `USER_FEED` post, in order: the author reads it; `visibility = private` is owner-only; a post with no sport (`Post.sportId == null`) is for an accepted friend only, whatever `visibility` says; otherwise `friends` needs a friend and `public` is open. The condition is `sportId == null` alone, not "no sport and no target": B9 allows a country or region target only on a post that has a sport, so a post with no sport has no target.

**What changed for readers.**
- Author and friends of a sportless post: no change. A stranger or an anonymous reader now gets `403 POST_FORBIDDEN` on `GET /api/posts/{id}` and `/comments` (B11), and the share card (B12) is the generic YourSport card, because `PostSharePreviewService` asks the same gate with a null viewer.
- Unchanged: posts with a sport, every group-scoped type, `SESSION_ANNOUNCEMENT`, `SESSION_POST`, the home feed, `/mine` and the group list (they do not use the gate). Old sportless `public` posts become author-and-friends at once; there is no data migration.
- An anonymous reader never triggers a friend lookup.

**Consumer census.**
| Consumer | Result |
|---|---|
| `PostServiceImpl` (`getPostById`, like, unlike) and `CommentServiceImpl` (`getPostComments`, `createComment`, `likeComment`, `unlikeComment`) | updated by the gate; compatible as-is |
| `PostSharePreviewService` (B12) | compatible as-is: a not-visible post is already the generic card |
| B11 public read | behaviour narrowed on purpose; delta added to its ticket |
| Three integration tests that built sportless `public` posts and expected a stranger or anonymous read (`PostAccessGateIntegrationTest`, `PostErrorCodesIntegrationTest`, `PostSharePreviewIntegrationTest`) | updated in this change: the fixtures got a sport. `PostControllerIntegrationTest` and `PublicSurfaceAccessIntegrationTest` needed no change and stayed green |
| Client `PostCard` and `CommentSection` copy-link button, `PublicPostPage` | **deferred, ticket filed: CLIENT-SHARE-4** (the button is shown for every post, so for a sportless post it copies a link a stranger cannot open). The e2e spec `post-deep-link.spec.ts` and the MSW handlers mock the server and are compatible as-is. |

**Design review answers.** No table, status, async work, schedule or concurrency: a pure predicate. Identity and time do not apply. Failure is visible as the existing `POST_FORBIDDEN` (403). The IT proves the exact status codes through `GlobalExceptionHandler`, which a mocked unit test cannot.

## Tests and IT-changes report

- `PostGateSpec` (Spock): the helper `post(...)` now gives a post a sport by default; 6 new A21 features (stranger, anonymous with no friend lookup, friend, author with no lookup, sportless private stays owner-only even for a friend, a public post with a sport stays public). 
- NEW `server/src/test/java/com/sportconnect/integration/PostSportlessVisibilityIntegrationTest.java` (8 tests, real filter chain, real `PostGate`, real friendship rows in both directions, H2): author reads; friend reads the post and its comments; a stranger gets 403 on the post and the comments; an anonymous reader gets 403 on the post and the comments; the share card of a sportless public post is the generic card and does not contain the text; a sportless private post is 403 for a friend and 200 for its author; a public post with a sport is still 200 for a stranger and an anonymous reader and gets a real card.
- UPDATED by the full `:server:test` run (it found these after the scoped runs were green; 10 failures, all mine): `PostOutboxIntegrationTest` (fixture gets a sport: its tests like and comment as strangers) and `PostPicturesIntegrationTest` (two tests: a stranger and an anonymous reader now get 403 on a sportless post, where they used to read it without its pictures; the sport-removed edit asserts the same for a stranger). Both re-run green after the change.
- UPDATED (fixture only, `.sportId(7L)`): `PostAccessGateIntegrationTest`, `PostErrorCodesIntegrationTest`, `PostSharePreviewIntegrationTest`. With the new gate and the old fixtures 14 tests in them failed; after the change they pass, and `PostControllerIntegrationTest` and `PublicSurfaceAccessIntegrationTest` passed with no change.
- **Mutation checks (run):** M1 `sportId` ignored, M2 friend check always true, M3 `private` no longer owner-only: all three killed by `PostGateSpec`; M1 and M2 also killed by the new IT (M1 by three tests, M2 by the stranger test). The source was restored after each run.
- **Not proven here:** a manual run against a live server, the real Caddy and crawlers (B12, INFRA-31), the client (CLIENT-SHARE-4).
- **Effect on B13's strip rule:** for a `USER_FEED` post the strip rule (a private picture is listed only to the author, a friend, or a group member) can no longer be reached by a reader: a sportless post is readable only by the author and friends, who are exactly the people who see its private pictures, and a group post is readable only by members. The rule stays as a safety net for the window when a picture sits in the other bucket after a failed move; its Spock and IT cases remain.
- **Full `:server:test`:** run once after the code and the first fixture fixes: 1656 tests, 10 failed (the ones above); after fixing them the two classes were re-run and passed. The rest of that run passed. I did not run the whole server suite a second time.
