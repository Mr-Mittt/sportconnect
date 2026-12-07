# B7 · Notification outbox wiring

**Status:** `DONE` (2026-12-07)
**Type:** New Feature
**Depends on:** `modules/common`'s C3 (generic transactional-outbox mechanism)

**Filed:** 2026-08-16, from the notification-module vision session —
`documentation/md/vision/NOTIFICATION_MODULE_VISION.md`.

New `post_outbox_events` table (this module's own, built on C3's `OutboxEvent` shape). An outbox row
is written, in the same transaction as the triggering write, for: a post gets liked, a post gets a
new comment, a comment gets a reply. Routing keys: `post.like.created`, `post.comment.created`,
`post.comment.replied` (feeding `modules/notification`'s `sportconnect.events` consumer, NTF-2).

**New cross-domain read method (`post-api`):** `getDistinctCommenterIds(postId)` — batch lookup of
every distinct user who has commented on a post, used by `notification-impl` to resolve the
thread-participant recipient set (`{post owner} ∪ {distinct prior commenters} − {new commenter}`)
without a per-comment N+1 call.

**Out of scope:** the notification consumer/aggregation logic itself (`modules/notification`'s
NTF-2); "new follower" notifications — `user_follows` is dead schema, not wired to anything here.

## Scope changes

**2026-12-07 (owner, at pickup, B7 `/workon`):**
- **Comment likes are in scope.** A comment gets liked: routing key `post.comment_like.created` (name proposed, mirrors `post.like.created`; the owner wrote it as `post.comment.like`).
- **Unlikes are in scope as events** (`post.like.removed`, `post.comment_like.removed`), so the consumer can decrease the count of the like notification. An unlike never changes the actor list and never moves the notification's timestamp.
- **Like notifications reopen.** On a like event, a notification that was already read becomes unread again and its timestamp is updated (comment and reply notifications keep today's rule: reading closes the group and the next event starts a new one). A new like puts the liker first in the actor list and increases the count.
- **Reply notifications aggregate** like the others. Reply recipients: the parent comment's author and the post owner, minus the actor (not the whole thread).
- **Producer and consumer ship together.** The `post.*` consumer in `notification-impl` and the client en/vi notification text are filed as their own backlog tickets (notification module, client) and released with B7.
- Open at the time of writing: the `entityType`/`entityId` each event uses, and how the client opens the post from a notification (only friend-request rows navigate today).

**Dependencies:**
```
A1 → A2, A3, B1
B1 → B2
A5: no hard dependency (can run any time)
All others: no hard dependency (can run in parallel after A1)
```

---

## Implementation summary (2026-12-07)

**Built (server, commit 1 of the B7 PR; the consumer is NTF-9, the session likes SESSION-96, the client text CLIENT-NOTIF-8):**
- `post-api`: `PostEventTypes` and six payload DTOs (`PostLikedEvent`, `PostLikeRemovedEvent`, `PostCommentCreatedEvent` (with `postOwnerId`), `PostCommentRepliedEvent` (with `recipientUserIds`), `PostCommentLikedEvent`, `PostCommentLikeRemovedEvent`); `PostService.getDistinctCommenterIds(postId)`.
- `post-impl`: `post_outbox_events` (V124, the same shape as the session and user ones), `PostOutboxEvent`, `PostOutboxWriter`, `PostOutboxRelayJob` (10 s, 50 rows, switch `app.outbox.relay.enabled`, off in tests), `CommentRepository.findDistinctActiveUserCommentAuthors`. The emits are in the public methods only (`likePost`, `unlikePost`, `createComment`, `likeComment`, `unlikeComment`), after the work and in the caller's transaction; the shared `do*` helpers stay silent so the session bypass methods do not notify twice.
- Silent: the actor's own post or comment, a `GROUP_SYSTEM` post, a refused like (already liked), a reply with nobody to tell, every session bypass method.

**Divergences from the filed ticket:** comment likes and unlikes added (owner, 2026-12-07; see Scope changes); `post.comment.created` carries `postOwnerId` instead of a recipient (the audience is resolved by the consumer through `getDistinctCommenterIds`); the reply goes to the parent comment's author and the post owner only (not the whole thread).

**Tests:** Spock (`PostServiceImplSpec`, `CommentServiceImplSpec`, 211 in the module, green); `PostOutboxIntegrationTest` (H2, MockMvc, real services: every event and payload, silence cases, rollback takes the row away, `getDistinctCommenterIds`); `OutboxRelayIsOffInTestsIntegrationTest` now also pins `PostOutboxRelayJob`. Mutation check: six rules (own like silent, `GROUP_SYSTEM` like silent, actor removed from reply recipients, `GROUP_SYSTEM` comment silent, a reply is not also a `post.comment.created`, own comment like silent) each break the Spock suite when removed.
**Not proven here:** the relay publishing to RabbitMQ (switched off in the suite; the publish path is the shared `OutboxRelay`); two server instances. The delivered rows are never deleted (filed as common C17).
