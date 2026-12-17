// Dev only: lets one extra browser origin (a phone reaching the PC over Tailscale) sign in through the `sportconnect-web`
// client.
//
//   DEV_APP_ORIGIN=https://<pc>.<tailnet>.ts.net node infra/scripts/realm-dev-origin.mjs api     # add it to a running Keycloak
//   DEV_APP_ORIGIN=https://<pc>.<tailnet>.ts.net node infra/scripts/realm-dev-origin.mjs remove  # take it out again
//
// Run through infra/scripts/apply-realm-dev-origin.sh. Idempotent. API only, on purpose: unlike the other realm scripts there
// is no `file` mode, because the origin is one developer's own tailnet name and must never reach sportconnect-realm.json (the
// realm-change rule in CLAUDE.md is about the realm every environment shares; this entry is a per-machine dev setting).
//
// Adds three things to the client: `<origin>/*` as a valid redirect URI, `<origin>` as a web origin, and `<origin>/*` to the
// `post.logout.redirect.uris` attribute (a `##`-separated string). Existing entries are kept.
//
// Overrides: KEYCLOAK_URL (default http://localhost:8081), KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD (default admin/admin),
// KEYCLOAK_REALM (default sportconnect). The admin calls go to KEYCLOAK_URL, not to the advertised hostname, so they keep
// working while KC_DEV_HOSTNAME points elsewhere.
const CLIENT_ID = 'sportconnect-web';
const LOGOUT_ATTRIBUTE = 'post.logout.redirect.uris';

export function withEntry(list, entry) {
  return list.includes(entry) ? list : [...list, entry];
}

export function withoutEntry(list, entry) {
  return list.filter((item) => item !== entry);
}

function splitLogout(value) {
  return value ? value.split('##').filter(Boolean) : [];
}

export function normalizeOrigin(raw) {
  if (!raw) throw new Error('set DEV_APP_ORIGIN, e.g. https://my-pc.my-tailnet.ts.net');
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('DEV_APP_ORIGIN must be https (a phone needs a secure context for PKCE); got ' + raw);
  }
  return url.origin;
}

async function run(mode) {
  const origin = normalizeOrigin(process.env.DEV_APP_ORIGIN);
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
  const headers = {
    Authorization: `Bearer ${(await tokenResponse.json()).access_token}`,
    'Content-Type': 'application/json',
  };
  const found = await (await fetch(`${url}/admin/realms/${realm}/clients?clientId=${CLIENT_ID}`, { headers })).json();
  if (found.length !== 1) throw new Error(`client ${CLIENT_ID} not found in realm ${realm}`);
  const client = found[0];

  const change = mode === 'remove' ? withoutEntry : withEntry;
  const redirectUris = change(client.redirectUris ?? [], `${origin}/*`);
  const webOrigins = change(client.webOrigins ?? [], origin);
  const logoutUris = change(splitLogout(client.attributes?.[LOGOUT_ATTRIBUTE]), `${origin}/*`);

  const response = await fetch(`${url}/admin/realms/${realm}/clients/${client.id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      ...client,
      redirectUris,
      webOrigins,
      attributes: { ...client.attributes, [LOGOUT_ATTRIBUTE]: logoutUris.join('##') },
    }),
  });
  if (!response.ok) throw new Error(`PUT client -> ${response.status} ${await response.text()}`);
  const after = await (await fetch(`${url}/admin/realms/${realm}/clients/${client.id}`, { headers })).json();
  const present = after.redirectUris.includes(`${origin}/*`) && after.webOrigins.includes(origin);
  if (present !== (mode !== 'remove')) throw new Error(`${mode} did not take effect for ${origin}`);
  console.log(`keycloak ${url} realm ${realm} client ${CLIENT_ID}: ${mode === 'remove' ? 'removed' : 'allowed'} ${origin}`);
  console.log(`  redirectUris: ${after.redirectUris.join(', ')}`);
}

const mode = process.argv[2];
if (mode === 'api' || mode === 'remove') await run(mode);
else {
  console.error('usage: DEV_APP_ORIGIN=https://<host> node realm-dev-origin.mjs <api|remove>');
  process.exit(2);
}
