# Testing from a phone over Tailscale (dev)

Open the dev app from a phone (or any device) with real sign-in, on any network, without re-configuring when the IP changes.

**Why Tailscale and not the LAN IP.** The client's PKCE code (`client/src/features/auth/pkce.ts`) uses `crypto.subtle`, which a browser
only provides in a secure context (HTTPS or `localhost`). `http://192.168.x.x:5173` is not one, so sign-in fails there whatever Keycloak
says. `tailscale serve` gives the PC a stable `https://<pc>.<tailnet>.ts.net` name with a real certificate, reachable only from devices
signed in to your tailnet.

Not checked on a real phone yet: written 2026-12-17 from the code; the first run of this guide is the check.

## One-time

1. Install Tailscale on the PC and the phone, same account, VPN toggle on.
2. https://login.tailscale.com/admin/dns: **MagicDNS** on, **HTTPS Certificates** enabled (an account setting, not per device).
3. Your name is `<pc>.<tailnet>.ts.net`; below it is written `HOST`. `tailscale status` only shows the machine name (`<pc>`) and the
   account (`user@`, which is not the tailnet). Get the full name from `tailscale status --json` (the `DNSName` line, without the
   trailing dot) or from the admin DNS page (the tailnet name).
4. On the PC:
   ```
   tailscale serve --bg --https=443  http://localhost:5173    # the app (Vite)
   tailscale serve --bg --https=8443 http://localhost:8081    # Keycloak
   ```
   `tailscale serve status` lists them, `tailscale serve reset` removes them.

## Switch on / off

`infra/scripts/dev-phone-mode.sh on HOST` / `off` / `status` writes (or removes) one marked block in three git-ignored files and
touches nothing else in them (it never reads or prints `services/chat/.env`, which holds secrets), then recreates the Keycloak
container and checks that the issuer it advertises is the one the mode needs (`--no-recreate` skips that and only edits the files):

| File | Keys in the block |
|---|---|
| `infra/.env` | `KC_DEV_HOSTNAME=https://HOST:8443` |
| `client/.env.local` | `VITE_KEYCLOAK_URL=https://HOST:8443` |
| `services/chat/.env` | `KEYCLOAK_ISSUER_URI=https://HOST:8443/realms/sportconnect`, `KEYCLOAK_JWK_SET_URI=http://localhost:8081/realms/sportconnect/protocol/openid-connect/certs`, `CHAT_CORS_ALLOWED_ORIGIN=https://HOST` |

A variable already exported in the shell beats the chat `.env` (godotenv never overrides), so unset such ones too; the script
refuses to continue when `KC_DEV_HOSTNAME` is exported and disagrees with the mode.

Why the script recreates Keycloak: a running container keeps the `KC_HOSTNAME` it was created with, so after `off` the login page
kept redirecting to the Tailscale name until the container was recreated (found 2026-12-17).

Then, by hand (the script prints this list):

1. Backend env (IntelliJ run configuration or shell): `KEYCLOAK_ISSUER_URI=https://HOST:8443/realms/sportconnect` and
   `KEYCLOAK_REDIRECT_URI=https://HOST/auth/callback`. The other Keycloak URIs stay on `localhost` (the server is on the PC).
   On `off`, delete both.
2. Keycloak: done by the script (only by hand with `--no-recreate`: `docker compose -f infra/docker-compose.dev.yml up -d keycloak`).
3. Once per name: `DEV_APP_ORIGIN=https://HOST infra/scripts/apply-realm-dev-origin.sh`.
4. Restart the backend, the chat service and `pnpm dev`.

On the phone open `https://HOST`. Sign in again after switching: tokens issued before have the old `iss`. While phone mode is on,
signing in on the PC at `localhost` fails (the token `iss` no longer matches); use `https://HOST` on the PC too, or switch off.

## Picture uploads (no extra setup)

A picture upload is a browser `PUT` straight to MinIO on a URL the server signs, and the pictures come back as MinIO URLs, all
`http://localhost:9000/...`: on a phone `localhost` is the phone itself, and an `https` page may not call plain `http`, so uploads
failed over Tailscale (found 2026-12-23). Nothing to configure: `client/src/shared/lib/devStorageUrl.ts` rewrites those URLs in every
`/api` answer to `/dev-storage/...` on the page's own origin whenever the page is not on `localhost` (dev build only), and Vite
proxies `/dev-storage` to `localhost:9000` keeping `Host: localhost:9000`, which the signature covers. So no backend variable,
no extra `tailscale serve` rule, no MinIO CORS change. The server and MinIO need no change, and `localhost` and production are
untouched.

Checked 2026-12-23 against the real dev MinIO through a Vite proxy on a spare port: a read URL signed for `localhost:9000` passes
through it (404 NoSuchKey, the signature accepted), a URL signed for the proxy's own host is refused (403 SignatureDoesNotMatch),
and the proxy answers MinIO's health check. Not run on a real phone, and an upload to MinIO through the proxy was not run end to end.
Pictures served by the chat service's own answers are rewritten too (same client), but a MinIO URL stored inside a chat message
text would not be.

## Testing web push on the phone (CLIENT-PWA-2)

