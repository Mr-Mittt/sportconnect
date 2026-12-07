# A39 · Rename SportConnect to YourSport in the welcome email

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** client CLIENT-BRAND-1 (the screens say YourSport first)
**Filed:** 2026-12-07, out of CLIENT-BRAND-1: the app name is YourSport (the domain), and the one email the backend sends, the welcome email at a user's first sign-in, still says "SportConnect" in its subject and body (`welcome_en.properties`, `welcome_vi.properties` in `auth-impl`).

The welcome email subject and body, in en and vi, say YourSport. The email module stays language-free (the caller writes subject and body), so the change is the two properties files and any test that asserts on the old name (`grep` the Spock and integration tests for "SportConnect").

Released with the server (`documentation/release-notes/SERVER.md`: Changes; no manual action, Rollback: the previous release still works, only the wording differs).

**Out of scope:** the Keycloak emails and the realm display name (infra INFRA-29); the sender name or address in `spring.mail` (check at pickup whether it carries the old name and say so in the ticket); renaming Java packages, modules or the repo.

**Tests:** the welcome-email spec asserts the new subject and a body line in both languages; a grep shows no remaining "SportConnect" in user-visible email text of this module.
