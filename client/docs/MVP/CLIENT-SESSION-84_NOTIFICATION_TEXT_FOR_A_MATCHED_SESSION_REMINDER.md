# CLIENT-SESSION-84 · Notification text for a matched session reminder

**Status:** `TODO`
**Type:** New Feature · **Depends on:** none (client pair of session SESSION-111; release the client first or together, otherwise an old client shows "You have a new notification")
**Filed:** 2026-12-23, from the `/feature` session for session reminders (CLIENT-NOTIF-4 rule: a new notification routing key needs its client case filed alongside the server ticket).

Add `session.reminder.matched` to the exhaustive `NotificationType` union (`src/features/notifications/types.ts`) and a case in `getNotificationText` (`notificationText.ts`), with en and vi copy in the same change, e.g. "{actor} scheduled \"{title}\", which matches your reminder" and its Vietnamese pair; the actor and the session title are bold, as for `session.group.created`. Clicking it opens the session, the same route `session.group.created` uses. The server event carries the host as actor and the session id as the entity.

**Out of scope:** the reminders dialog (CLIENT-SESSION-85); any server change.

**Tests:** extend `notificationText.test.ts` (en and vi text, bold parts), the route test, and a mutation check that dropping the case fails the exhaustive switch or the test. Add the type to the MSW notification fixtures if the list handler enumerates types.
