// A38: live check that the first name is required, against the dev Keycloak (the realm must have had
// apply-realm-first-name-required.sh run). It drives the real register and sign-in pages over HTTP, as a browser does.
//
//   node infra/scripts/verify-first-name-required.mjs
//
// Checks: the profile marks firstName required for the `user` role only; the register page refuses an empty first name
// (and creates no user) and accepts one; an account with no first name (made through the admin API, as an old account or
// a Google sign-in without a first name would be) is stopped at sign-in by "Update Account Information" and let through
// once it has one; and the admin API itself (what the backend uses for the email change, U26) is not refused for it.
//
// Creates users named a38-<run>-*@example.test and deletes them at the end (also on failure). Exit code 1 if any check
// fails. Overrides: KEYCLOAK_URL (default http://localhost:8081), KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD (default
// admin/admin), KEYCLOAK_REALM (default sportconnect). Needs Node 18+.
import crypto from 'node:crypto';

const URL_BASE = process.env.KEYCLOAK_URL ?? 'http://localhost:8081';
const REALM = process.env.KEYCLOAK_REALM ?? 'sportconnect';
const OIDC = `${URL_BASE}/realms/${REALM}/protocol/openid-connect`;
const CLIENT_ID = 'sportconnect-web';
const REDIRECT_URI = 'http://localhost:5173/auth/callback'; // only has to be a registered redirect; nothing listens
const PASSWORD = 'A38-check-password-1';
const RUN = crypto.randomBytes(3).toString('hex');
const email = (tag) => `a38-${RUN}-${tag}@example.test`;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`);
};

// --- admin API -----------------------------------------------------------------------------------------------------
const adminToken = async () => {
  const response = await fetch(`${URL_BASE}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: process.env.KEYCLOAK_ADMIN ?? 'admin',
      password: process.env.KEYCLOAK_ADMIN_PASSWORD ?? 'admin',
    }),
  });
  if (!response.ok) throw new Error(`admin login failed: ${response.status}`);
  return (await response.json()).access_token;
};
const admin = async (path, init = {}) =>
  fetch(`${URL_BASE}/admin/realms/${REALM}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await adminToken()}`, 'Content-Type': 'application/json' },
  });
const usersWhere = async (query) => (await admin(`/users?${query}&briefRepresentation=false`)).json();

// --- scripted pages ------------------------------------------------------------------------------------------------
const cookieHeader = (jar) => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
const absorb = (jar, response) => {
  for (const line of response.headers.getSetCookie?.() ?? []) {
    const [pair] = line.split(';');
    const [name, ...rest] = pair.split('=');
    jar.set(name.trim(), rest.join('='));
  }
};
const unescapeContext = (html, key) => {
  const raw = new RegExp(`"${key}":\\s*"([^"]+)"`).exec(html)?.[1];
  return raw === undefined ? undefined : JSON.parse(`"${raw}"`).replace(/&amp;/g, '&');
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const authUrl = (verifier) => {
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return (
    `${OIDC}/auth?client_id=${CLIENT_ID}&response_type=code&scope=openid&code_challenge=${challenge}` +
    `&code_challenge_method=S256&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`
  );
};
const codeFrom = (response) => {
  const location = response.headers.get('location') ?? '';
  return location.startsWith(REDIRECT_URI) ? new URL(location).searchParams.get('code') : null;
};
const post = (action, jar, fields) =>
  fetch(action, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookieHeader(jar) },
    body: new URLSearchParams(fields),
  });

/** Submits the register page; {ok} when Keycloak redirected back with a code, else {html} with the page's text. */
async function register(fields) {
  const jar = new Map();
  const login = await fetch(authUrl(crypto.randomBytes(32).toString('base64url')));
  absorb(jar, login);
  const registrationUrl = new URL(unescapeContext(await login.text(), 'registrationUrl'), URL_BASE).href;
  const page = await fetch(registrationUrl, { headers: { Cookie: cookieHeader(jar) } });
  absorb(jar, page);
  const action = new URL(unescapeContext(await page.text(), 'registrationAction'), URL_BASE).href;
  const submit = await post(action, jar, { lastName: 'Check', password: PASSWORD, 'password-confirm': PASSWORD, ...fields });
  if (codeFrom(submit)) return { ok: true };
  return { ok: false, html: text(await submit.text()) };
}

/**
 * Signs in with email + password. {code} when it went straight through; {profilePage: true, finish(fields)} when Keycloak
 * stopped it on "Update Account Information", finish() submits that page and returns the code (or null).
 */
