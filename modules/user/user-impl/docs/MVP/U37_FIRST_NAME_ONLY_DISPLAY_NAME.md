# U37 · A person with a first name only shows that name, not their email

**Status:** `DONE` (2026-12-28)
**Type:** Bug Fix · **Depends on:** none
**Filed:** 2026-12-28, found by the owner on a real account: a user with a first name and no last name showed their email as their name.

**Root cause.** Every place that builds the name shown for a person required both parts: `User.getFullName()`, `UserResponse.getFullName()` and `UserServiceImpl.buildFullName` took `firstName + " " + lastName` only when both were non-null, and otherwise fell back to the username, then the email. Keycloak's username follows the email, so the fallback was the email. The realm requires the first name only (A38), so a first-name-only account is normal. On the client, 14 call sites built `` `${user.firstName} ${user.lastName}` ``; the signed-in user's missing last name arrives as `""`, which showed "Jane " with a trailing space.

**Fix.** One rule, `DisplayName.ofNames(first, last)` (`user-api`): the trimmed parts that exist, joined by a space; `null` when neither exists, and the caller's existing fallback then applies (username, email, masked phone; `buildFullName` ends at "Unknown"). Used by the entity, `UserResponse` and `buildFullName`. `searchDisplayName` already behaved this way. Client: `displayNameOf(user)` (`shared/lib/displayName.ts`) with the same order, replacing the 14 template strings (Home Feed, Groups, Friends, Profile, Matches, `PostsTab`, `AppShell`).

**Consumer census.** `getFullName()` and the summaries' `fullName` only change for a person with a first or a last name but not both: callers read it for display (notification actors, search, friends, feed authors, `me`), so they are **compatible as-is**. No endpoint, DTO field or column changes, no migration. The chat service keeps its own `full_name` copy from the user sync events: **compatible as-is**, it receives the corrected value the next time that user's profile is synced (not run). No `-api` signature changed (one new class).

**What was run (2026-12-28).** Spock: `DisplayNameSpec` (new: 7 table rows, `UserResponse` first-name-only and fallbacks) and `UserSpec` (the test that pinned the old behaviour was rewritten; two cases added). IT: `FirstNameOnlyDisplayNameIntegrationTest` (`GET /api/users/me` and `GET /api/users/{id}` return `Jane` for a first-name-only user). Vitest: `displayName.test.ts` (4) and `vitest related` over the seven changed files, 9 files, 116 passed. `tsc -b` and ESLint clean. Mutation: the helper made to need both names fails 2 of 4 client tests and 7 server cases (4 table rows, the `UserResponse` case and 2 `UserSpec` cases) plus both ITs. Full `./gradlew :server:test :modules:user:user-impl:test`: BUILD SUCCESSFUL (12m 16s, no failed test; H2 and one JVM, no real Postgres or chat service). E2E, `--workers=1`: `auth-journey`, `profile-journey`, `notification-bell`, `locale`, `account-settings-unsaved`, `home-feed`: 33 passed; full e2e: CI.

**Visual-regression expectation:** no baselined surface changes for a user with both names (the seeded users have both), no baseline change expected, no `BASELINE-UPDATE-<n>` row. Visual regression was not run.

**Out of scope:** showing the username instead of the email as the last fallback, a name-order setting for Vietnamese (family name first), editing the realm's name rules.
