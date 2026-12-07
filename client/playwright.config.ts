import { defineConfig, devices } from '@playwright/test';
import { MOCK_SERVER_URL } from './e2e/mocks/mockServerConfig.ts';

/*
 * One Playwright install, two projects (see client/CLAUDE.md):
 *  - e2e:               functional user journeys, specs under e2e/flows/
 *  - visual-regression: screenshot diffing, specs under e2e/visual/
 *
 * Both projects depend on the standalone e2e mock server (MSW-1) — visual-
 * regression's specs seed an authenticated session and mock-internal empty
 * state the same way e2e's do (app-home-feed.spec.ts imports the same
 * test.ts/fixtures.ts), so it isn't independent of this even though its
 * screenshots are otherwise mock-data-only.
 */
export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }]],
  use: {
    // Deliberately not 5173 (plain `pnpm dev`'s port) — a distinct port means this
    // Playwright-managed server can never collide with a developer's own concurrent `pnpm dev`
    // session. See the webServer entry below for the matching `--port`/`--strictPort`.
    baseURL: 'http://localhost:5174',
    trace: 'on-first-retry',
    // Always headless — locally too. The e2e run is a routine Phase 5 gate on every
    // client ticket (see `.claude/commands/workon.md`), not an occasional debugging
    // session, so it should not steal window focus or depend on a display server.
    // For an actual debugging session, pass `--headed` (or `--ui`) on the CLI, which
    // overrides this.
    headless: true,
  },
  projects: [
    {
      name: 'e2e',
      testDir: './e2e/flows',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // AUTH-15: axe / overflow / Tab-order gate for the Keycloak-hosted pages, run against the
      // static theme Storybook (build it first: `pnpm build-theme-storybook`). Its own project so
      // the routine `pnpm e2e` never needs that build.
      name: 'theme',
      testDir: './e2e/theme',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'visual-regression',
      testDir: './e2e/visual',
      use: { ...devices['Desktop Chrome'] },
      // Stable, platform/test-agnostic snapshot paths: HF-10b's real-page test
      // must diff against the SAME committed baselines the reference spec
      // generates. Note: baselines are rendered on the OS that generated them
      // (currently Windows) — regenerate once on Linux when CI lands.
      snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
    },
  ],
  webServer: [
    {
      // AUTH-15: serves keycloak-theme/storybook-static for the `theme` project and the theme's
      // visual spec. /__health answers 200 even before the Storybook is built, so runs that never
      // touch the theme (`pnpm e2e`) are unaffected; the theme specs fail loudly instead.
      command: 'node e2e/mocks/staticServer.ts keycloak-theme/storybook-static 6007',
      url: 'http://localhost:6007/__health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node e2e/mocks/mockServer.ts',
      url: `${MOCK_SERVER_URL}/__mock/health`,
      // Never reuse: a mock server left over from an earlier run has the old handlers, so a new
      // handler answers 404 and the failure looks like an app bug (CLIENT-SESSION-68 lost about
      // ten minutes to it). With `false`, Playwright fails at once if the port is taken.
      reuseExistingServer: false,
    },
    {
      // Distinct port from plain `pnpm dev` (5173) — see the `use.baseURL` comment above. Calls
      // `vite` directly (not `pnpm dev -- --port ...`) — pnpm on this setup doesn't strip the
      // `--` separator before forwarding, so vite received a literal "--" arg and silently fell
      // back to its default port 5173, ignoring --port entirely (confirmed live). `--strictPort`
      // makes Vite fail loudly if 5174 is taken instead of its default behavior of silently
      // trying 5175/5176/... next, which historically caused Playwright to poll the *wrong*
      // server's health check while a stale process sat on 5174 (see docs/E2E_OVERVIEW.md).
      command: 'pnpm exec vite --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: !process.env.CI,
      // MSW-1: routes the app's own /api calls to the mock server instead of
      // the real backend, only for this Playwright-managed dev server —
      // plain `pnpm dev` run standalone never sets this, so it keeps
      // targeting :8080 (vite.config.ts's own fallback). CHAT-10: same
      // treatment for the separate /api/chat proxy entry — without this it
      // silently targeted a real chat service on :8090 that doesn't exist in
      // CI, so every chat request 404'd/connection-refused before this fix.
      // The chat MSW handlers (handlers/chat.ts) expect the bare,
      // prefix-stripped paths vite.config.ts's rewrite already produces —
      // the same shape whether the target is this mock server or the real
      // Go service.
      // CLIENT-BRAND-1: VITE_BRAND_DECORATION=off keeps the seasonal Santa hat out of every spec and baseline (it
      // would otherwise depend on the date the suite runs); the hat is proven by component tests with fixed dates.
      env: { VITE_API_PROXY_TARGET: MOCK_SERVER_URL, VITE_CHAT_PROXY_TARGET: MOCK_SERVER_URL, VITE_BRAND_DECORATION: 'off' },
      // Vite's HMR WebSocket proxy logs a "ws proxy error"/"ws proxy socket error" pair
      // (ECONNABORTED) to stderr basically every time Playwright's browser navigates/closes a
      // connection mid-flight — harmless (HMR isn't used in a headless e2e run at all), but
      // `stderr` defaults to `'pipe'`, so every one of those pairs streams into every test run's
      // terminal output. Found 2026-09-24 while tracing why routine e2e runs were costing far more
      // tokens than the actual pass/fail result should — this was the single biggest offender,
      // interleaving 40-60 lines of stack trace into `tail`-piped output regardless of window
      // size. `stdout` is left on its default (`'ignore'`) — unaffected either way.
      stderr: 'ignore',
    },
  ],
});
