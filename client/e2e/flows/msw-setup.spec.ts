import { expect, test } from '../mocks/test.ts';
import { mockAccessToken, mockUser } from '../mocks/fixtures.ts';
import { MOCK_SERVER_URL, SESSION_HEADER } from '../mocks/mockServerConfig.ts';

// Proves the standalone mock server (MSW-1) actually handles requests,
// before any consumer (AUTH-1/AUTH-8) exists to exercise it through real UI.
// Drives a raw POST through Playwright's request context (HF-25: a page `fetch` raced the app's own redirect) and
// checks the mock server's own request log
// (`/__mock/sessions/:id/requests`) — the server-side replacement for the
// old `response.fromServiceWorker()` check. That check stopped being
// meaningful once mocking moved out of the browser: there's no "did this
// reach a Service Worker" question left to ask (Vite's dev proxy sends
// `/api/**` straight to the mock server during e2e runs, nothing else is
// listening there to have "leaked" to) — the question now is "did the mock
// server's own handler actually run for this request."
//
// MSW-1: no more `page.evaluate('window.__mswReady')` before interacting —
// the mock server is already listening before the test starts, so there's
// no per-navigation setup handshake left to wait for.

const VERIFIER = 'v'.repeat(64);

test('MSW intercepts POST /api/auth/callback and returns the fixture', async ({ page, mockSessionId }) => {
  // HF-25: this used to `page.goto('/')` and `page.evaluate(fetch(...))`. The app signs out of nothing and redirects an unsigned visitor to the
  // Keycloak stand-in a moment after the first load, so the `evaluate` either died ("Execution context was destroyed") or, once it waited,
  // ran on the stand-in's origin and never reached the mock under this session. What the test proves is that the Vite proxy sends `/api/**`
  // to the mock server and its handler answers: Playwright's request context does that through the same `baseURL`, with the session header
  // set by hand (the context's extra headers are for the browser, not for this request).
  const response = await page.request.post('/api/auth/callback', {
    headers: { 'Content-Type': 'application/json', [SESSION_HEADER]: mockSessionId },
    data: { code: 'user-code', codeVerifier: VERIFIER },
  });
  const resultJson = (await response.json()) as {
    success: boolean;
    data: { accessToken: string; tokenType: string; user: { email: string; roles: string[] } };
  };

  const log = (await (
    await fetch(`${MOCK_SERVER_URL}/__mock/sessions/${encodeURIComponent(mockSessionId)}/requests`)
  ).json()) as Array<{ method: string; path: string }>;
  expect(log).toContainEqual(expect.objectContaining({ method: 'POST', path: '/api/auth/callback' }));

  expect(resultJson.success).toBe(true);
  expect(resultJson.data.accessToken).toBe(mockAccessToken);
  expect(resultJson.data.tokenType).toBe('Bearer');
  expect(resultJson.data.user.email).toBe(mockUser.email);
  expect(resultJson.data.user.roles).toEqual(mockUser.roles);
});

test('MSW returns 401 for a code it does not know', async ({ page }) => {
  await page.goto('/');

  const status = await page.evaluate(`
    fetch('/api/auth/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'not-a-code', codeVerifier: '${VERIFIER}' }),
    }).then((r) => r.status)
  `);

  expect(status).toBe(401);
});

test('MSW rejects /api/auth/refresh without a valid refresh cookie', async ({ page }) => {
  await page.goto('/');

  const status = await page.evaluate(`
    fetch('/api/auth/refresh', { method: 'POST' }).then((r) => r.status)
  `);

  expect(status).toBe(401);
});

// AUTH-14 / backend A26: logout is public and cookie-driven, so it answers 200 without a Bearer header.
test('MSW answers /api/auth/logout without an Authorization header', async ({ page }) => {
  await page.goto('/');

  const status = await page.evaluate(`
    fetch('/api/auth/logout', { method: 'POST' }).then((r) => r.status)
  `);

  expect(status).toBe(200);
});
