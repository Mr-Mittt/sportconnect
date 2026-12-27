import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // CLIENT-PWA-1: builds src/sw.ts into /sw.js. The manifest is hand-written (public/manifest.webmanifest) and the worker is
    // registered by src/shared/lib/registerServiceWorker.ts in the production build only, so the dev server and the e2e runs never see it.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      manifest: false,
      injectManifest: { globPatterns: ['offline.html', 'icons/icon-192.png'] },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Phone testing over Tailscale (`tailscale serve` -> https://<pc>.<tailnet>.ts.net): Vite refuses any Host it does not know.
    allowedHosts: ['.ts.net'],
    proxy: {
      // Chat is a separate service (services/chat, Go + Postgres) the client talks to
      // directly — not proxied through Spring. Registered before the broader '/api' entry
      // below so it wins the match for this one path prefix. ws: true is required (the
      // string-shorthand form doesn't proxy WebSocket upgrades) — CHAT-7 needs it for
      // GET /api/chat/conversations/{id}/ws. rewrite strips the '/api/chat' prefix before
      // forwarding: the Go service's own router (internal/api/router.go) registers routes
      // as e.g. "POST /conversations/open/group/{groupId}", with no '/api/chat' prefix at
      // all — without this, every proxied request 404s at the Go service (confirmed live,
      // CHAT-8: this bug predates CHAT-8 itself, present since this proxy entry was first
      // added, and was masked because prior "live verification" always hit :8081 directly,
      // never through this actual dev proxy path a real browser uses).
      '/api/chat': {
        target: process.env.VITE_CHAT_PROXY_TARGET ?? 'http://localhost:8090',
        changeOrigin: true,
        ws: true,
        rewrite: (path) => path.replace(/^\/api\/chat/, ''),
      },

      // Dev phone testing over Tailscale: the object store (MinIO) through the app's own origin. The server hands out
      // http://localhost:9000/... URLs, which the client rewrites to /dev-storage/... when the page is not on localhost
      // (src/shared/lib/devStorageUrl.ts). changeOrigin keeps Host: localhost:9000, which the presigned signature covers.
      '/dev-storage': {
        target: 'http://localhost:9000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/dev-storage/, ''),
      },

      // Forward API calls to the Spring Boot backend during development.
      // MSW-1: Playwright's webServer array sets VITE_API_PROXY_TARGET to
      // the standalone e2e mock server's URL for the `e2e`/`visual-regression`
      // projects only (playwright.config.ts) — plain `pnpm dev` outside
      // Playwright always targets the real backend, unaffected.
      '/api': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080',

      // NTF-3: STOMP live-delivery WebSocket endpoint, same backend as '/api'
      // (unlike '/api/chat' above, this one IS proxied through Spring — it's
      // the monolith's own WebSocket endpoint, not a separate service).
      // ws: true is required the same way it is for '/api/chat' — the
      // string-shorthand proxy form doesn't forward WebSocket upgrades.
      '/ws': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080',
        ws: true,
      },

      // SPORT-4: Sport.iconUrl is a real backend-served static asset
      // (sport-impl's WebConfig, '/images/**' -> classpath:/images/), returned
      // by GET /api/sports as a server-relative path — without this, an
      // <img src={iconUrl}> 404s against the Vite dev server's own origin
      // instead of reaching the backend that actually serves it. Same target
      // resolution as '/api' (real backend in plain `pnpm dev`, the e2e mock
      // server under Playwright — mockServer.ts serves this path with real
      // static files for that case, see its own comment).
      '/images': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8080',
    },
  },
});