First run on a real iPhone 2026-12-28 (owner's word): a push arrived once the switch was on in the Home Screen app. The Safari-tab case,
Android and a real tap on a notification were not run.

The service worker is registered by the **production build only**, so `pnpm dev` shows no Notifications switch. Push needs a worker, the
server's VAPID keys and a device the push service can reach:

1. Make a key pair once: `node infra/scripts/generate-vapid-keys.mjs` (prints the three values; never commit them).
2. Backend env (IntelliJ run configuration or shell), next to the phone-mode ones: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
   `VAPID_SUBJECT` (a `mailto:` or `https:` address for the push services to reach you; do not use a personal address you do not want
   shown to them). Restart the backend. Without all three the server answers 503 `PUSH_NOT_CONFIGURED` and the switch is hidden.
3. Serve the production build instead of Vite: `cd client && pnpm build && pnpm preview` (port 4173; rebuild after changing phone mode, the
   Keycloak address in `client/.env.local` is baked in at build time), and point the app's `tailscale serve` rule at it (`tailscale serve
   reset`, then the same two rules as above with `http://localhost:4173` instead of `5173`). `vite preview` takes the proxy (`/api`,
   `/api/chat`, `/dev-storage`) and the `.ts.net` allowed hosts from the `server` section of `vite.config.ts` by default, so nothing else
   is needed; a "Blocked request" there means the name does not end in `.ts.net`.
4. On the phone open `https://HOST`, sign in, **Account settings, Notifications, switch on**, allow the permission.
5. **On an iPhone or iPad** open the page in Safari first, Share, **Add to Home Screen**, and open the app from the new icon: Safari tabs
   have no push at all (iOS 16.4 or later); the switch shows an "add it to your Home Screen first" hint until then. **Deleting the icon
   and adding it again is a new install**: iOS drops the permission and the subscription, the switch is off, and the old server row keeps
   answering 201 while nothing is shown. Turn the switch on again; an ordinary client update needs nothing.
6. To see a push, **close the app or put it in the background**: the server sends no push while the user has an open socket (the app
   open). Then make something happen from another account (a comment, a like, a friend request).

What a failed run usually is: the switch missing (no worker: a dev build, or the page is not served over https), a "blocked" line
(the browser permission was refused, change it in the site settings), nothing arrives (the app was still open, the app was re-added to the Home Screen and
the switch is off, the three variables are not all set, or the push service host is not on the server's allow-list: the backend log says which).

## When it fails

| Symptom | Cause |
|---|---|
| Backend log `Reject: 'https://HOST' origin is not allowed` | The server was started before `application-dev.yml` got the `ts.net` origins; restart it. |
| The login page (or its form post) redirects to the `ts.net` name after `off` | The Keycloak container still has the phone-mode `KC_HOSTNAME`; run `dev-phone-mode.sh off` (it recreates it) or `docker compose -f infra/docker-compose.dev.yml up -d keycloak`, then clear the `localhost` cookies once. |
| Sign-in page opens but sign-in fails right after, or "Invalid parameter: redirect_uri" | `apply-realm-dev-origin.sh` not run for this name, or `KEYCLOAK_REDIRECT_URI` on the backend is not `https://HOST/auth/callback`. |
| Every API call is 401 after sign-in | The backend's `KEYCLOAK_ISSUER_URI` differs from Keycloak's `iss`; compare with `issuer` in `http://localhost:8081/realms/sportconnect/.well-known/openid-configuration`. |
| "Blocked request. This host is not allowed" | Vite not restarted after `allowedHosts` was added, or the name does not end in `.ts.net`. |
| Sign-in dies at once with a `crypto.subtle` error | The page was opened over plain `http://` (a LAN IP). Use `https://HOST`. |
| Chat history loads but live messages do not arrive, or chat answers 401 | Chat service not restarted, or a shell variable overrides its `.env` block (`CHAT_CORS_ALLOWED_ORIGIN`, `KEYCLOAK_ISSUER_URI`). |
| A picture does not show or an upload fails on the phone, the network tab shows `localhost:9000` | The page is a dev build opened on a non-`localhost` name, so it should be `/dev-storage/...`: restart `pnpm dev` (the proxy entry is in `vite.config.ts`). The URL came from somewhere other than an `/api` answer (a MinIO URL typed into a post's text is not rewritten). |
| `tailscale serve` prints a link and no address | HTTPS Certificates is not enabled for the tailnet (step 2 above). |

## What lives where

- `infra/docker-compose.dev.yml`: `KC_HOSTNAME: ${KC_DEV_HOSTNAME:-http://localhost:8081}` and `KC_PROXY_HEADERS: xforwarded`.
- `client/vite.config.ts`: `server.allowedHosts: ['.ts.net']` (Vite refuses unknown Host headers), and the `/dev-storage` proxy to MinIO.
- `client/src/shared/lib/devStorageUrl.ts` + the response interceptor in `client/src/app/apiClient.ts`: the URL rewrite above.
- `server/src/main/resources/application-dev.yml`: `app.cors.allowed-origins` gains `https://*.ts.net` and `https://*.ts.net:8443`
  (CORS and the `/ws` socket read the same list). Without it every API call from the phone is rejected with
  "origin is not allowed" (found 2026-12-17, first run). Restart the server after pulling it.
- `infra/scripts/dev-phone-mode.sh`: the on/off switch above (tested 2026-12-17 on a temp copy of the three files: idempotent,
  other lines kept, bad host refused, shell override refused; `off` run for real against the localhost Keycloak and the issuer check
  passed; `on` not run for real yet).
- `infra/scripts/realm-dev-origin.mjs` / `apply-realm-dev-origin.sh`: adds the redirect URI, web origin and post-logout URI to
  `sportconnect-web`; `remove` takes them out. API only, never written to `sportconnect-realm.json`: the name is per developer.
- Chat needs no `serve` rule: the browser reaches it through Vite's `/api/chat` proxy (to `localhost:8090`), same origin as the app.
- Ports 443 and 8443 are Tailscale's, on the tailnet address only; they are not repo ports (`PORTS.md`).
