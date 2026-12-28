# Ports registry

One list of every TCP port SportConnect uses on a developer machine, in CI, and as a container port. **Before a new service, container, dev server or test harness picks a port, check this file, pick a free one, and add it here in the same change.** Two services on one default is silent until someone runs both: the chat service's default `:8081` was Keycloak's port for weeks after INFRA-13 added Keycloak, and `/api/chat` in dev quietly reached Keycloak (CHAT-19).

Last verified: 2026-10-16 (CHAT-17/19); the Oracle rows were added 2026-10-26 (INFRA-12; they describe the production box, now the A1 box since 2026-11-02, and they are the same on any box built from `infra/oracle`). MinIO rows 9000 and 9001 added 2026-12-14 (INFRA-34).

## Dev machine (host ports)

| Port | What | Defined in | Notes |
|---|---|---|---|
| 4173 | `vite preview` of the production build (the only place the service worker is registered: offline page, web push) | `client` (`pnpm preview`, Vite default) | by hand only, nothing starts it; CLIENT-PWA-1 and CLIENT-PWA-2 check the worker there |
| 5173 | Vite dev server (`pnpm dev`) | `client` (Vite default) | proxies `/api` → 8080, `/api/chat` → 8090 |
| 5174 | Vite dev server for Playwright `e2e` / `visual-regression` | `client/playwright.config.ts` | `--strictPort`; MSW-style mock backend, never the real one |
| 5175 | Vite dev server for the real-Keycloak e2e | `client/playwright.keycloak.config.ts` | allowed as a redirect origin by `redirect.spec.ts` |
| 5432 | Postgres + PostGIS (`sportconnect_dev`, `sportconnect_chat_dev`, `keycloak_dev`) | `infra/docker-compose.dev.yml` | |
| 5672 | RabbitMQ AMQP | `infra/docker-compose.dev.yml` | |
| 6006 | Storybook (client) | `client/package.json` | |
| 6007 | Storybook for the Keycloak theme; also the static server Playwright serves its build from | `client/keycloak-theme/package.json`, `client/playwright.config.ts` | |
| 6379 | Redis | `infra/docker-compose.dev.yml` | shared by Spring and chat (sync stream) |
| 8025 | Mailpit web UI | `infra/docker-compose.dev.yml` | |
| 1025 | Mailpit SMTP | `infra/docker-compose.dev.yml` | |
| 8080 | Spring Boot backend | `server/.../application-dev.yml` | |
| 8081 | Keycloak (dev Compose), admin/admin | `infra/docker-compose.dev.yml` | login pages, JWKS; scripts default to it (`KEYCLOAK_URL`) |
| 8082 | Keycloak for the real-Keycloak e2e (throwaway container) | `infra/scripts/run-keycloak-e2e.sh` (`KEYCLOAK_E2E_PORT`) | |
| 8090 | Chat service (Go) | `services/chat/internal/config/config.go` (`CHAT_HTTP_ADDR`) | not 8081 |
| 8091 | Keycloak for the credential-rotation test (throwaway container) | `infra/scripts/test-rotate-credentials.sh` (`ROTATE_TEST_KC_PORT`) | bound to `127.0.0.1`; admin password `old-admin-password-1` (test only) |
| 8092 | Mailpit SMTP that demands a login, for the credential-rotation test (throwaway container; container port 1025) | `infra/scripts/test-rotate-credentials.sh` (`ROTATE_TEST_SMTP_PORT`) | bound to `127.0.0.1`; user `sc-user` (test only) |
| 8093 | Stand-in for Google's token endpoint and GitHub's `/user`, for the credential-rotation test (a Node process) | `infra/scripts/test-rotate-credentials.sh` (`ROTATE_TEST_STUB_PORT`) | bound to `127.0.0.1` |
| 8094 | Keycloak for the realm-roles test (throwaway container) | `infra/scripts/test-realm-roles.sh` (`ROLES_TEST_KC_PORT`) | bound to `127.0.0.1`; admin password `roles-admin-password-1`; started and removed by the test (INFRA-25) |
| 8095 | Keycloak for the dev realm-roles tooling test (throwaway container, started twice) | `infra/scripts/test-realm-roles-dev.sh` (`ROLES_DEV_TEST_KC_PORT`) | bound to `127.0.0.1`; admin password `roles-dev-admin-password-1`; started and removed by the test (A37) |
| 8096 | PostGIS for the drop-roles-tables migration test (throwaway container) | `infra/scripts/test-drop-roles-tables.sh` (`DROP_TEST_PG_PORT`) | bound to `127.0.0.1`; password `drop-roles-test-1`; started and removed by the test (U27) |
| 8613 | RabbitMQ STOMP (host side of container 61613) | `infra/docker-compose.dev.yml` | deliberately not 61613, see below |
| 9000 | MinIO S3 API, the dev stand-in for Cloudflare R2 (INFRA-34) | `infra/docker-compose.dev.yml` (`minio`) | the media module's presigned PUT/GET go here in dev; minioadmin / minioadmin; switched off on the production box |
| 9876 | Playwright mock backend (MSW-style server) | `client/e2e/mocks/mockServerConfig.ts` (`MOCK_SERVER_PORT`) | |
| 15672 | RabbitMQ management UI (guest/guest) | `infra/docker-compose.dev.yml` | |
| 18081 | Local end of the SSH tunnel to the Oracle production box's Keycloak (`ssh -L 18081:127.0.0.1:8081 ubuntu@<box>`) | `infra/oracle/kc-prod.override.yml` (`KC_HOSTNAME_ADMIN`), `infra/oracle/scripts/set-master-frontend-url.sh` | admin console at `http://localhost:18081/admin/`; the number is baked into the sandbox realm (master `frontendUrl`), so change all three together. Not the dev Compose Keycloak (8081) |

