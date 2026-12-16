# A38 · First name is required on the Keycloak register page

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (pairs with client ACCOUNT-8) ·
**Filed:** 2026-11-11, from SESSION-49: the client's default session title uses the signed-in
user's `firstName`, which is optional today. SESSION-49 accepts that as a known gap; this closes
it for new accounts.

Make `firstName` a required field on registration. It is Keycloak's page and realm, so the change
is realm and theme config, not Spring code: the realm user profile marks `firstName` required for
the register flow, and the Keycloakify theme (`client/keycloak-theme`) shows the field as required
with en and vi validation copy. Applied through a script under `infra/scripts/` and mirrored in
`infra/keycloak/realm/sportconnect-realm.json` (CLAUDE.md § Realm changes); production through
`infra/oracle/scripts/apply-realm-production.sh`.

To settle at pickup: existing accounts with an empty first name (a backfill, or leave them and let
ACCOUNT-8 prompt on next profile edit); social sign-in (Google), where first name comes from the
provider and may be missing; phone-only accounts; and whether the backend provisioning path
(`provisionExternalUser`) must reject or default an empty first name.

**Decisions at pickup (owner, 2026-12-16, Phase 1):**
- Existing accounts with an empty first name are **left as they are**; client ACCOUNT-8 requires a name on their next profile edit. No backfill.
- Google sign-in with no first name from the provider: the **first-broker-login flow asks for it** on its "Update Account Information" page instead of failing the sign-in (to check against the Google provider mappers at Phase 2).
- **Phone-only accounts (A27) are out of scope for now** (scope change, owner, 2026-12-16): no change to the phone login or the Zalo-like first-broker-login path for them.
- Backend provisioning (`UserService.provisionExternalUser`, run by the sign-in callback at a user's first sign-in) is **not changed** (confirmed by the owner, 2026-12-16): it keeps storing a missing first name as `null`, since the realm now supplies one to every new email and Google account.

**Out of scope:** the account-settings form (client ACCOUNT-8); last name. Phone-only accounts (see the decisions above).

**Tests:** the realm-script live check (`infra/scripts/verify-*.mjs` pattern) and the redirect e2e
(`run-keycloak-e2e.sh`) for the register page.

## Implementation summary (2026-12-16)

**Design as approved (Phase 3).** The first name is required in the realm's user profile for the `user` role only (`required: {roles: ['user']}`): the register page, "Update Account Information" and the account console refuse an empty one, the admin API (the backend's own updates, such as the email change U26) does not. One definition, two targets, as every realm change here: `infra/scripts/realm-first-name-required.mjs` (`api` and `file` modes, idempotent, the `api` mode reads the value back), wrapped by `apply-realm-first-name-required.sh`, mirrored in `infra/keycloak/realm/sportconnect-realm.json` (a one-line change of the profile string). Production has no node, so `infra/oracle/scripts/set-realm-first-name-required.sh` does the same with `kcadm` inside the container; `apply-realm-production.sh` runs it in `apply` and checks it in `check`. No Java, no database, no client code change. `UserService.provisionExternalUser` is unchanged (owner's word: it keeps storing a missing first name as `null`).

**What was built.** The three scripts above, the live check `infra/scripts/verify-first-name-required.mjs`, a Storybook state in the Keycloak theme (`RegisterFirstNameRequired`), a Keycloak redirect e2e test, the deployment guide paragraph and history row, the `CLAUDE.md` script list and the `BOX.md` release note. The theme needed **no code change**: `Register.tsx` renders the profile, so the field gets its "First name *" mark and the button stays disabled until it is filled.

**Decisions (owner, 2026-12-16).** Existing accounts with no first name are left alone, but Keycloak's `VERIFY_PROFILE` action (enabled) stops each one once at its next sign-in on "Update Account Information"; a Google sign-in with no first name lands on the same page; phone-only accounts are out of scope; provisioning is unchanged.

**Diverged from the plan.** The redirect e2e test cannot submit an empty first name: the register button is disabled until every required field is filled (`isFormSubmittable` in `Register.tsx`). So the test asserts the disabled button and the "First name *" mark, and the server-side refusal is proved by the live check instead.

**Tests and what they proved.** Live check on the dev realm: 14 checks; before the change 6 failed (profile flag, empty and blank first name accepted, the sign-in stop), after it all 14 passed, and a second run passed with no leftover test users. Production script on a throwaway Keycloak 26.4 with the pre-change realm file: `firstName is now required`, then `already required`; the same live check passed against it, and the profile it wrote was identical to the one the `.mjs` writes. Its new `check` line printed `ok` on the dev realm. Keycloak redirect e2e (`run-keycloak-e2e.sh`, with the theme and extension JARs already built in `infra/keycloak/providers/`, not rebuilt: no theme code changed): 12 passed on the final run; an earlier run had one cold-start `fetch failed` in the first test, before any A38 code ran.
- **E2E:** no browser (Playwright `e2e` project) spec is affected; the Keycloak redirect e2e is the one that matters here and passed (12). Full `e2e`: CI.
- **Visual-regression expectation (corrected 2026-12-16):** the new theme story `RegisterFirstNameRequired` adds three NEW baselines, `auth-theme-register-first-name-required-{375,768,1280}.png`, recorded in `BASELINE-UPDATE-7`; no existing baseline changes. (This line first said "no baselined surface touched": a story is a baselined surface, `auth-theme.spec.ts` takes one baseline per story.)
- **Notification use case:** none.

**Not run / not proved.** Production: nothing was run on the box (needs the box release, `sportconnect-setup`, then `apply-realm-production.sh apply` and `check`); how many production users have no first name was not checked. A real Google account with no first name was not tried (the same Keycloak step was proved with an account created without one). The redirect e2e test was not mutation-checked on its own; the requirement itself was (live check failed 6 before, passed after).

**Observed, out of scope.** The register form is shared, so a phone-registered account must also give a first name now.
