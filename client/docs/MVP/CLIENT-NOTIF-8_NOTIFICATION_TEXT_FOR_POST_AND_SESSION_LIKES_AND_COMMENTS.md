# CLIENT-NOTIF-8 · Notification text for post and session likes and comments

**Status:** `DONE` (2026-12-07) · **Type:** Enhancement · **Depends on:** NTF-9, SESSION-96
**Filed:** 2026-12-07, from the post B7 `/workon` scoping (CLIENT-NOTIF-4 rule: a new routing key needs its client case in the same change or a ticket filed alongside it).

Six new `NotificationType` members and `getNotificationText` cases, `en` and `vi` in `enums:notifications.*`: `post.like.created`, `post.comment.created`, `post.comment.replied`, `post.comment_like.created`, `session.like.created`, `session.comment_like.created`. (The `*.removed` events never make a notification, so they have no client type.) The like texts use `actorCount` ("Alice and 12 others liked your post"), unlike the other types, which use `actors.length`; the like rows can reopen as unread, so they sort to the top again by `updatedAt`. The wording of `post.comment.created` for the post owner versus an earlier commenter is settled at pickup (the row does not say which role the recipient has; the consumer may need two types). Row stories and tests; the affected e2e specs; a `BASELINE-UPDATE-<n>` row if a baselined surface changes; the I18N census row if one applies.

**Out of scope:** opening the post from a notification (a post row shows text only here; the route `/posts/:postId` exists, and clicking the row is filed as CLIENT-NOTIF-9 (session and friend-request rows already navigate)).

## Implementation summary (2026-12-07)

**Built (client, commit 4 of the B7 PR):** six new `NotificationType` members (`post.like.created`, `post.comment.created`, `post.comment.replied`, `post.comment_like.created`, `session.like.created`, `session.comment_like.created`) and their `getNotificationText` cases, `en` and `vi` in `enums:notifications.*`.
- Likes (`post.like.created`, `post.comment_like.created`, `session.like.created`, `session.comment_like.created`) name the people with a new `likeActor` that counts with **`actorCount`** (a like row counts every like, an unlike takes one off): 'Alice Nguyen and 4 others liked your post'. Everything else keeps counting with `actors.length`. A count below the names shown never reads as fewer than one person.
- Texts (en): ' liked ' + session title, ' liked your comment on ' + session title, ' liked your post', ' liked your comment', ' commented on a post you are part of', ' replied to a comment on a post you are part of'. The two post comment sentences are deliberately neutral: `post.comment.created` reaches the owner and earlier commenters alike, and a reply reaches the parent's author and the owner, and the notification does not say which one the reader is. **Wording for the owner to confirm.**
- A post row has no title (`entityTitle` null) and no route: it shows text only and does not navigate yet (CLIENT-NOTIF-9).

**Tests:** `notificationText.test.ts` (every new type renders its text; likes count with `actorCount`, including a count below the names shown; a POST row bolds only the actor), `NotificationRow.stories.tsx` (seven new stories). `tsc -b`, `eslint` on the folder, `vitest` on `src/features/notifications` (120 tests), `src/app/i18n.test.ts` and `src/locales` (17) all green.
**E2E:** none run and none affected: `notification-bell.spec.ts` and the visual spec use the existing types only, and no fixture changed. **Visual-regression expectation:** no baseline changes (the MSW fixtures carry none of the new types), so nothing is added to BASELINE-UPDATE-2. **I18N-4 census:** the bell shows no server error, no row to add.
