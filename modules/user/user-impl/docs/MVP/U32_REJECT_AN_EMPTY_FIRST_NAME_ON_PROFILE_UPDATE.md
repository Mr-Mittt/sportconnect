# U32 · Reject an empty first name on the profile update

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (pairs with client ACCOUNT-8, which makes the Account settings form refuse it; A38 does the same at registration) ·
**Filed:** 2026-12-16, from the ACCOUNT-8 pickup: the owner chose a client-only ACCOUNT-8, so the server side is its own ticket. `UpdateProfileRequest.firstName` only has `@Size(max = 100)`, and `UserServiceImpl.updateProfile` stores any non-null value, so `PUT /api/users/{id}/profile` with `"firstName": ""` (or spaces) saves an empty first name. The client default session title ("{first name}'s session", SESSION-49) then renders with no name.

A `firstName` that is present and blank is refused with a 400 and a stable `errorCode` (C12, `documentation/md/ERROR_HANDLING_DESIGN.md`), for example `FIRST_NAME_REQUIRED`; an absent `firstName` still means "unchanged" (the endpoint is null-means-skip). The client owns the en and vi copy: add its `errors:codes` entry in the same change, or file the client ticket straight away (CLAUDE.md § API Change Discipline).

To settle at pickup: whether an existing account that already has an empty first name may still save other fields (it must: only a present blank `firstName` is refused); whether the check also trims (`"  "` counts as blank); the consumer census of `PUT /api/users/{id}/profile` (client `AccountSettingsModal`, `EditProfileModal`, `client/e2e/mocks` handlers, `UpdateProfileRequest` callers) and of the error-code list.

**Decisions at pickup (owner, 2026-12-16, Phase 1; scope confirmed, nothing added or removed):**
- Code `FIRST_NAME_REQUIRED`, a coded `BadRequestException` (400) thrown in `updateProfile`'s validate-first block, before any field is touched, like `IDENTIFIER_REQUIRED`.
- Only a **present** blank `firstName` is refused; an account that already has an empty one can still save other fields.
- Blank means `isBlank` (spaces count); the stored value is not trimmed or otherwise changed.
- The endpoint is already owner-only and active-only, so no deactivated-user change.
- The client's `errors:codes` en/vi entry for `FIRST_NAME_REQUIRED` is **owned by client ACCOUNT-8** (it shows the error under the field and adds the I18N-4 row); ACCOUNT-8's ticket lists it as a requirement.

**Out of scope:** the account-settings form (client ACCOUNT-8); the Keycloak register page (A38); `provisionExternalUser` (unchanged by the owner's decision: it keeps storing a missing first name as `null`); last name.

**Tests:** Spock for the check; an integration test in `server/src/test/java/com/sportconnect/integration/` for the real request and the exception-to-400 mapping with the coded error.

## Implementation summary (2026-12-16)

**Design as approved.** In `UserServiceImpl.updateProfile`, right after the ownership check and the active-user fetch and before pictures, geo, gender or phone are touched: `request.getFirstName() != null && isBlank(request.getFirstName())` throws `BadRequestException("FIRST_NAME_REQUIRED", "First name must not be blank", null)` (400). Null still means unchanged; the stored value is not trimmed; no bean-validation annotation (it cannot say "absent is fine, present blank is not" and would not carry our code). Javadoc on `UserService.updateProfile` and the impl; `ERROR_CODES.md` row; `SERVER.md` Unreleased lines (no migration, rollback safe).

**Consumer census.** `UserController.updateProfile` and the Keycloak admin and provisioning paths: compatible as-is. Client `AccountSettingsModal`, its `errors:codes` entry and the MSW handler: updated in ACCOUNT-8 (same branch). `EditProfileModal`: compatible (no first-name field). Existing specs calling `updateProfile`: the touched specs and the full `:server:test` ran green.

**Tests.** Spock (`UserServiceImplSpec`, +2 methods, 4 cases): `""`, `"   "` and a tab are refused with the code and `save` is never called; a null first name, including a stored null or empty one, leaves it and still saves another field. Integration (`UserErrorCodesIntegrationTest`, +2): a real PUT with `""` and `"  "` returns 400 `FIRST_NAME_REQUIRED` and the row keeps its first name and bio; a PUT without `firstName` returns 200. Mutation check: guard replaced by `false &&`, 3 Spock cases fail (104 run), guard restored (verified). Runs: user-impl specs 104 passed; `UserErrorCodesIntegrationTest` passed; **full `:server:test` passed (11m 43s)**. The Gradle daemon died once on the first attempt; `./gradlew --stop` and a rerun fixed it.
**Not run:** the IT was not mutation-checked on its own (the Spock mutation covers the same line); PostgreSQL itself (the IT uses H2).

**Observed, out of scope.** The Keycloak first-name limit is 255 against the app's 100; how first sign-in provisioning handles a longer one is unchecked and not filed (owner asked only about the 100 limit).
