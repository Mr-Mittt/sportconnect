# A42 · The registration username is always derived from the email or phone, and the register button works again after a refusal

**Status:** `DONE (2026-12-16)`
**Type:** Bug Fix · **Depends on:** none (found while the owner tested A41 and AUTH-21 on the local Keycloak; touches the A27 username action)
**Filed:** 2026-12-16, from the owner's report on the local sign-up page: after "Enter an email address or a valid phone number." the button stayed disabled, and a parseable phone-only sign-up "just reloaded the page" after Create.

**Two defects, both in the register page's second attempt:**

1. **Stale username (server, A27).** `RegistrationUsernameFormAction` filled the hidden `username` only when the form carried none. Keycloak sends the register page back after a refusal with the username it filled the first time (the old email) in the hidden field, so the retry posted it again: a phone-only retry (or a retry with another email) failed with `username_in_use` on the old email, with no field to show it on (the log said `REGISTER_ERROR username_in_use`), so the page only reloaded. Fix: the action **always** sets the username from the typed identifier (the email, else the canonical phone) and keeps a posted one only when the form has neither.
2. **Button blocked by a server error mark (theme).** The "email or phone" rule marks both fields; Keycloakify keeps a field's server error until that field's own value changes, so fixing one of the two left the other still counting as an error and the Create button stayed disabled. Fix (`Register.tsx`): once the server has refused the form (a field has a server error), the button is not gated on Keycloakify's submittable flag; the server judges the next submit. The passwords come back empty after a refusal, so a retry can submit before they are typed again; the server then answers with the password errors.

**Tests:** `RegistrationUsernameFormActionSpec` (8 cases; with the old action 2 fail: a stale username with an email, and with a phone only); live check `infra/scripts/verify-phone-rules.mjs` section 4b (a phone-only registration that carries an email already in use as `username` registers, and its username is the E.164 number; 2 checks); redirect e2e (2 tests: refused on a taken email then a phone-only retry registers; neither identifier is refused, then fixing one field leaves the button enabled). Run on a throwaway Keycloak: 17 passed. The button rule has no mutation check (not run).

**Box:** the extensions JAR changes, and the A41 JAR step already covers it (`sportconnect-setup`, Keycloak restart); no realm script is needed. The theme change rides the AUTH-21 theme JAR.

**Out of scope:** showing the password fields' empty state after a refusal differently; a visible error for a refused hidden username.
