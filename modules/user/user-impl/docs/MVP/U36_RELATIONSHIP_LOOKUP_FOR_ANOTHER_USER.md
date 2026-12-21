# U36 · Relationship lookup: the caller's friendship state with another user

**Status:** `TODO`
**Type:** New Feature (small read endpoint) · **Depends on:** none (client: FRIEND-4)
**Filed:** 2026-12-21, from the /ticket "user info" card: the card needs the caller's friendship state with a user and, for accept/decline/cancel, the request id. `GET /api/users/{id}` (`UserInfoResponse`) carries neither; `GET /api/users/search` returns a `friendshipStatus` but needs a keyword and returns no `requestId`. Owner chose a separate endpoint over extending `UserInfoResponse` (a shared DTO read by many callers, and an extra query on every lookup).

Add `GET /api/users/{userId}/relationship` returning `{ status: UserFriendshipStatus (NONE | PENDING_SENT | PENDING_RECEIVED | FRIENDS), requestId: UUID | null }` for the caller and that user. `requestId` is set only for PENDING_SENT / PENDING_RECEIVED. Reuses the existing `UserFriendshipStatus` enum and the status query behind `users/search` (U6) rather than a second one. A lookup of oneself is refused with a coded error (or returns NONE; decide at pickup).

Any authenticated active user may call it; the caller's `isActive` is checked through `UserService`, not assumed from the filter (CLAUDE.md, account lifecycle). A deactivated target is still resolved (display rule): status NONE, no `requestId`; sending a request to them stays refused by the existing send path (U28 audit).

Consumer census at pickup: new endpoint, no existing contract changes; confirm the `users/search` status query can be shared without changing `UserSearchResponse`.

**Out of scope:** a batch lookup, changing `UserInfoResponse`, any notification change.

**Tests:** Spock for the four states and the `requestId`; an IT through MockMvc (each state through the real wiring, deactivated caller refused, deactivated target, self lookup). Client ticket: FRIEND-4.
