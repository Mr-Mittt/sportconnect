# FRIEND-5 · User info card on the actor name in notification sentences

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** FRIEND-4
**Filed:** 2026-12-21, split out of FRIEND-4 at its pickup (owner decision): a notification's text ("{userA} invited you to ...") is one translated string with the actor's name embedded, so FRIEND-4's shared `UserName` cannot wrap it without splitting the copy.

Make the actor name in each notification sentence open the FRIEND-4 user info card. The sentence is rendered with react-i18next's `Trans` (or an equivalent split) so the name is a `UserName` element inside the translated text, in both en and vi, for every `NotificationType` that has an actor (`getNotificationText`). A notification whose payload carries no actor id keeps the plain name. Tapping the rest of the notification keeps opening its target as today; only the name opens the card.

**Out of scope:** notification types with no actor, changing any notification's wording, backend changes (the actor id must already be in the payload; if a type lacks it, file the backend ticket first).

**Tests:** Vitest per notification type with an actor (the name is the card trigger, the rest of the row still navigates); en and vi both asserted; the exhaustive `NotificationType` guard stays green.
