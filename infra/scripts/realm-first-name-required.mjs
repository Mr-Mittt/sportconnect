// A38: the user's first name is required (the Keycloak register page, "Update Account Information", the account console).
//
//   node infra/scripts/realm-first-name-required.mjs api    # apply to a running Keycloak through the admin API
//   node infra/scripts/realm-first-name-required.mjs file   # apply the same value to sportconnect-realm.json
//
// One definition, two targets, so the live realm and the realm file cannot drift (the realm-change rule in CLAUDE.md:
// every realm change goes through the admin API AND is mirrored in sportconnect-realm.json). Both modes are idempotent.
// Run `api` through infra/scripts/apply-realm-first-name-required.sh. Production applies it with
// infra/oracle/scripts/set-realm-first-name-required.sh (INFRA-14's apply-realm-production.sh), which has no node.
//
// What it sets: `required: { roles: ['user'] }` on the `firstName` attribute of the realm's user profile. `roles: ['user']`
// means the rule binds a person filling in a form (the register page, the "Update Account Information" page a Google
// sign-in without a first name lands on, the account console) and not the admin API, so the backend's own updates of a
// Keycloak user (U26, the email change) are never refused for a missing first name. With the VERIFY_PROFILE required
// action enabled (it is, by default), an existing account that has no first name is stopped once at its next sign-in.
// The reason: SESSION-49's default session title uses the first name. The paired client rule is ACCOUNT-8; the backend
// keeps storing a missing first name as null (`UserService.provisionExternalUser` is unchanged, owner's word 2026-12-16).
//
// Overrides for `api`: KEYCLOAK_URL (default http://localhost:8081), KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD
// (default admin/admin, the dev-only bootstrap account), KEYCLOAK_REALM (default sportconnect).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIRST_NAME_REQUIRED = { roles: ['user'] };
const REALM_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../keycloak/realm/sportconnect-realm.json');
const PROFILE_PROVIDER = 'org.keycloak.userprofile.UserProfileProvider';

/** Sets the rule on `profile`'s firstName attribute; true when it changed something. */
export function requireFirstName(profile) {
  const attribute = profile.attributes.find((a) => a.name === 'firstName');
  if (!attribute) throw new Error('the user profile has no firstName attribute');
  if (JSON.stringify(attribute.required) === JSON.stringify(FIRST_NAME_REQUIRED)) return false;
  attribute.required = FIRST_NAME_REQUIRED;
  return true;
}

function applyToFile() {
  const raw = readFileSync(REALM_FILE, 'utf8');
  const realm = JSON.parse(raw);
  const component = realm.components[PROFILE_PROVIDER][0];
  const profile = JSON.parse(component.config['kc.user.profile.config'][0]);
  const changed = requireFirstName(profile);
  component.config['kc.user.profile.config'][0] = JSON.stringify(profile);
  writeFileSync(REALM_FILE, JSON.stringify(realm, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
  console.log(`realm file: firstName required ${changed ? 'set' : 'already set'}`);
}

async function applyToKeycloak() {
  const url = process.env.KEYCLOAK_URL ?? 'http://localhost:8081';
  const realm = process.env.KEYCLOAK_REALM ?? 'sportconnect';
  const tokenResponse = await fetch(`${url}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: process.env.KEYCLOAK_ADMIN ?? 'admin',
      password: process.env.KEYCLOAK_ADMIN_PASSWORD ?? 'admin',
    }),
  });
  if (!tokenResponse.ok) throw new Error(`admin login failed: ${tokenResponse.status}`);
  const token = (await tokenResponse.json()).access_token;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const call = async (path, init = {}) => {
    const response = await fetch(`${url}/admin/realms/${realm}${path}`, { ...init, headers });
    if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status} ${await response.text()}`);
    return response;
  };

  const profile = await (await call('/users/profile')).json();
  const changed = requireFirstName(profile);
  if (changed) await call('/users/profile', { method: 'PUT', body: JSON.stringify(profile) });

  const after = await (await call('/users/profile')).json();
  const stored = after.attributes.find((a) => a.name === 'firstName')?.required;
  if (JSON.stringify(stored) !== JSON.stringify(FIRST_NAME_REQUIRED)) throw new Error('firstName required did not take effect');
  console.log(`keycloak ${url} realm ${realm}: firstName required ${changed ? 'set' : 'already set'}`);
}

// Only when run directly, so a test can import requireFirstName.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode === 'file') applyToFile();
  else if (mode === 'api') await applyToKeycloak();
  else {
    console.error('usage: node realm-first-name-required.mjs <api|file>');
    process.exit(2);
  }
}
