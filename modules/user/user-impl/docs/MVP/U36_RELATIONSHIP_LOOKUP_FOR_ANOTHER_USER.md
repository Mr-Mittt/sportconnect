# U36 · Relationship lookup: the caller's friendship state with another user

**Status:** `DONE` (2026-12-21)
**Type:** New Feature (small read endpoint) · **Depends on:** none (client: FRIEND-4)
**Filed:** 2026-12-21, from the /ticket "user info" card: the card needs the caller's friendship state with a user and, for accept/decline/cancel, the request id. `GET /api/users/{id}` (`UserInfoResponse`) carries neither; `GET /api/users/search` returns a `friendshipStatus` but needs a keyword and returns no `requestId`. Owner chose a separate endpoint over extending `UserInfoResponse` (a shared DTO read by many callers, and an extra query on every lookup).

Add `GET /api/users/{userId}/relationship` returning `{ status: UserFriendshipStatus (NONE | PENDING_SENT | PENDING_RECEIVED | FRIENDS), requestId: UUID | null }` for the caller and that user. `requestId` is set only for PENDING_SENT / PENDING_RECEIVED. Reuses the existing `UserFriendshipStatus` enum. *(Scope note 2026-12-21: the first draft said to reuse the status query behind `users/search`; at pickup that turned out to load the caller's whole friends and pending lists, so it is not reusable for one user and has no `requestId`. Point lookups are used instead.)* A lookup of oneself returns `NONE` (owner decision at pickup, 2026-12-21: no new error code, no client copy).

Any authenticated active user may call it; the caller's `isActive` is checked through `UserService`, not assumed from the filter (CLAUDE.md, account lifecycle). A deactivated target is still resolved (display rule): status NONE, no `requestId`; sending a request to them stays refused by the existing send path (U28 audit).

Consumer census: new endpoint, no existing contract changes, no migration (`friendships` and `friend_requests` were already in the H2 schema).

**Out of scope:** a batch lookup, changing `UserInfoResponse`, any notification change.

**Tests:** Spock for the four states and the `requestId`; an IT through MockMvc (each state through the real wiring, deactivated caller refused, deactivated target, self lookup). Client ticket: FRIEND-4.

---

## Implementation summary (2026-12-21)

**Design as approved.** `UserRelationshipResponse { status, requestId }` in `user-api`; `UserFriendService.getRelationship(callerId, targetId)`; `GET /api/users/{userId}/relationship` in `UserController` (`hasRole('USER')`, authenticated by default in `SecurityConfig`, no change there). No table, column or migration; the state is derived from current rows.

**What `getRelationship` does** (`UserFriendServiceImpl`, read-only transaction, at most three point queries, no loop):
1. The caller must be active (`findByIdAndIsActiveTrue`), else 404 `USER_NOT_FOUND`, the rule of `sendFriendRequest`; this is in addition to the A25 gate.
2. The caller looking up themself is `NONE`.
3. An unknown target is 404 `USER_NOT_FOUND`; a deactivated target is `NONE` whatever rows exist (nothing new can reach that account; display rule: the card still shows the real name through `GET /api/users/{id}`).
4. `FRIENDS` if `friendships` has the pair; else `PENDING_SENT` with the id of the caller's pending request; else `PENDING_RECEIVED` with the id of the target's pending request; else `NONE`. Only `PENDING` rows count, so a declined, cancelled or accepted-then-removed request is `NONE`.

**Divergence from the filed ticket:** the draft said to reuse the `users/search` status query; it is not reusable (see the scope note above), so the lookup uses the existing point methods `existsByUserIdAndFriendId` and `findBySenderIdAndReceiverIdAndStatus`. Self lookup is `NONE`, not an error (owner decision).

**Not changed:** `UserInfoResponse`, `UserSearchResponse`, `UserFriendshipStatus` (the client mirror is unchanged), error codes (nothing new, so no `errors:codes` entry). The client hook, MSW handler and card are FRIEND-4 (already filed, depends on this).

**Tests.** `UserFriendServiceImplSpec`: 9 new cases (each state and its `requestId`, direction, PENDING-only, self, unknown target, deactivated target, deactivated caller) ; the spec is 43 cases, green. `UserRelationshipIntegrationTest` (`server/src/test/java/com/sportconnect/integration/`, new, 10 tests, green): a Keycloak-signed token through the real filter chain and controller and the real friend tables: anonymous 401, stranger `NONE`, friends, sent and received with the real id (and the other side seeing the mirror state), declined/cancelled `NONE`, self, unknown 404, deactivated target `NONE` even with a friendship and a pending request on file, deactivated caller 401. **Mutation check** (6 mutations, each killed by the Spock spec): swapped sent direction, caller active check dropped, deactivated-target rule dropped, wrong status filter on the received lookup, `requestId` dropped on `PENDING_SENT`, self not short-circuited. Runs: `:modules:user:user-impl:test` 437 tests, 0 failures; `:server:test` 1541 tests, 0 failures.

**IT changes:** added `UserRelationshipIntegrationTest.java` (above); no existing IT changed; `schema.sql` unchanged (the tables were already mirrored).

**Not run / not provable here:** `bootRun` against a live Postgres (the IT proves the pipeline on H2; the queries are plain derived-key lookups with no PostgreSQL-only SQL). No concurrency question: the endpoint only reads.

**Client impact:** none in this ticket; no client file touched, so no visual-regression or e2e impact. FRIEND-4 consumes the endpoint.