async function signIn(typed) {
  const jar = new Map();
  const page = await fetch(authUrl(crypto.randomBytes(32).toString('base64url')));
  absorb(jar, page);
  const action = new URL(unescapeContext(await page.text(), 'loginAction'), URL_BASE).href;
  const submit = await post(action, jar, { username: typed, password: PASSWORD, credentialId: '' });
  absorb(jar, submit);
  const code = codeFrom(submit);
  if (code) return { code };
  const next = submit.headers.get('location');
  const followed = next ? await fetch(new URL(next, URL_BASE).href, { headers: { Cookie: cookieHeader(jar) }, redirect: 'manual' }) : submit;
  absorb(jar, followed);
  const html = await followed.text();
  const profileAction = unescapeContext(html, 'loginAction');
  if (!profileAction || !/name=\\?"firstName\\?"|"firstName"/.test(html)) return { code: null, html: text(html) };
  return {
    profilePage: true,
    finish: async (fields) => codeFrom(await post(new URL(profileAction, URL_BASE).href, jar, fields)),
  };
}

const created = [];
async function adminCreate(tag, extra = {}) {
  const response = await admin('/users', {
    method: 'POST',
    body: JSON.stringify({
      username: email(tag),
      email: email(tag),
      enabled: true,
      emailVerified: true,
      credentials: [{ type: 'password', value: PASSWORD, temporary: false }],
      ...extra,
    }),
  });
  const [user] = await usersWhere(`email=${encodeURIComponent(email(tag))}&exact=true`);
  if (user) created.push(user.id);
  return { status: response.status, user };
}

async function main() {
  // 1. the profile
  const profile = await (await admin('/users/profile')).json();
  const firstName = profile.attributes.find((a) => a.name === 'firstName');
  check('the profile marks firstName required for the user role only', JSON.stringify(firstName?.required) === '{"roles":["user"]}', JSON.stringify(firstName?.required));
  check('lastName is still optional', profile.attributes.find((a) => a.name === 'lastName')?.required === undefined);

  // 2. the register page
  const empty = await register({ email: email('empty'), firstName: '' });
  check('register with an empty first name is refused', !empty.ok, 'it was accepted');
  check('the refusal is shown on the page', !empty.ok && /Please specify this field|Vui lòng nhập tên|first name/i.test(empty.html), empty.html?.slice(0, 200));
  const [leaked] = await usersWhere(`email=${encodeURIComponent(email('empty'))}&exact=true`);
  check('no user was created by the refused registration', leaked === undefined);
  if (leaked) created.push(leaked.id);

  const blank = await register({ email: email('blank'), firstName: '   ' });
  check('register with a blank first name is refused', !blank.ok, 'it was accepted');
  const [leakedBlank] = await usersWhere(`email=${encodeURIComponent(email('blank'))}&exact=true`);
  if (leakedBlank) created.push(leakedBlank.id);

  const good = await register({ email: email('good'), firstName: 'Lan' });
  check('register with a first name succeeds', good.ok, good.html?.slice(0, 200));
  const [goodUser] = await usersWhere(`email=${encodeURIComponent(email('good'))}&exact=true`);
  if (goodUser) created.push(goodUser.id);
  check('the first name is stored', goodUser?.firstName === 'Lan', goodUser?.firstName);

  // 3. the admin API is not bound by the rule (the backend's email change, U26, uses it)
  const bare = await adminCreate('bare');
  check('the admin API still creates a user with no first name', bare.status === 201, String(bare.status));
  if (bare.user) {
    const update = await admin(`/users/${bare.user.id}`, { method: 'PUT', body: JSON.stringify({ ...bare.user, email: email('bare2'), username: email('bare2') }) });
    check('the admin API still updates a user with no first name (the email change)', update.status === 204, String(update.status));
  }

  // 4. an account with no first name is stopped once at sign-in, then goes through
  const second = await adminCreate('stopped');
  if (second.user) {
    const first = await signIn(email('stopped'));
    check('an account with no first name is stopped at sign-in on "Update Account Information"', first.profilePage === true, first.html?.slice(0, 200));
    if (first.profilePage) {
      const done = await first.finish({ username: email('stopped'), email: email('stopped'), firstName: 'Minh', lastName: 'Tran' });
      check('it signs in once it has a first name', done !== null);
      const [after] = await usersWhere(`email=${encodeURIComponent(email('stopped'))}&exact=true`);
      check('the first name is saved', after?.firstName === 'Minh', after?.firstName);
      const again = await signIn(email('stopped'));
      check('the next sign-in goes straight through', Boolean(again.code), JSON.stringify(again).slice(0, 200));
    }
  }
}

try {
  await main();
} finally {
  for (const id of created) await admin(`/users/${id}`, { method: 'DELETE' });
  const stray = (await usersWhere(`search=a38-${RUN}`)) ?? [];
  for (const user of stray) await admin(`/users/${user.id}`, { method: 'DELETE' });
}
if (failures > 0) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
