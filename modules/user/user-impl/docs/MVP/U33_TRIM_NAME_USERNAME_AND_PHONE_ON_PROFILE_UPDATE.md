# U33 · Trim the first name, last name and username on profile update

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (pairs with client AUTH-21, which trims in the client; U32 refuses a blank first name) ·
**Filed:** 2026-12-16, from the AUTH-21 scoping: the owner saved "bao     " in Account settings and got it back unchanged. `UserServiceImpl.updateProfile` stores `firstName`, `lastName` and `username` exactly as sent, so any client that does not trim (the API, an old build) can still save leading or trailing spaces.

`PUT /api/users/{id}/profile` stores the trimmed value of `firstName`, `lastName` and `username` when they are sent (null still means unchanged; a blank first name is refused first, U32). To settle at pickup: whether a value that is blank after trimming for `lastName` clears it (like `""` does today) or is refused; whether the Keycloak side needs the same trim (the register page's own trim is AUTH-21); the same for `phoneNumber`, which `PhoneNumbers.classify` may already trim; the consumer census of every writer of these three columns (`provisionExternalUser`, the sign-in sync of the display name, `updateProfile`).

**Out of scope:** the client (AUTH-21); the bio; existing rows with trailing spaces (a backfill is a separate decision).

**Tests:** Spock for the trim and for null still meaning unchanged; an integration test for the real PUT storing the trimmed value.

## Implementation summary (2026-12-16)

**Decisions at pickup (owner, 2026-12-16).** A last name that is blank after trimming is stored as `""` (as before); a username shorter than 3 characters once trimmed is refused with the same `400 VALIDATION_FAILED` (`errorParams.fields.username`) the DTO's length rule gives, so the client needs no new string; existing rows with spaces are not backfilled (so `existsByUsername("bao")` does not match a stored `"bao  "`); the Keycloak side is left to A41. The phone is out of this ticket: `PhoneNumbers.classify` already trims it.

**Design as approved.** In `UserServiceImpl.updateProfile`, right after the U32 first-name check and before any field is touched, `firstName`, `lastName` and `username` go through `trimOrNull` (null stays null = unchanged) and the trimmed values are what is stored; a username under `MIN_USERNAME_LENGTH` (3) after trimming throws the `VALIDATION_FAILED` above. The `user.profile_updated` change detection compares stored values, so a save that only adds spaces publishes nothing. Javadoc on `UserService.updateProfile`; `SERVER.md` Unreleased line.

**Consumer census.** Writers of the three columns: `updateProfile` (changed), `provisionExternalUser` and the sign-in sync (already trim through `blankToNull`; compatible as-is). Readers (search, display name, `existsByUsername`): compatible. Client Account settings: already trims (AUTH-21), compatible. No new error code, no migration.

**Tests.** Spock (`UserServiceImplSpec`, +3 methods): padded values are stored trimmed; a blank last name is stored as `""` and unsent names stay untouched; `"ab  "` is refused with `VALIDATION_FAILED` and nothing is saved. Integration (`UserErrorCodesIntegrationTest`, +2): a real PUT of `"  bao  "`, `" Tran "`, `"  u33name "` stores the trimmed values; a PUT with `"ab  "` returns 400 `VALIDATION_FAILED` with the username message and the row unchanged. Mutation check: `trimOrNull` made a no-op, the 3 new Spock methods fail (107 run), restored and verified. Runs: `UserServiceImplSpec` 107 passed, `UserErrorCodesIntegrationTest` 25 passed.

**Not run / not proved.** PostgreSQL itself (the IT uses H2); the IT was not mutation-checked on its own (the Spock mutation covers the same line).