Free and meant for the next service: **8097 to 8099** (take the next one in order and add the row).

## Container / production ports

| Port | What | Defined in | Notes |
|---|---|---|---|
| 8090 | Chat container | `services/chat/Dockerfile` (`EXPOSE`) | must match `CHAT_HTTP_ADDR`; INFRA-7 routes `/api/chat/**` to it |
| 8080 | Spring container | the server image | |
| 80, 443 | Caddy on the Oracle box (INFRA-12, INFRA-7): HTTPS for `yoursport.vn` and `auth.yoursport.vn`, 80 redirects | `infra/oracle/Caddyfile`, `infra/oracle/scripts/start-stack.sh` | the only public ports besides SSH (22); also open in the VCN security list and in Ubuntu's iptables (`box-prepare.sh`) |
| 8081 | Keycloak on the Oracle production box, published on `127.0.0.1` only (container 8080) | `infra/oracle/kc-prod.override.yml` | Caddy reaches it by container name; reached from outside only through the SSH tunnel (local port 18081, above) |
| 9000 | MinIO (dev only) | `infra/docker-compose.dev.yml`, switched off by profile `dev-only` in `infra/oracle/kc-prod.override.yml` | not published on the production box: it stores media in Cloudflare R2, which is reached outbound over HTTPS (INFRA-34) |
| 5432, 6379, 5672, 15672, 8613, 1025, 8025 | the backing services on the Oracle production box, published on `127.0.0.1` only | `infra/oracle/kc-prod.override.yml` | same numbers as the dev table; loopback binding is what keeps them off the internet (Docker NAT ignores Ubuntu's INPUT rules) |

Production reverse-proxy and Keycloak production ports are decided by INFRA-3/INFRA-14; record them here when they exist.

## Rules for picking a port

1. **Grep before choosing:** `git grep -n -E ":<port>\b|<port>:" -- . ':!documentation/sessions'` and read the table above. A port that is free in the repo can still be taken on your machine: `netstat -ano | findstr :<port>`.
2. **Stay out of the Windows dynamic ranges.** Hyper-V/WSL reserve blocks of high ports at boot, and a bind inside one fails at random (this is why STOMP is on 8613, not 61613). Check `netsh int ipv4 show excludedportrange protocol=tcp`; on 2026-10-16 the excluded blocks started at 49690, so anything below 49152 is safe, and so is the 8090 to 8099 band.
3. **One default, one place.** The port lives in the service's config default; every other file (Vite proxy, Dockerfile `EXPOSE`, README, CORS lists) follows it. When a default changes, `git grep` the old number.
4. **Test harness ports are real ports too:** give each Playwright project and mock server its own and use `--strictPort`, otherwise a stray process makes the runner poll the wrong server (documented in `client/playwright.config.ts`).
5. **Add the row in the same change** that introduces the port, and update the CORS origin lists (`server/.../application-dev.yml`, Keycloak web origins) when it is a browser-facing origin.
