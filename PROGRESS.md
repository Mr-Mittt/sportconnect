# SportConnect — Project Progress

Synthesized from all markdown documentation files. Last updated: June 2026.

---

## 1. Project Overview & Vision

> **SportConnect is the app for sports groups — find them, run them, fill your sessions, and connect with players.**

**Target user:** Casual sports player who belongs to one or more groups/clubs and currently uses WhatsApp + Facebook groups + spreadsheets to organize their sporting life.

**The two pains it solves:**
1. Existing tools aren't built for sports groups — no session management, no slot filling, no sport-specific filters
2. No single app supports the individual player's sports identity across groups, sessions, and equipment

**Day-1 differentiator:** A sports group can fill an empty session slot from outside their group, with the right player, in one post — with sport-specific filters (skill, position, gender, equipment).

**Identity:** Community-first product centered on the group/club experience. Booking and marketplace features are V2+.

**User types:** Player · Group Owner / Admin · Facility Vendor (V2) · Platform Admin

**Core feature — The Calling System:**
| Type | Who posts | Purpose |
|---|---|---|
| Session Calling | Group | Fill an empty slot in an upcoming session |
| Game Calling | Player | Find a session/game to join |
| Group Finding | Player | Find a group to join |
| Player Finding | Group | Recruit new permanent members |

**Phase roadmap:** MVP (groups + social + calling system) → V2 (geo-discovery + equipment trading + facility booking) → V3 (mobile app + payments + tournaments)

Full details: [`documentation/md/IDEA.md`](documentation/md/IDEA.md)

---

## 2. Architecture Decisions (Final Choices)

### 2.1 Platform Type
- **Decision:** Full social sports network, not just a booking platform.
- **Rejected:** Simple facility booking app — too narrow, no community moat.

### 2.2 Authentication
- **Decision:** Custom JWT (Spring Security + JJWT 0.12.x), stateless, interface-based for future Keycloak migration.
- **Rejected:** Keycloak — complex infrastructure, steep learning curve, overkill for MVP.
- **Migration path preserved:** `AuthService` is interface-based; a `KeycloakAuthenticationService` can be swapped in via `@ConditionalOnProperty`.

### 2.3 Module Architecture
- **Decision:** Gradle multi-module with strict api/impl split per domain. Each domain has a `-api` module (interfaces + DTOs only) and an `-impl` module (entities, repos, services, controllers). The `server` module is the assembly point.
- **Dependency rule:** `common → [domain]-api → [domain]-impl → server`
- **Rationale:** Clean boundaries, independent testability, future microservices extraction path.

### 2.4 Database
- **Decision:** PostgreSQL (primary) + Redis (cache + refresh token storage + pub/sub).
- **Rejected:** MongoDB — no ACID guarantees, weaker relational query support, unnecessary schema flexibility for this use case.
- **PostGIS** used for geospatial queries (user location, partner/facility proximity).
- **Redis research:** See `documentation/md/REDIS_RESEARCH.MD` — covers pub/sub, TTL-based token storage, AOF vs RDB persistence, stale cache correction, and microservice Redis topology decisions.
- **Redis current state:** Active for like/comment counters in `post-impl` only. Refresh tokens still in Postgres (`refresh_tokens` table). Migration to Redis is backlog ticket A1 in `modules/auth/docs/BACKLOG_MVP.md`.

### 2.5 Booking Verification
- **Decision:** Database-based cryptographic tokens with QR codes and immutable transfer history (blockchain-inspired, not actual blockchain).
- **Rejected:** Ethereum/NFT blockchain — requires crypto wallets, gas fees, bad UX for general public.
- **Transfer history immutability** enforced via PostgreSQL rules.

### 2.6 Routing
- **Decision:** Path-based routing (`/app`, `/vendor`, `/admin`) with in-app sport filtering.
- **Rejected:** Sport-specific subdomains — harder to manage, no MVP benefit.

### 2.7 Mobile Strategy
- **Decision:** Web-first (React 18 + Tailwind), then React Native (Phase 4/5).
- **Code sharing target:** 60–70% between web and React Native.
- **Push notifications (confirmed 2026-08-17, at NTF-3 pickup):** Firebase Cloud Messaging, for the
  mobile app specifically — an OS-level, backgrounded/closed-app delivery mechanism that a web
  WebSocket session structurally cannot provide (iOS forbids background WebSocket connections
  outright). This is not a replacement for the web client's STOMP-over-RabbitMQ live delivery
  (`modules/notification`'s NTF-3) — the two are complementary, scoped to different reachability
  cases. Not yet scoped as a ticket; full rationale and open implementation questions in
  `documentation/md/vision/NOTIFICATION_MODULE_VISION.md`'s hybrid-delivery decision and open
  questions.

### 2.8 Payment
- **Decision:** Stripe Connect (platform aggregator model), 10% commission, escrow for equipment marketplace, weekly vendor payouts.

### 2.9 MVP Phase Order (revised after competitive analysis)
- **Final decision:** Partner Finding + Booking first (unique differentiation, revenue from day 1), then Social Feed, then Equipment Marketplace.
- **Rejected original order:** Social feed first — competes directly with Strava with no differentiation for 16 weeks, no revenue.
- **What was actually built first:** Social feed and groups (implemented before partner/booking).

### 2.10 Sport Thumbnails
- **Decision:** Embedded PNG resources in `sport-impl` for MVP; migrate to S3 + CloudFront for production.
- V013 migration updates sports with `icon_url` paths.

### 2.11 Resource Access — Availability vs. Visibility Gates
- **Decision (2026-08-10, design only, not yet implemented):** any domain with per-item read/write
  rules on a resource answers two separate questions, in order — is it **available** (existence/
  lifecycle, unavailable → `NotFoundException`), then is it **visible** to this caller (authorization,
  not-visible → `ForbiddenException`). Every such resource implements a new shared-shape-only
  interface, `common`'s `ResourceGate<T>` (two boolean methods + a `require()` default) — service-impl
  layer, no shared logic across domains, each domain's own cross-domain `-api` calls compose the
  check (e.g. a `Post`'s availability checking its parent `Group`'s active status via `group-api`).
  Full design, code sketches, and rationale: `documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md`.
  Summarized as a durable rule in root `CLAUDE.md`'s "Resource access" section.
- **Rejected, then reversed 2026-08-12 (twice):** a session's discussion thread modeled as a `Post`
  (`PostType.SESSION_POST`) to reuse comment/like/cache infra for free — originally rejected as a
  stronger form of something `SESSION_COMMENTS_VISION.md` already rejected, on the grounds that it
  would weld `session-impl` to `post-impl` at the schema level and require a bidirectional `-api`
  dependency. Reopened and accepted for **SESSION-10** after direct discussion with the user — an
  interim pass built exactly the bidirectional shape the ADR warned about (justified at the time
  since `group-impl` ↔ `post-impl` already has the same shape via B3/B9), then was replaced
  same-day with a stricter **one-way** design at the user's request: `post-impl` carries zero
  dependency on `session-api`, a `SESSION_POST` is unconditionally invisible via `/api/posts/**`
  for every caller, and `session-impl` reaches `post-impl`'s comment infra only through internal
  bypass methods it alone calls, after its own `SessionGate` authorizes the caller. See §3's Session
  module entry and `modules/session/docs/MVP/SESSION-10_SESSION_POST_COMMENTS.md` for the full path.
  Also rejected, unchanged: a fully generic annotation/AOP visibility framework (no reusable logic
  across domains to justify the ceremony) and controller-layer/query-only checks.
- **Concrete bugs found while designing this:** `GroupServiceImpl.isGroupMember/isGroupOwner/
  isGroupAdmin` never check `group.isActive` — a former member of a soft-deleted group can still pass
  every one of these checks (8 call sites in `post-impl`, 1 in `session-impl`); fix belongs in
  `group-impl` at the source, not per-caller. Also: `post-impl` inconsistently throws
  `BadRequestException` (A2) vs. `ForbiddenException` (A3) for the same category of access denial —
  to be standardized on `ForbiddenException` going forward via this gate's convention.
- **Delta on `SESSION_COMMENTS_VISION.md`:** a group-linked session's comment thread (SESSION-10,
  `DONE` 2026-08-12) should also be visible to group members, not just `SessionParticipant`s — the
  vision doc's original decision was participant-only even for group-linked sessions.
- **Tickets filed (2026-08-11):** `group-impl` **B18** (active-group fix), `common` **C2**
  (`ResourceGate<T>`), `post-impl` **A14** redesigned against this ADR, `session-impl` **SESSION-10**
  gating redesigned to build against it from the start (including the group-member widening delta).
  See the ADR's §9 for detail.
- **C2 (2026-08-11):** `ResourceGate<T>` implemented in `modules/common` exactly per the ADR §4 shape
  — `isAvailable`/`isVisibleTo` plus a `require()` default throwing `NotFoundException`/
  `ForbiddenException` in that fixed order; zero domain dependency, no logic, shape only. `DONE`.
  Details: `modules/common/docs/MVP/C2_RESOURCE_GATE.md`. `PostGate` implemented 2026-08-12
  (`post-impl` A14, `modules/social/post-impl/docs/MVP/A14_POST_RESOURCE_GATE.md`). SESSION-10
  (2026-08-12) *does* implement the standalone `SessionGate` this ADR originally specced — an
  interim design routed gating through `PostGate` calling into `session-api` instead, but was
  replaced same-day per the reversal note above.

---

## 3. What Is Fully Implemented

### 3.1 Backend Modules (all building successfully)

#### `modules:common`
- `ApiResponse<T>` — standard wrapper for all REST responses
- Shared exceptions: `ResourceNotFoundException`, `BadRequestException`, `UnauthorizedException`
- **C1 (2026-07-03):** Global exception handler — new `GlobalExceptionHandler` (`@RestControllerAdvice`) maps all 5 shared exception types to their correct HTTP status (400/403/401/404) plus `MethodArgumentNotValidException` → 400 with field-level errors and a catch-all `Exception` → 500 (no leaked details), all wrapped in `ApiResponse`; before this fix, every one of these fell through to Spring's default 500 across the **entire application** since none had a handler or `@ResponseStatus`; auto-registered via component scan, zero changes needed at any of the ~100+ existing throw sites; first test infrastructure of any kind added to `modules/common` (MockMvc standalone setup, 7 new Spock tests)
- **C2 (2026-08-11):** `ResourceGate<T>` — shared availability/visibility check shape (`com.sportconnect.common.access`), two boolean methods (`isAvailable`, `isVisibleTo`) plus a `require()` default enforcing availability-before-visibility and the `NotFoundException`/`ForbiddenException` convention; zero domain dependency, no shared logic, `modules/common` has never imported a domain type here. See `documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md`.
- **C3 (2026-08-17):** Generic transactional-outbox mechanism (`com.sportconnect.common.outbox`) — `OutboxEvent` `@MappedSuperclass` (eventType/payload/status/attemptCount/timestamps, no table of its own) + `OutboxRelay<T>`, a reusable poll-publish-mark-sent component each domain instantiates from its own `@Scheduled` job (same shape as `session-impl`'s `SessionGenerationJob`), publishing via `RabbitTemplate` with publisher confirms. First JPA entity and first RabbitMQ dependency in `modules/common`; added a `rabbitmq` service to `infra/docker-compose.dev.yml` and `spring.rabbitmq.*` config to all three `application*.yml` profiles. No exchange/queue topology declared — that stays NTF-2's job. Prerequisite for `post-impl` B7, `group-impl` B21, `session-impl` SESSION-15, `user-impl` U13. See `modules/common/docs/MVP/C3_TRANSACTIONAL_OUTBOX.md`.
- **C4 (2026-09-03):** Map swallowed Spring MVC exceptions to their real HTTP status — `GlobalExceptionHandler` now `extends ResponseEntityExceptionHandler`, so a request that can't be dispatched/bound no longer collapses to the `@ExceptionHandler(Exception.class)` catch-all's generic 500: no route → **404**, wrong method → **405**, unsupported/absent `Content-Type` → **415**, unacceptable `Accept` → **406**, unreadable JSON body → **400**, un-bindable `@PathVariable` type → **400** (`MissingPathVariableException` stays 500 — a genuine mapping bug — but now `ApiResponse`-wrapped + logged). A single `handleExceptionInternal` override swaps Spring's `ProblemDetail` body for `ApiResponse.error(<generic per-status message>)` (never `ex.getMessage()` — could leak the path/header/parser detail); a body a specific override already built (the field-map `MethodArgumentNotValidException`, the `"<name> is required"` `MissingServletRequestParameterException` — both re-expressed as `@Override`s of the base `protected` methods rather than `@ExceptionHandler` re-declarations, which would throw "Ambiguous @ExceptionHandler" at startup) is passed through untouched. The 5 business-exception handlers and the `Exception`→500 fallback are unchanged. **Widened at pickup** from the filed "`NoResourceFoundException` → 404 only" (user decision) — C1 had already had to hand-patch two of these back one at a time. Found by sport A22's Phase 5 smoke test. 4 new `GlobalExceptionHandlerSpec` cases + new `GlobalExceptionMappingIntegrationTest` (5 cases through the real pipeline). Green: `:modules:common:test`, full `:server:test`, live smoke. See `modules/common/docs/MVP/C4_NO_RESOURCE_FOUND_MAPS_TO_404.md`.
- **MVP backlog:** 4 tickets (C1–C4) in `modules/common/docs/BACKLOG_MVP.md`, all **`DONE`**

#### `modules:auth:auth-api` + `modules:auth:auth-impl`
- JWT access + refresh token generation/validation (JJWT 0.12.x)
- `RefreshToken` entity stored in database (UUID user reference, no circular JPA dependency)
- `JwtAuthenticationFilter` — extracts and validates Bearer tokens
- `JwtAuthenticationEntryPoint` — 401 JSON responses
- `SecurityConfig` — stateless, CORS for localhost:3000/5173, public endpoints configured
- `AuthController` endpoints: `POST /api/auth/register`, `/login`, `/refresh`, `/logout`, `/verify-email`, `/forgot-password` (placeholder), `/reset-password`
- `EmailVerificationService`, `PasswordResetService`, `EmailService`
- **A6 (2026-08-10, `DONE`, `modules/auth/docs/MVP/A6_DROP_AUTH_TABLES_USER_ID_FKS.md`):** dropped the
  3 cross-domain DB-level FKs found in the 2026-08-10 sweep (following post-impl's A13
  precedent) — `email_verifications_user_id_fkey`, `password_reset_tokens_user_id_fkey`,
  `refresh_tokens_user_id_fkey` — via `V044__drop_auth_tables_user_id_fks.sql`. Schema-only;
  confirmed no code path relies on `ON DELETE CASCADE` (`UserServiceImpl.deleteUser` is a soft
  delete).
- **A8 (2026-10-05, `DONE`, `modules/auth/docs/MVP/A8_STRUCTURED_ERROR_CODES_ON_APIRESPONSE_ERROR.md`):**
  error-handling Phase B audit of auth. 12 user-reachable throw sites now carry registered
  `errorCode`s (`EMAIL_ALREADY_REGISTERED`, `INVALID_CREDENTIALS`, the refresh/verify/reset token codes),
  registered in `documentation/md/ERROR_CODES.md`; register's duplicate email moved 400 → 409
  (`ConflictException`), every other status and all message text unchanged. New
  `AuthErrorCodesIntegrationTest` (12 tests). Found that `ACCOUNT_DEACTIVATED` on refresh is
  unreachable (the user lookup throws a 404 first), kept as is by user decision and filed as A9.
- **A7 (2026-10-08, `DONE`, `modules/auth/docs/MVP/A7_AUDIT_PUBLIC_API_SURFACE_AND_REMOVE_UNUSED_ENDPOINTS.md`):**
  audit of the public API surface. `/api/auth/**`, `/api/sports/**` and the hashtag reads were blanket
  `permitAll` since the initial commit; the public surface is now an explicit list (7 `POST /api/auth/*`
  paths + reference data + infrastructure), so a new endpoint defaults to authenticated. `/api/sports/**`
  and the hashtag reads (no anonymous client caller) now answer an anonymous caller 401 instead of a
  handler-level 403 / 200. No endpoint deleted. New `PublicSurfaceAccessIntegrationTest`; 8 existing IT
  assertions updated; full `:server:test` green (535). Filed INFRA-10 (Swagger/`oauth-token` exposure in deployed environments). Also moved
  A5 (rate limiting) to `BACKLOG_V1.md` (user decision: not much user in MVP).
- **A9 (2026-10-09, `DONE`, `modules/auth/docs/MVP/A9_REFRESH_INACTIVE_USER_DEAD_BRANCH_AND_404_LEAK.md`):**
  deactivation is reversible by the user. Login with the correct password of a deactivated account now
  answers 401 `ACCOUNT_DEACTIVATED` (no tokens); new public `POST /api/auth/reactivate` re-verifies the
  credentials, re-activates and logs in; refresh for a deactivated user is the generic
  `REFRESH_TOKEN_EXPIRED_OR_REVOKED` (was a 404 leaking the user id); a deactivated email still blocks
  register (409) and forgot/reset password stays allowed without re-activating (rule recorded in A10).
  `verifyPassword` replaced by `verifyCredentials`. New `AccountReactivationIntegrationTest` (9); full
  `:server:test` green (544). Client follow-up filed as AUTH-10.
- **Email backlog:** `modules/email/docs/BACKLOG_MVP.md` (E1 local Mailpit, E2 production delivery; INFRA-11 deployed secrets) — all `TODO`.
- **Hosting reopened (2026-10-13, `infra/documentation/MVP/INFRA-12_SPIKE_ORACLE_ALWAYS_FREE_HOSTING.md`):** the 1 GB AWS free-tier box cannot also hold Keycloak or RabbitMQ, so Oracle Cloud Always Free (Arm A1, 2 OCPU / 12 GB per Oracle's page) is proposed as the host. `INFRA-3_HOSTING_DECISION.md` carries a proposed amendment; INFRA-12 (spike, `TODO`) measures capacity, arm64 images, memory, reclamation, backups and deploy credentials, and gates INFRA-3..6. No decision yet on Keycloak vs custom JWT (auth A15/A18/A19 stay on hold)
- **Hosting built on Oracle (INFRA-3 done 2026-10-28, `infra/documentation/MVP/INFRA-3_HOSTING_DECISION.md`):** INFRA-12 chose Oracle Cloud on x86 (`VM.Standard.E3.Flex`, paid from the trial credit; A1 later when capacity exists) running Docker Compose with Caddy, server, chat, Postgres, Redis, RabbitMQ, Keycloak (production mode) and Mailpit. A fresh box was built twice from the runbook and now serves `https://yoursport.vn` and `https://auth.yoursport.vn`; sign-in with a password and with Google works on restored accounts. Nightly backup (systemd timer, 02:00 Vietnam) of the three databases and the Caddy certificates to a private Object Storage bucket, 7-day lifecycle, restore from the bucket proven with real data. Names in `INFRA-3_ORACLE_RESOURCES.md`, step log in `INFRA-3_ORACLE_REBUILD_LOG.md`. Open: INFRA-12 (A1 retry, idle reclamation, latency, Brevo key rotation), INFRA-4..9 and INFRA-14, monitoring ticket not filed
- **Server image and versioning (INFRA-4 done 2026-10-28, `infra/documentation/MVP/INFRA-4_SERVER_DOCKERFILE_GHCR_PUBLISH_WORKFLOW.md`):** `server/Dockerfile` (multi-stage, non-root, `prod` profile, health check) and `.github/workflows/server-image.yml`. One monolith version in the root `gradle.properties`, stamped into the jar (`buildInfo`), the image labels and Swagger; a release is a merged PR that raised the version (`infra/scripts/server-version.sh bump`, default minor): it pushes `:X.Y.Z` and `:latest` and tags `server-vX.Y.Z`; every other server-affecting merge pushes `:sha-<short>` and `:edge`; retention keeps releases plus the newest 10 builds. Built, booted against the dev stack and script-tested locally; the real GHCR push, release and retention are INFRA-15. The box does not pull it yet (INFRA-6).
- **Client image (INFRA-5 done 2026-10-28, `infra/documentation/MVP/INFRA-5_CLIENT_STATIC_BUILD_S3_CLOUDFRONT_DEPLOY.md`):** `client/Dockerfile` (a data-only image with the static build and `VITE_KEYCLOAK_URL=https://auth.yoursport.vn` baked in; running it copies the files into a volume that Caddy serves), `.github/workflows/client-image.yml` and `client-version.sh` / `client-image-plan.sh`. The client has its own version in `client/package.json` (placeholder `0.0.0`), tags `client-vX.Y.Z`, same release and retention rules as the server; `/release` now bumps it too. Verified locally (version and plan scripts in a scratch repo, `actionlint`, a real image build served by Caddy with the SPA fallback); the GHCR push, release, tag and retention are INFRA-15 conditionals and the box does not pull it until INFRA-6.
- **AUTH-21 DONE (2026-12-16, client, `client/docs/MVP/AUTH-21_CLEAN_TEXT_INPUT_AND_PRE-FILL_A_SINGLE_COUNTRY_OR_REGION.md`):** the sign-up form (Keycloak theme) and Account settings ignore a leading space and trim on leaving the field (first name and email show their required message on the sign-up form), the bio loses only trailing blanks, and the only country, then its only region, is pre-filled in every shared geo form (never over a pick or stored value); Vitest, account-settings e2e, Keycloak redirect e2e (17 passed); no existing baseline changes; box: theme JAR in the image, no realm change.
- **AUTH-20 DONE (2026-10-29, client, `client/docs/MVP/AUTH-20_E2E_FLAKE_COMPLETE_PROFILE_DIALOG_IN_OWN_REDIRECT_TESTS.md`):** three e2e flakes fixed at their causes: `/register` and the stored-locale test (own Keycloak redirect, no `signIn()`) had the "Complete your profile" dialog hiding the page, now `skipCompleteProfileDialog(page)` in `keycloakStub.ts`; `matches-journey` step 1 matched the Pickleball pill with a substring `'All'` locator, now `exact: true`. Proven with `--repeat-each=15` (all green; mutation checks fail without the fix). The Home Feed Escape-popover flake did not reproduce in 30 runs: filed as HF-21 for when CI fails on it again. E2E files only, no baselines.
- **Promote and deploy (INFRA-6 done 2026-10-29, `infra/documentation/MVP/INFRA-6_DEPLOYMENT_PIPELINE.md`):** pull-based, by hand, no timer. `.github/workflows/promote.yml` (component + version; checks, CI result, no older version, `production` Environment approval, then retags `prod`; `infra/scripts/promote-{check,apply}.sh`) and the box command `sportconnect-deploy` (`infra/oracle/scripts/sportconnect-deploy.sh`: plan, pull, server then chat then client files, health probes, restore-everything on failure, `~/web/deploy.log`). `run-containers.sh` became `start-stack.sh`, `server.Dockerfile` deleted, `description` labels added to the server and client images. Tested locally against a throwaway registry; the GitHub and box runs are INFRA-15 conditionals. Follow-ups filed: INFRA-17 (down-version deploy and schema), INFRA-18 (deploy extras), CHAT-22 (chat migrations at start-up).
- **Chat schema at startup (CHAT-22 done 2026-10-30, chat, `services/chat/docs/MVP/CHAT-22_APPLY_MIGRATIONS_AT_STARTUP_EMBEDDED_IN_THE_IMAGE.md`):** the chat binary embeds `migrations/*.sql` (`go:embed`) and applies them before it listens with the golang-migrate library (pgx v5 driver, same `schema_migrations` table as the CLI, advisory lock), so the image brings its own schema; `CHAT_MIGRATE_ON_START` (default on) switches it off. `000001` drops and recreates the chat tables, so the box's psql-built database is rebuilt on its first start (test data lost, accepted) and no seeding step exists. Tested against a real Postgres (empty database, restart, psql-built database, broken migration, two instances; the DROP mutation is caught) and with the real image. The first start on the box is not run yet; ships with the next `/release chat`.
- **Reverse proxy and WebSockets (INFRA-7 done 2026-10-30, `infra/documentation/MVP/INFRA-7_REVERSE_PROXY_PATH_ROUTING_FOR_SERVICES_CHAT.md`):** `infra/oracle/Caddyfile` is the production proxy config (comments only; no access log may be added because the chat socket carries `?token=`). Chat (`/api/chat/conversations/{id}/ws`) and STOMP (`/ws`) sockets proven through Caddy: handshakes from outside (`401`/`401`/`101`/`403`), live push, 2 minutes idle and origins on the box on the owner's word. Guide section 10 gained "Proxy and WebSockets". Found: client FRIEND-3 (chat box stays unavailable after accepting a friend request).
- **`/internal/**` isolation (INFRA-9 done 2026-11-01, `infra/documentation/MVP/INFRA-9_INTERNAL_NETWORK_ISOLATION.md`):** `infra/oracle/Caddyfile` now refuses `/internal/*` with a 404 as its first rule (before, it was unreachable only because no rule matched); the app's shared-secret check stays as the second layer, and chat's bootstrap is unaffected (Compose network, not Caddy). New `infra/scripts/verify-internal-isolation.sh` (variants, paths not exposed, closed ports): 25 of 25 passed against the live site, and the pre-change run and a local Caddy test are recorded in the ticket. Guide section 10 gained "Changing the Caddyfile and the isolation check" (first run of the single-file procedure; the box steps on the owner's word).
- **Swagger off in prod (INFRA-10 done 2026-11-01, `infra/documentation/MVP/INFRA-10_SWAGGER_AND_OAUTH_TOKEN_EXPOSURE_IN_DEPLOYED_ENVIRONMENTS.md`):** `application-prod.yml` sets `springdoc.swagger-ui.enabled` and `springdoc.api-docs.enabled` to `false`; `SecurityConfig` names the Swagger paths as public only while their feature is on, so a deployed server answers 401 for them like any unknown path (they were already unreachable from the internet). `oauth-token` was already removed by A28. Scoped integration tests (disabled, enabled, the real prod file) with mutation checks; shipped as server `0.1.1`; on the box both paths answer `401` (owner's paste, "before" not observed). INFRA-14 note: drop the dev-only `sportconnect-swagger` client from the production realm.
- **Mail out of the prod health (INFRA-11 done 2026-11-02, `infra/documentation/MVP/INFRA-11_EMAIL_CONFIGURATION_IN_DEPLOYED_ENVIRONMENTS.md`):** the ticket as filed (GitHub Environments, URL variables) was stale; rewritten around the box. `application-prod.yml` sets `management.health.mail.enabled: false`, so a mail outage or wrong SMTP login can no longer turn `/actuator/health` DOWN and roll back a deploy; the `MANAGEMENT_HEALTH_MAIL_ENABLED=false` workaround is gone from the docs. Tests: `ProdProfileMailHealthSettingTest`, `MailHealthDisabledIntegrationTest`, `MailHealthEnabledIntegrationTest` (scoped run green, pin test mutation-checked). Welcome and reset emails arrived and the reset link works (owner's word). On the box with the next server release (not run yet).
- **Production Keycloak and credentials (INFRA-14 done 2026-11-06, `infra/documentation/MVP/INFRA-14_PRODUCTION_KEYCLOAK_ON_ORACLE.md`):** production-mode Keycloak behind Caddy on the A1 box, the live realm brought to the production values by `apply-realm-production.sh`, every secret in OCI Vault fetched to tmpfs by `fetch-secrets.sh` (the plain files shredded), least-privilege Postgres roles, a RabbitMQ user and a Redis password, and one command per outside credential in `rotate-credentials.sh` (`smtp`, `keycloak-admin`, `google`, `ghcr`, `all`), each testing the new value at its source first and changing nothing when that fails. Proven on the live box: all four commands and `all` as no-change re-checks (Google accepted the right pair and refused a wrong one, Brevo's login, GitHub's expiry, the reset mail), the backups and `restore-test.sh` after the rotation, Keycloak 945.8 MiB at rest and about 2.4 GiB under a 400-user ramp. Not proven: a real rotation of each value (the GHCR token expires 2026-12-02) and the full restore on a fresh box (INFRA-23).
- **Box config image and `sportconnect-setup` (INFRA-19 done 2026-11-05, `infra/documentation/MVP/INFRA-19_BOX_CONFIG_IMAGE_FOR_A_FULLY_PULL_BASED_BOX.md`):** a fourth image, `ghcr.io/mr-mittt/sportconnect-box` (private; `infra/box/Dockerfile` built in CI from an allow-list, both Keycloak JARs built inside; `box-image.yml`, `box-version.sh`, `/release box`, promote component `box`), carries the box's non-secret files; `verify-box-image.sh` checks it before any push (files, no secrets, JARs, LF, `caddy validate`, `docker compose config`, one PostGIS tag). `sportconnect-setup` pulls it, stages and validates, installs in a fixed order (files, Caddyfile in place and `caddy reload`, `sportconnect-deploy`, `compose up -d` only if Compose changed, a check through Caddy), restores everything on failure and never restarts Keycloak; `box-prepare.sh` now installs the OCI CLI. Released `0.1.0` and `0.1.1`; proven on the live box and on a fresh A1 (box-prepare, fetch-secrets with the GHCR login, setup, credential rotation, deploy, a real probe failure restored byte for byte). Two defects found by the first real runs and fixed: `start-stack.sh` waited forever for Keycloak on a new box, and `CADDY_PROBE_URL=""` never skipped the check. Not proven: a Compose change that recreates a container, retention deleting a version, the realm steps and the restore on a fresh box; the manual `tar` bundle stays as the fallback (guide section 3, approach B). `PRODUCTION_DEPLOYMENT_GUIDE.md` sections 3, 15, 16 and the history updated.
- **Production moved to the Always Free A1 box, arm64 (INFRA-12 done 2026-11-02, `infra/documentation/MVP/INFRA-12_SPIKE_ORACLE_ALWAYS_FREE_HOSTING.md`, log `INFRA-12_A1_MIGRATION_LOG.md`, switch procedure `PRODUCTION_DEPLOYMENT_GUIDE.md` section 17):** the three image workflows build `linux/amd64` and `linux/arm64` into one tag on a release (an ordinary merge builds nothing, a pull request builds amd64 only); the official `postgis/postgis` image has no arm64 build, so `infra/postgis` + `postgis-image.yml` publish PostGIS 3.6 for both; the nightly bucket backup was restored onto the A1 box (PostGIS 3.4.3 data into 3.6.4, counts equal), the same release (server 0.1.2, client 0.1.1, chat 0.2.1) was deployed on both architectures, the k6 load test ran on A1 (54 to 62% of the 4-vCPU x86 box with 2 vCPUs), and DNS was switched (quick variant: no end users, the data since the last nightly backup dropped); backups run on A1 only. The x86 instance is stopped, not yet terminated; the Brevo key is not rotated; INFRA-20 holds latency, authenticated load and idle reclamation.
- **GitHub and box checks for the image pipeline (INFRA-15 done 2026-11-02, `infra/documentation/MVP/INFRA-15_VERIFY_SERVER_IMAGE_WORKFLOW_ON_GITHUB.md`):** the checks left on INFRA-4, 5, 6, 8 and 12 were run and recorded: pull-request runs of the server, client, chat and PostGIS image workflows (built, nothing pushed, no GHCR login), the version check failing on a lower or malformed version, the docs-only path filters, a run from a scratch branch refused, the rebuild of a release on chat (tag deleted, one platform, then both, Promote of the rebuilt release), the promote refusals (missing version, wrong branch, older version, same version), the chat and client images read on the A1 box (labels, non-root user, bundle with the production auth URL), and the deliberate deploy failure with restore (same container back, `deploy.log` `FAILED+RESTORED`). Scratch pull requests were closed unmerged. Not proven: the retention deletion (fewer than 11 `sha-` builds; only releases push them), a failed-CI promote refusal, a Go bump building without a Dockerfile edit. `PRODUCTION_DEPLOYMENT_GUIDE.md` sections 15 and 16 updated.
- **Chat image (INFRA-8 done 2026-10-29, `infra/documentation/MVP/INFRA-8_SERVICES_CHAT_DOCKERFILE_PUBLISH_WORKFLOW.md`):** `services/chat/Dockerfile` fixed (it started from Go 1.22 and could not build `go 1.25.0`; the Go version now comes from `go.mod`, the final image is distroless `nonroot`, 5 MB, no in-image health check), `.github/workflows/chat-image.yml` and `chat-version.sh` / `chat-image-plan.sh`. The chat service has its own version in `services/chat/VERSION` (placeholder `0.0.0`), tags `chat-vX.Y.Z`, stamped into the binary and logged at start-up; same release and retention rules as the server and the client, and `/release` bumps all three. Verified locally (version and plan scripts in a scratch repo, `actionlint`, real image builds, a boot of the chat image with the released server image: sync bootstrap, `/healthz` 200, UID 65532, 401 without a token); the GHCR push, release, tag and retention are INFRA-15 conditionals (CH1 to CH9) and the box does not pull it until INFRA-6. Also filed INFRA-16 (distroless for the server and client).
- **Social login scoping (2026-10-14, `modules/auth/docs/MVP/A23_SPIKE_KEYCLOAKIFY_LOGIN_THEME.md`):** `/feature` for Google/Facebook/Zalo paused after Phase 1. Decided: full move to Keycloak, no user migration, auto-link on a verified email only, phone as a second unique identifier, social login auto-reactivates, Apple/GitHub out of scope. Open: hybrid password-grant vs Keycloakify-hosted pages — A23 (spike, `TODO`) decides; A22 (accounts without email) filed
- **A23 done (2026-10-14, `modules/auth/docs/MVP/A23_SPIKE_KEYCLOAKIFY_LOGIN_THEME.md`):** Keycloak 26 + Keycloakify 11 spike: conditional go on hosted pages (Authorization Code + PKCE). Measured: Maven needed in CI, 2.2 MB theme JAR, ~810 MiB Keycloak idle, providers reach the theme generically, no-email Zalo login completes. Not enforceable in Keycloak: unique phone, email-or-phone; Vietnamese is not shipped. Condition filed as **A24** (build our login look); `/feature` resumes at Phase 2
- **Social login designed and ticketed (2026-10-14, `documentation/md/KEYCLOAK_SOCIAL_LOGIN_DESIGN.md`):** Keycloak (hosted pages, Auth Code + PKCE) owns credentials and sessions; `users.id` = `sub`; deactivation stays in `users.is_active` behind a cached per-request gate; password users reactivate through a server-held ticket, social users automatically. Filed: INFRA-13/14, U23, A25-A29 (A27 = Keycloak Java extension, own branch and PR), CHAT-17, AUTH-14/15/16. AUTH-14/15 gated by A24
- **INFRA-13 done (2026-10-14, `infra/documentation/MVP/INFRA-13_KEYCLOAK_IN_COMPOSE_AND_REALM_AS_CODE.md`):** Keycloak 26.4 and Mailpit in the dev Compose stack (port 8081, schema in `keycloak_dev` created by the idempotent `infra/scripts/create-keycloak-db.sh`); realm `sportconnect` imported from `infra/keycloak/realm/` (public PKCE client, `aud: sportconnect-api`, 5-min access token, optional email/names, en/vi, no secrets), verified against a real container. Unblocks A25, A27, CHAT-17 (and A26/A29 through those)
- **Phone testing over Tailscale (2026-12-17, `infra/documentation/DEV_PHONE_TESTING_TAILSCALE.md`, not run on a real phone yet):** `KC_DEV_HOSTNAME` switches Keycloak's advertised host (`${KC_DEV_HOSTNAME:-http://localhost:8081}` + `KC_PROXY_HEADERS`), `tailscale serve` gives the PC a stable HTTPS `*.ts.net` name (a LAN IP over http cannot sign in: PKCE needs `crypto.subtle`, secure context only), Vite `allowedHosts: ['.ts.net']`, and `infra/scripts/apply-realm-dev-origin.sh` adds/removes that origin on `sportconnect-web` (API only, never in the realm file)
- **U23 DONE (2026-10-14, user, `modules/user/user-impl/docs/MVP/U23_USERS_SCHEMA_NULLABLE_EMAIL_UNIQUE_PHONE.md`):** `users.email` nullable and `users.phone_number` unique E.164 with a DB check that one of the two is present (V079; existing dev phones cleared); phones normalised with libphonenumber, default region VN (`0901234567` = `+84901234567`); new codes `PHONE_ALREADY_USED` / `INVALID_PHONE_NUMBER` / `IDENTIFIER_REQUIRED` (en/vi added); email-keyed `UserService` methods null-safe, display name falls back to a masked phone; 41 new Spock cases + `UserIdentifierConstraintsIntegrationTest` (11 tests). Unblocks A25 (with INFRA-13 done) and A22
- **A26 DONE (2026-10-14, auth, `modules/auth/docs/MVP/A26_CALLBACK_PROVISIONING_REFRESH_AND_REACTIVATION_TICKET.md`):** `POST /api/auth/callback` completes the Keycloak sign-in (code exchange, first-sign-in provisioning with `users.id` = `sub`, httpOnly cookie); a deactivated social user is re-activated, a deactivated password user gets `401 ACCOUNT_DEACTIVATED` with a Redis-held 5-minute `reactivationTicket` (confirm `POST /reactivate`, decline `POST /reactivate/cancel`); `refresh` and the now public, cookie-driven `logout` proxy Keycloak (a deactivated user's refresh ends the session); codes `AUTH_CODE_INVALID`, `REACTIVATION_TICKET_INVALID`; realm gained the `identity_provider`/`locale`/`phone_number` mappers; `User.id` is assigned. `:server:test` 633 (new `KeycloakCallbackIntegrationTest`, 37) and 30 live checks against Keycloak 26.4. Known gap A30 (ticket needs Redis); U24 filed (Keycloak users have no local password for U22). **Sign-in works again once client AUTH-14 lands.** Unblocks A28, A29, client AUTH-14
- **AUTH-14 DONE (2026-10-15, client, `client/docs/MVP/AUTH-14_REDIRECT_LOGIN_CALLBACK_AND_TICKET_REACTIVATE.md`):** sign-in is the Keycloak redirect: `/login` and `/register` build a PKCE pair and send the browser to the hosted pages, `/auth/callback` posts the code to A26 and returns to the page `ProtectedRoute` had redirected from; a deactivated password user confirms or declines re-activation with the one-time ticket; a 503 on logout keeps the session behind a "Try again / Stay signed in" dialog; `email` is nullable; the old login, register and forgot/reset screens and AUTH-13's 21 baselines are gone. Walked against the real Keycloak and backend. Filed ACCOUNT-6 (password-confirm dialogs for Keycloak users, blocked on U24).
- **AUTH-15 DONE (2026-10-15, client, `client/docs/MVP/AUTH-15_KEYCLOAKIFY_THEME_PROJECT_AND_REDIRECT_E2E.md`):** the Keycloak-hosted pages are our look: `client/keycloak-theme/` (Keycloakify 11, shares the client's tokens and primitives through an `@` alias, one custom page plus the stock pages through a class map, en + vi including Keycloak's own server-side messages, Google/Facebook/Zalo buttons by alias, 17 Storybook stories); `earthSrc` prop; realm `loginTheme`; `build-keycloak-theme.sh` and `run-keycloak-e2e.sh`; a real-Keycloak redirect e2e (9 tests) and a theme a11y gate (70) in CI; its `auth-theme-*` baselines were created by AUTH-19 (2026-10-22). `ui_locales=vi` verified. Follow-up: AUTH-17 (the watermarked `earth.png`).
- **Email as username (2026-10-15, on the AUTH-15 branch):** realm `registrationEmailAsUsername: true`; the backend no longer copies an email-like `preferred_username` into `users.username` (`UserProvisioningSpec` +1); the real-Keycloak e2e register/sign-in/vi specs follow (9 of 9 green); `dev-keycloak-theme.sh` also sets the flag on an existing realm and its `donew` typo is fixed. Phone as a login identifier waits for A27. Details: `documentation/md/KEYCLOAK_SOCIAL_LOGIN_DESIGN.md` § 5b.
- **A24 DONE (2026-10-14, auth, `modules/auth/docs/MVP/A24_SPIKE_KEYCLOAKIFY_LOOK_AND_FEEL.md`):** go for hosted pages in our look: the client's own `AuthShell`/`Button`/`Input`/tokens render unchanged on Keycloak's login page (en/vi, Google/Facebook/Zalo buttons), stock pages take the look from a class map, shared and copied files compile to byte-identical CSS (shared recommended, with CI guards), Storybook builds in 35 s and replaces AUTH-13's client auth baselines for the theme. Gotchas: `vi` must live in the theme-defined i18n layer, unauthored keys fall back to English, absolute asset paths 404, Windows JAR rename `EPERM`. About 8.5 days of theme work (estimate). Follow-ups are Deltas in client AUTH-14/AUTH-15. No product code changed.
- **A32 DONE (2026-10-15, auth, `modules/auth/docs/MVP/A32_REGISTRATION_GEO_CLAIMS_INTO_PROVISIONING.md`):** the Keycloak register page's country, region and location reach `users` as token claims (`country_id`, `region_id`, `latitude`, `longitude`); realm attributes and mappers come from one script (`infra/scripts/registration-geo-attributes.mjs`, API and realm-file modes); first-sign-in provisioning stores them on a new row and drops invalid values (logged, never a failure) using the new non-throwing `ReferenceService.isValidSelection`; user-impl 284, auth-impl, reference-impl 91, `:server:test` 636, real-Keycloak e2e 9/9. Gates client AUTH-16.
- **Phone status (2026-10-16, folded into AUTH-16, own commit):** a phone that does not parse is stored as typed with `users.phone_status` `INVALID` (V080; first sign-in no longer 400s, Account Settings saves it and shows a hint), `VALID` = E.164, `VERIFIED` reserved; invalid is not an identifier and not unique (partial unique index). Details in the AUTH-16 ticket.
- **AUTH-16 DONE (2026-10-16, client, `client/docs/MVP/AUTH-16_POST_FIRST_LOGIN_PROFILE_COMPLETION.md`):** the Keycloak register page carries the zone (country, region, "use my current location", name row side by side; lists read from the public reference API across origins via `SPORTCONNECT_API_BASE_URL` + a dev CORS entry) and a skippable "complete your profile" dialog in the app asks users with no country (social first sign-ins, or a value A32 dropped); Vitest dialog 6 + prompt 7 + App +1, e2e subset 97/99 (2 load flakes pass alone), real-Keycloak 10/10, theme 74; also a retry for the theme Storybook EEXIST race.
- **CHAT-17 DONE (2026-10-16, chat, `services/chat/docs/MVP/CHAT-17_JWKS_TOKEN_VERIFIER.md`):** the Go chat service verifies Keycloak RS256 access tokens against the realm JWKS (cached by `kid`, one rate-limited refetch on an unknown `kid`, issuer + `sportconnect-api` audience, reads only `sub`); `JWT_SECRET` and the HS256/384/512 path are gone, no new dependency; `internal/auth/authtest` is a stub Keycloak for tests; `go build/vet/test` green, checked with a real dev Keycloak token. A deactivated user keeps chat access for at most the 5-minute token life (accepted, A20 for chat). Folded in: CHAT-18 (an unknown conversation id answered 500 on every conversation route, now 403) and CHAT-19 (chat default port :8081 clashed with Keycloak, now :8090, Vite proxy and docs follow). New `infra/documentation/PORTS.md` is the registry of every port (check it before a new service picks one). Unblocks A28.
- **A28 DONE (2026-10-16, auth, `modules/auth/docs/MVP/A28_KEYCLOAK_RESET_VERIFY_AND_RETIRE_OLD_AUTH.md`):** Keycloak owns reset and verification: an email theme `sportconnect` (en and vi, `infra/keycloak/themes/`, mounted into the dev Keycloak and live-checked in Mailpit) with a one-hour reset link, applied by `infra/scripts/realm-email-theme.mjs` and mirrored in the realm file. The pre-Keycloak code is gone: `register`, `login`, `forgot-password`, `reset-password` (+`/validate`), `verify-email`, `oauth-token`, `PasswordResetService`, `EmailVerificationService`, the HS256 mint, `JwtProperties`/`app.jwt`/`JWT_SECRET`, the password-flow `UserService` methods, the auth call in deactivation, and (migration V081, applied on the populated dev DB) the `refresh_tokens`, `password_reset_tokens` and `email_verifications` tables. The welcome email is now sent once by the first sign-in that creates the account (`UserService.provisionExternalUser` returns `ProvisionedUser{user, created}`). Swagger Authorize signs in at Keycloak (client `sportconnect-swagger`), `add-test-data` signs in at Keycloak, and STOMP `CONNECT` runs the active gate (A20 answered; **NTF-6** filed for open sockets). Closes A15/A18/A19/A21/A17 (client AUTH-11/AUTH-12 superseded); realm `verifyEmail` stays off, **A33** filed to turn it on with phone verification. `:server:test` 610 plus the touched module suites green. Unblocks nothing new in the chain; A29 (providers) and A27 (phone rules) are next.
- **A27 DONE (2026-10-16, auth, `modules/auth/docs/MVP/A27_KEYCLOAK_JAVA_EXTENSION_PHONE_RULES.md`):** after a spike (go), the Keycloak provider JAR `infra/keycloak-extensions` enforces a unique phone, email-or-phone and sign-in by phone, and stores the phone in E.164 when it parses (one that does not parse is kept and compared as typed, never blocking). The Keycloak username is now the identifier the user registered with (realm leaves email-as-username; a registration step fills it; the backend never copies a phone username to the public one). Realm side by `infra/scripts/realm-phone-rules.mjs` (+ `apply-realm-phone-rules.sh`, mirrored in the realm file), JAR by `build-keycloak-extensions.sh`, live check `verify-phone-rules.mjs` 18/18, 36 Spock cases, real-Keycloak e2e 11/11 on a fresh realm import. Client AUTH-18 filed (phone field and "email or phone" on the pages); A22 and A33 got Deltas.
- **A25 DONE (2026-10-14, auth, `modules/auth/docs/MVP/A25_RESOURCE_SERVER_AND_ACTIVE_GATE.md`):** the backend verifies Keycloak access tokens (RS256 via the realm JWKS, issuer, `aud` = `sportconnect-api`) and gates every request on `UserService.getAccessState` (Redis, 60 s, evicted on deactivate/reactivate, DB fallback), taking roles from the database; replaces `TokenRevocationChecker`; key set unreachable -> 503, catch-all narrowed (A14). **Legacy login/register tokens are accepted nowhere until A26.** Verified against a real Keycloak 26.4 and `:server:test` (600). Unblocks A26
- **MVP backlog:** auth tickets A2–A17 in `modules/auth/docs/BACKLOG_MVP.md` — A2–A4/A6/A7/A8/A9 `DONE`;
  A10–A13 `DONE`; A14–A17 `TODO`; A5 moved to V1

#### `modules:user:user-api` + `modules:user:user-impl`
- `User` entity: UUID PK, email/username unique, profile fields, PostGIS `geography(Point, 4326)` for location, soft delete (`isActive`), roles (ManyToMany eager)
- `Role` entity: USER, VENDOR, GROUP_OWNER, ADMIN
- `UserRepository` custom queries, `UserServiceImpl` full CRUD + soft delete + geospatial updates
- `UserController` at `/api/users/**`
- `UserPreference` entity
- **U1 (friendship system, DONE):** see `modules/user/user-impl/docs/MVP/U1_FRIENDSHIP_SYSTEM.md`
- **U2 (2026-07-02):** JWT-based identity + soft-delete query fix — `updateProfile()` now requires
  caller to match the target `userId` (`ForbiddenException` otherwise); `getUserByEmail`/
  `getUserByUsername` now filter `isActive=true` so soft-deleted users 404 instead of leaking; fixed a
  pre-existing broken `UserServiceImplSpec` constructor call in the process; 55 tests passing (18 in
  `UserServiceImplSpec`, up from 15)
- **U3 (2026-07-02):** UserPreference endpoints — `GET`/`PUT /api/users/me/preferences` (`ROLE_USER`),
  both upsert (auto-create defaults on first access); invalid `distanceUnit`/`privacyProfile`/
  `privacyLocation` values silently fall back to that field's default instead of erroring; new
  `UserPreferenceService`/`UserPreferenceServiceImpl`/`UserPreferenceController`; 8 new tests (63 total
  in the module)
- **U4 (2026-07-02):** Password change endpoint — `PUT /api/users/me/password` (`ROLE_USER`), new
  `UserService.changePassword()` (dedicated method, not a reuse of email-keyed `verifyPassword()`); no
  same-password rejection; no session/refresh-token invalidation (explicitly out of scope); 4 new tests
  (67 total in the module)
- **U5 (2026-07-02):** Test coverage backfill — no production code changes; added Spock coverage for
  the 5 previously-untested `UserServiceImpl` methods (`createUser`, `updateUserPassword`,
  `getUserRoles`, `verifyPassword`, `updateLastLogin`); 12 new tests (79 total in the module)
- **U6 (2026-07-02):** User discovery — `GET /api/users/search?q=` (`ROLE_USER`), keyword match on
  name/username; new `UserSearchResponse` + `UserFriendshipStatus`
  (`NONE`/`PENDING_SENT`/`PENDING_RECEIVED`/`FRIENDS`) enum, enriched via 3 batched `UserFriendService`
  calls (no N+1); found and fixed a missing `spring-data-commons` dependency in `user-api`'s
  `build.gradle` (needed for `Page`/`Pageable` in the service interface); 8 new tests (87 total in the
  module)
- **U7 (2026-07-02):** General physical profile stats — `heightCm`/`weightKg`/`shoeSizeCm` added to
  `User` (V024 migration), reuses existing `PUT /api/users/{userId}/profile`; `shoeSizeCm` is JP
  sizing (size = foot length in cm), stored as `Integer`; bounds-validated (50–300/20–300/10–35) via
  `BadRequestException`; 8 new tests (95 total in the module). Surfaced (not fixed here) that
  `BadRequestException` has no global handler anywhere in the app — tracked as **C1** in the new
  `modules/common/docs/BACKLOG_MVP.md`.
- **U8 (2026-07-03):** Fix N+1 in `UserFriendServiceImpl` pending-request mappers — `toFriendRequestResponse` no longer calls `userRepository.findById()` twice per request; new shared helper `mapFriendRequests()` batches all sender+receiver ids into 1 `findAllById()` call for the whole list instead of `1 + 2N`; found during the same cross-module N+1 audit as group-impl's A7/A8 and post-impl's A6/A7; automatically removes the indirect waste in `searchUsers` (U6) too, which called these methods purely for id extraction; 1 new Spock test (empty-input guard)
- **U9 (2026-07-22):** Fix `sendFriendRequest` crash on re-send after decline/cancel/unfriend —
  `friend_requests`' `UNIQUE(sender_id, receiver_id)` plus accept/decline/cancel only ever flipping
  `status` (never deleting the row) meant re-sending to anyone previously declined/cancelled/
  unfriended hit the unique constraint on `INSERT`, an unhandled 500, not a clean error. Now looks up
  any existing row for the pair regardless of status and reactivates it back to `PENDING` instead of
  inserting a duplicate (still blocks re-sending onto a genuinely `PENDING` row, unchanged). Corrected
  U1's own summary, which had framed the crash's symptom ("prevents re-sending") as an intended
  design decision. 3 new Spock tests; live-verified against the real running backend (decline→resend
  and accept→unfriend→resend both now return `200`). Found while wiring FRIEND-1's real friend-request
  flow — see `client/docs/MVP/FRIEND-1_FRIENDS_PAGE.md`.
- **U10 (2026-07-22):** Crossed friend requests establish friendship immediately — if A sends B a
  request and B independently sends one back before either accepts, both requests used to sit as
  two separate `PENDING` rows (different `(sender,receiver)` pairs, no constraint conflict), leaving
  both people waiting on each other's explicit accept despite mutual interest already being obvious.
  `sendFriendRequest` now checks for a `PENDING` reverse-direction row first and accepts it
  immediately instead of inserting a second pending row; extracted the shared friendship-creation
  logic into one `establishFriendship()` used by both this path and the explicit
  `acceptFriendRequest` path. 1 new Spock test + every other `sendFriendRequest` test updated to stub
  the new reverse-direction lookup (Spock `Mock()` returns `null`, not `Optional.empty()`, for an
  unstubbed call). Live-verified against the real running backend: both users appeared in each
  other's friends list immediately, no pending rows left. User-requested, same session as U9.
- **U11 filed (2026-07-22, `TODO`):** Protect user data — `GET /api/users/{userId}`,
  `/email/{email}`, `/username/{username}` are all public (no auth) and return the full
  `UserResponse` (email, phone, DOB, gender, height/weight/shoe size, precise location,
  lastLoginAt) to anyone, not a safe subset. The email/username lookups don't even need an id, and
  ids now surface everywhere (posts, comments, group members, friends, search). Confirmed safe to
  narrow: every internal caller (`AuthServiceImpl`, `CommentServiceImpl`, `PostServiceImpl`) calls
  `UserService` directly in-process, never through this HTTP layer. No client screen depends on the
  wider shape either. Scoping only, no code yet.
- **U11 DONE** (2026-08-28, `modules/user/user-impl/docs/MVP/U11_PROTECT_USER_DATA_SCOPE_PUBLIC_USER_LOOKUP_ENDPOINTS.md`):
  narrowed `GET /api/users/{userId}`/`/email/{email}`/`/username/{username}` to a new
  `UserInfoResponse` (`id`/`fullName`/`username`/`avatarUrl`/`coverUrl`/`bio` only) and gated all
  three plus `check/email`/`check/username` behind `@PreAuthorize("hasRole('USER')")`; removed
  `SecurityConfig`'s blanket `GET /api/users/**` permit-all (nothing anonymous remains under that
  path — decided at pickup after confirming no client caller uses the check endpoints or the
  email/username lookups). Rescoped from the original filed plan: PROFILE-0 (client) had since built
  `useMyProfile()` on top of `GET /api/users/{userId}` with the caller's own id for the *full*
  profile, which the original "no self special-case" narrowing would have silently broken. Resolved
  by adding a new self-only `GET /api/users/me` (still full `UserResponse`, caller derived from the
  JWT principal via the same `@AuthenticationPrincipal` pattern as this controller's own
  `PUT /me/password`) and migrating the client's `useMyProfile()` to call it instead — kept the three
  public-facing lookups on one static response shape, no caller-dependent branching. No
  `UserService`/entity/migration changes — narrowing happens entirely at the controller's DTO
  mapping, reusing the existing `getUserById`/`getUserByEmail`/`getUserByUsername` methods as-is (all
  in-process cross-domain callers — `AuthServiceImpl`/`CommentServiceImpl`/`PostServiceImpl` — are
  unaffected, confirmed unchanged). New `UserLookupAccessIntegrationTest` (10 cases): anonymous 401
  on all 6 gated endpoints, authenticated lookup responses assert every PII field is absent
  (`doesNotExist()`), `/me` returns the caller's own full profile. `CLAUDE.md`'s public-endpoints line
  updated to match. `:modules:user:user-impl:test` and `:server:test` both green; client `tsc -b`,
  full Vitest (1029 tests), and the `e2e`/`profile`+`friends` Playwright flows all green — the one
  pixel-diff visual-regression failure on `app-profile.spec.ts` was confirmed pre-existing on
  `master` (unrelated scrollbar-width diff, not caused by this change) via a stash-and-rerun check.
- **U12 filed (2026-08-10, `TODO`):** Revoke sessions on deactivation — found while discussing what
  "delete account" does today. `UserServiceImpl.deleteUser()` only flips `is_active = false`; it
  never revokes the user's refresh tokens (`user-impl` doesn't even depend on `auth-api` yet) or
  their already-issued access token (`JwtAuthenticationFilter` only checks signature/expiry, no
  active-status recheck — up to a 1hr window where a deactivated user's JWT still authenticates).
  Fix 1 (required): wire `deleteUser()` to call the existing `AuthService.logout(userId)`. Fix 2
  (access-token gap): DB lookup vs. Redis deny-list per request — tradeoff to confirm at pickup,
  may split into its own ticket; worth coordinating with whoever picks up auth's A5 (also about to
  add a per-request Redis check, for rate limiting).
- **U12 DONE** (2026-08-28, `modules/user/user-impl/docs/MVP/U12_REVOKE_SESSIONS_WHEN_A_USER_IS_DEACTIVATED.md`):
  built both fixes. Fix 1 — `UserServiceImpl.deleteUser()` now calls `authService.logout(userId)`
  (new `user-impl` → `auth-api` dependency), revoking every refresh token row for the user in one
  bulk update. Fix 2 — new `TokenRevocationChecker` (`auth-impl`), consulted by
  `JwtAuthenticationFilter` after every `validateToken()` pass: cache-aside over
  `RefreshTokenRepository.findLatestRevocationTimestamp()` (`MAX(revoked_at)`, already durably
  written by Fix 1's bulk revoke — Redis is a pure read-through cache in front of it, never written
  to directly, so a Redis crash/data-loss just costs one DB query on the next request instead of
  silently reopening the hole). Also closes a **second** latent gap for free: since both a plain
  logout and a deactivation call the same `AuthService.logout()`, a plain logout now also
  invalidates the caller's held access token immediately (previously only refresh tokens were
  revoked on logout). Design review surfaced and closed a real TOCTOU race not in the original
  scope: a concurrent `refreshToken()` could read stale `isActive=true` and mint a fresh token pair
  that a same-moment `deleteUser()`'s revoke sweep would never catch — fixed with `PESSIMISTIC_WRITE`
  (`deleteUser`) / `PESSIMISTIC_READ` (`refreshToken`, new `UserService.getActiveUserForUpdate()`)
  row locks on `users`, held for the whole transaction; also reordered `refreshToken()` to lock
  `users` before `refresh_tokens` (matching `deleteUser()`'s order) to avoid a lock-order deadlock
  between the two paths. `:server:test` (not the module-level Spock specs) surfaced a circular
  Spring bean dependency (`UserServiceImpl` ↔ `AuthServiceImpl`) once both directions existed —
  fixed with `@Lazy` on `UserServiceImpl`'s `AuthService` field via an explicit constructor, same
  precedent as `GroupServiceImpl`'s `@Lazy PostService`. New `UserDeactivationSessionRevocationIntegrationTest`
  (4 cases, real MockMvc + real Redis): active-user regression guard, refresh-token revocation,
  access-token deny-list rejection, and the deny-list still rejecting with the Redis cache entry
  explicitly cleared (Postgres-fallback proof). The concurrent-transaction race itself (two threads
  racing for real) is **not** covered by an automated test — verified by the locking design/reasoning
  only, recorded as a named verification gap rather than silently assumed correct. `:server:test`:
  135/135 green.
- **U13 DONE** (2026-08-28, `modules/user/user-impl/docs/MVP/U13_NOTIFICATION_OUTBOX_WIRING_FRIEND_REQUEST_RECEIVED_ACCEPTED.md`):
  notification outbox wiring for friend requests — closes the `// TODO: notify receiver` stub in
  `UserFriendServiceImpl` (open since U1). New `user_outbox_events` table (`V060`, `OutboxEvent`
  shape / C3, partial index on `status='PENDING'` from the start per SESSION-17's lesson);
  `UserOutboxEvent`/`UserOutboxEventRepository`/`UserOutboxWriter` (serialize + save in the caller's
  txn) / `UserOutboxRelayJob` (`@Scheduled(fixedDelay=10000)`, own `OutboxRelay` per tick) — 1:1
  with `session-impl`'s SESSION-15 pattern. Two `user-api` payload DTOs
  (`FriendRequestCreatedEvent`/`FriendRequestAcceptedEvent`, both single-recipient). Routing keys
  `user.friend_request.created` (written on **every** transition into `PENDING` — a fresh request
  *and* a re-send that reactivates a `DECLINED`/`CANCELLED`/stale-`ACCEPTED` row, since the receiver
  can't tell them apart) and `user.friend_request.accepted` (written inside `establishFriendship`,
  so it covers explicit accept *and* the U10 crossed-request auto-accept; recipient is the original
  sender). `declineFriendRequest` stays silent by explicit product decision.
  **Consumer side pulled into this ticket** (not deferred like B7/B21's will be): `notification-impl`
  gains `UserEventsConsumer` (`@RabbitListener`, queue `notification.events.user`, pattern
  `user.*.*`) + `UserEventProcessor` (`@Transactional`, `processed_messages` dedup → `recordEvent`
  → `NotificationLiveUpdateEvent`), mirroring the session consumer. `Notification.entityType="USER"`,
  `entityId` = the counterparty's user id (= `actorId` for both events). No exchange `@Bean`
  redeclared — `session-impl` owns that (would be `BeanDefinitionOverrideException` otherwise);
  `UserOutboxRabbitConfig` is a constant-only holder. New `spring-boot-starter-amqp` dep on
  `user-impl`. Tests: `UserFriendServiceImplSpec` (+6 cases), new `UserOutboxWriterSpec`,
  `UserEventsConsumerSpec`, `UserEventProcessorSpec`, and `UserFriendEventsConsumerIntegrationTest`
  (server, real RabbitMQ). **Deferred to a follow-on client ticket** (`CLIENT-NOTIF-*`, filed): the
  client's `NotificationType` union + `getNotificationText` cases for the two new keys — until it
  ships, friend notifications render the generic fallback row (graceful, dev-warns). Whether a
  deactivated *recipient* should still get notified is `NOTIF-4` (unresolved) and out of scope here.
  **Verification:** module specs + `UserFriendEventsConsumerIntegrationTest` (real RabbitMQ) 3/3
  green (isolation, paired, full-suite); live end-to-end against the dev stack confirmed both events
  (`V060` applied; outbox row → `SENT` via the relay → correct `Notification` row for the correct
  recipient, `created`→receiver and `accepted`→original sender). Full-suite `:server:test` had a
  6-test flake in the **pre-existing** `SessionEventsConsumerIntegrationTest` (`AmqpIOException`,
  passes in isolation) from Docker/Hyper-V instability on the dev host — unrelated to U13, re-run on
  CI.
- **U14 DONE** (2026-08-29, `modules/user/user-impl/docs/MVP/U14_DEDICATED_FRIENDS_DIRECTORY_PROFILE_ENDPOINT.md`):
  dedicated Friends-directory profile endpoint — **resolved to no backend change**. U14 was filed to
  give the Friends directory-search popup its own contract instead of borrowing the generic public
  full-PII `GET /api/users/{userId}`; U11 (2026-08-28) already did exactly that — the endpoint now
  returns `UserInfoResponse` (`id`/`fullName`/`username`/`avatarUrl`/`coverUrl`/`bio`, `hasRole('USER')`-gated),
  a superset of what Friends needs (`FriendProfilePanel` renders only fullName/bio/avatar/cover), and
  `useMyProfile` already moved to `GET /api/users/me`, so the by-id hook has one consumer. No new
  endpoint/DTO/migration/test. Client feature-folder cleanup (move the borrowed
  `features/profile/useUserProfile` into a Friends-owned `useFriendProfile`, type it 1:1 with
  `UserInfoResponse` incl. `username`, fix 3 now-stale doc comments) handed to client **FRIEND-2**,
  now unblocked. Doc-only ticket: `PROGRESS.md`, both backlogs, U14 + FRIEND-2 ticket docs.
- **U15 DONE** (2026-09-04, `modules/user/user-impl/docs/MVP/U15_ACTIVE_SPORT_IDS_ON_USER_INFO_RESPONSE.md`):
  `activeSportIds: List<Long>` added to `UserInfoResponse` — the ids of sports a user holds an
  active `UserSportProfile` for, so a caller rendering another user's sport pills gets just the id
  list (name/icon are client-local), not the profile detail backend **A22** deliberately removed
  for non-owners. New `UserService.toPublicUserInfo(UserResponse)` (`user-api`) does one
  cross-domain read via `sport-api`'s active-only `getUserProfiles(UUID)` and maps to sport ids
  (no `sorted()` — no order guarantee, client sorts; `distinct()` defensive). All 3 lookup
  endpoints (`/{userId}`, `/email/{email}`, `/username/{username}`) call it. First
  **`user-impl → sport-api`** gradle edge (interface+DTO only; `sport-api` → only `common`, so no
  cycle — unlike U12's auth-api edge which needed `@Lazy`). `UserServiceImpl`'s explicit
  constructor gains the sport service (plain, not `@Lazy`). `UserInfoResponse.activeSportIds` never
  null (`[]` when none), order unspecified. **Client SPORT-11** (filed, rescoped 2026-09-04)
  consumes it for the friend-profile sport pills — was the whole reason U15 exists. 4 new
  `UserServiceImplSpec` cases; `UserLookupAccessIntegrationTest` now asserts `activeSportIds`
  membership on all 3 endpoints + a `[]` case (real `user-impl → sport-impl` wiring). Green:
  `:modules:user:user-impl:test`, full `:server:test`, live Postgres smoke.
- **MVP backlog:** `modules/user/user-impl/docs/BACKLOG_MVP.md` — U1–U15 all `DONE`; no open MVP
  tickets

#### `modules:sport:sport-api` + `modules:sport:sport-impl`
- `Sport` entity: name, description, category, icon_url, min/max players, soft delete
- `UserSportProfile` entity: skill level, experience, preferred position, unique `(user_id, sport_id)`
- Full CRUD services; `SportController` at `/api/sports/**`
- V013 migration: updates sports table with thumbnail URLs and metadata
- **A1 (2026-07-03):** JWT-based identity — `POST /api/sports/profiles`'s `@RequestParam UUID userId` replaced with `@AuthenticationPrincipal String userIdStr`; corrected the ticket's suggested reuse target (`SecurityUtils.extractUserId`) to match the established required-auth-write-endpoint pattern (`@AuthenticationPrincipal` + `UUID.fromString`) instead, verified against group-impl/post-impl's own `DONE` A1 tickets; no service-layer changes; new **A4** ticket logged (batch sport lookup in `getUserProfiles()` — bounded to ≤3 items by the existing max-3-profiles rule, ticketed for cleanliness not performance, per user's explicit request)
- **A2 (2026-07-03):** Sport profile ownership check — `PUT /api/sports/profiles/{profileId}` and `DELETE /api/sports/profiles/{profileId}` previously had no ownership check (any authenticated user could edit/delete anyone's profile); `UserSportProfileService.updateProfile()`/`deleteProfile()` gained a `callerId` param, throw `ForbiddenException` on mismatch after fetching (fetch-then-check, so not-found still 404s correctly); 2 new Spock tests (non-owner update/delete → `ForbiddenException`)
- **A3 (2026-07-03):** Flexible per-sport attributes — `attributes JSONB` column added to `user_sport_profiles` (V025) for sport-specific data (e.g. dominant hand, stroke style) that doesn't fit a fixed schema; first JSONB column in the codebase, uses Hibernate 6's native `@JdbcTypeCode(SqlTypes.JSON)` mapping (no extra library needed, verified against the project's actual Hibernate version before implementing); `updateProfile()` merges new attribute keys rather than replacing wholesale; serialized size capped at ~4KB (`BadRequestException` if exceeded); 4 new/changed Spock tests. **Verification gap:** the JSONB column/Hibernate JSON mapping could not be validated against a live Postgres in this sandbox — recommend a real DB run before merging.
- **A4 (2026-07-03):** Batch sport lookup in `getUserProfiles` — replaced a per-profile `sportRepository.findById()` with one `findAllById()` call; ticketed and fixed for cleanliness/consistency only, not performance (confirmed this list can never exceed 3 items, per the max-3-profiles rule — never a real N+1 scaling risk); 1 new Spock test (empty-input guard)
- **A5 (2026-08-07,
  `modules/sport/sport-impl/docs/MVP/A5_CACHE_SPORT_LOOKUPS.md`):** cached sport lookups —
  `spring-boot-starter-cache` + `ConcurrentMapCacheManager`, one cached master map
  (`SportLookupCache.getAllSportsById()`, own bean to avoid an AOP self-invocation trap) backing
  `getSportById`/`getSportsByIds`/`getAllActiveSports`/`getAllSports` instead of independently
  `@Cacheable`-annotating each (would have made `getSportsByIds`'s `List<Long>` argument part of its
  cache key); evict-on-write on `createSport`/`updateSport`/`deleteSport`, no TTL. Live-verified
  against real Postgres: cache miss queries once, cache hit queries zero times. Also fixed, found
  while trying to verify this ticket's own tests: `sport-impl/build.gradle` was missing
  `test { useJUnitPlatform() }` (every other module has it) — this module's Spock suite had never
  actually executed under Gradle; once fixed, surfaced ~76 pre-existing `UUID`-instead-of-`Long` id
  bugs across all 4 of this module's test files, all fixed.
- **A6 (2026-08-07,
  `modules/sport/sport-impl/docs/MVP/A6_MVP_SPORT_RESTRICTION.md`):** MVP sport restriction — user
  decision to launch with only Badminton + Pickleball active; migration `V043` deactivates all 10
  other seeded sports (data-only `UPDATE`, no explicit rollback block — the inverse is trivially
  symmetric). Audited every `Sport`/`SportResponse` read path against the module's own documented
  "no global `isActive` filter" gotcha: the public catalog (`getAllActiveSports`,
  `getSportsByCategory`) and admin catalog (`getAllSports`) were already correct; `getSportById`/
  `getSportsByIds` stay deliberately unfiltered (existing profiles for a now-deactivated sport must
  keep resolving a name, not degrade to "Unknown"). Fixed the one real gap found:
  `createProfile()` only checked the sport *exists*, never that it's *active* — now throws
  `BadRequestException` for a deactivated sport, before the max-3-profiles check. 1 new Spock test.
  **Non-obvious interaction with A5:** its no-TTL cache assumes every write funnels through
  `SportServiceImpl` (which evicts) — this migration's raw `UPDATE` bypasses that, so it only takes
  effect on the next app restart, not the next `PUT /api/sports/{id}`. Live-verified against real
  Postgres + a running server: catalog shrank to exactly 2 sports, `POST /api/sports/profiles`
  correctly 400s for Soccer (now inactive) and 201s for Badminton (active). Filed alongside
  **SPORT-3** (`client/docs/BACKLOG_MVP.md`, `TODO`, unaffected by this change) — client-side audit
  found the entire client sport catalog (`SPORT_PROFILE_CONFIG`/`ALL_SPORT_KEYS`/`SPORT_ID_BY_KEY`)
  is a hardcoded football/basketball/tennis config that never actually calls `GET /api/sports`;
  neither Badminton nor Pickleball exist in the client yet.
- **A7 (2026-08-08, filed):** generalizes A6's read/write split beyond `sport-impl` itself — a
  read-only survey of `group`/`location`/`session` domains' create paths (`createGroup`,
  `createLocation`, `createSession`) found none of them check `isActive` on the sport they tag,
  unlike `UserSportProfileServiceImpl.createProfile` (A6). `hasProfileForSport` (used by
  `createGroup`) is existence-only and doesn't substitute — a profile created while a sport was
  active still passes it after that sport is later deactivated. Ticketed for later; no code
  changed yet.
- **A8 filed (2026-08-10, `TODO`):** repo-wide sweep for cross-domain DB-level FKs (following
  post-impl's A13 precedent) found 1 in this module — `user_sport_profiles.user_id`, pre-dating the
  2026-07-07 cross-domain-refs rule, already a plain `UUID` field at the JPA layer.
- **MVP backlog:** 8 tickets (A1–A8) in `modules/sport/sport-impl/docs/BACKLOG_MVP.md` — A1–A6
  `DONE`, A7/A8 `TODO`

#### `modules:social:post-api` + `modules:social:post-impl`
- `Post` entity: content (5000 chars), geolocation, sport, visibility, post type, soft delete
- `Comment` (nested replies, max 1 level enforced in B A4), `PostLike`, `CommentLike` entities
- `Hashtag`, `PostHashtag`, `UserFollow` entities (tables exist; UserFollow → replaced by Friendship in B1)
- `PostServiceImpl`, `CommentServiceImpl`
- `PostController` — 16 endpoints: create/read/update/delete posts, like/unlike, comment CRUD, feed, group posts, active broadcasts, broadcast end-time extension
- **A14 (`DONE`, 2026-08-12, `modules/social/post-impl/docs/MVP/A14_POST_RESOURCE_GATE.md`):** filed
  2026-08-08 while designing SESSION-10's participant-status comment gating, redesigned 2026-08-11
  against `documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md`. Implemented `PostGate`
  (`com.sportconnect.social.post.access`), `post-impl`'s own `ResourceGate<Post>` — `isAvailable`
  checks not-soft-deleted + parent group still active (B18's `isGroupActive`); `isVisibleTo`
  switches on `postType` (owner/public/friends for `USER_FEED` via `UserFriendService.areFriends`,
  group membership for `GROUP_POST`/`GROUP_BROADCAST`/`GROUP_SYSTEM`). Applied to 7 single-item
  paths (`getPostById`, `getPostComments`, `createComment`, `likeComment`, `unlikeComment`,
  `likePost`, `unlikePost` — the last two only 5 were originally named, see delta below) —
  `ForbiddenException` replaces the previous silent pass-through for a visible-but-unauthorized
  caller. Three deltas beyond the ADR's own text, all user-directed: `likeComment`/`unlikeComment`
  now also gate the comment's own availability (new `CommentRepository.findByIdAndIsActiveTrue`)
  before the parent-post gate — closing a gap where a comment on an unavailable post stayed
  likeable, and where `unlikeComment` had no existence check at all; `friends`-visibility is
  now genuinely enforced (not deferred) since `UserFriendService.areFriends` already existed with
  no new dependency; and `PostServiceImpl.likePost`/`unlikePost` — never named in this ticket or
  the ADR, spotted as a post-merge follow-up in the same session — had the identical unguarded
  pattern (`likePost` checked existence only, `unlikePost` checked nothing about the post at all)
  and were fixed the same way. New `PostGateSpec` unit-tests the gate directly;
  `PostServiceImplSpec`/`CommentServiceImplSpec` updated for the new fetch-then-gate shape plus
  `Forbidden`/`NotFound` cases per method. Also added real IT coverage (post-merge, asked whether
  it existed — it didn't): 19-case `PostAccessGateIntegrationTest` exercising all 7 gated methods
  over real `MockMvc` HTTP + real Spring wiring + H2, which surfaced and fixed three latent gaps in
  `server/src/test/resources/schema.sql` (missing `groups.recurrence_*` columns from
  `GROUP-RECUR-1`, a missing `comment_likes` table, a missing `friendships` table — none previously
  exercised by any IT test). `:modules:social:post-impl:test` and `:server:test` (incl.
  `PostControllerIntegrationTest` and the new class) both green.
- **A15 (`DONE`, 2026-08-10, `modules/social/post-impl/docs/MVP/A15_DROP_POST_CROSS_DOMAIN_FKS.md`),
  absorbed A13 (2026-08-10, user decision):** originally filed 2026-08-07 as A13 —
  `posts.sport_id` is the one cross-domain `sport_id` column with a real DB-level FK
  (`REFERENCES sports(id)`), unlike `groups`/`locations`/`sessions`' plain unenforced `BIGINT`s
  (confirmed via `git log`: `posts`, V004, predates the 2026-07-07 cross-domain-refs rule by ~4
  months, never retrofitted, same story as this module's own A5). The 2026-08-10 repo-wide FK
  sweep then found 6 more in this module — `posts.user_id`/`group_id`, `comments.user_id`,
  `comment_likes.user_id`, `post_likes.user_id`, `post_shares.user_id` — all the same "predates
  the rule" story. Rather than ship two near-identical migrations touching overlapping tables,
  A13 was merged into A15: dropped all 7 constraints in one changeset,
  `V048__drop_post_tables_cross_domain_fks.sql`. Schema-only; confirmed no code path relies on any
  of the three domains' cascade/set-null behavior (`UserServiceImpl.deleteUser`,
  `GroupServiceImpl.deleteGroup`, `SportServiceImpl.deleteSport` are all soft deletes).
  `post_reports`' matching `reporter_id`/`reviewed_by` FKs deliberately excluded — that table has
  zero owning code (no entity/service/controller anywhere), same "dead schema" status as
  `notifications`/`social_accounts`/`user_blocks`/`user_sessions` found in the same sweep (flagged
  separately, not ticketed against any domain).
- **A11 (`DONE`, 2026-08-10,
  `modules/social/post-impl/docs/MVP/A11_BROADCAST_TIMEZONE_INVESTIGATION.md`) — re-investigated,
  closed not reproducible, no code change:** the original 2026-07-17 report claimed
  `broadcastEndTime`'s JVM-local write vs. Postgres `CURRENT_TIMESTAMP`-UTC read caused a
  near-future broadcast to read as instantly expired. Before implementing the proposed fix,
  `application.yml`'s `hibernate.jdbc.time_zone: UTC` (present since the initial commit, per
  `git blame`) was found to already correctly normalize every naive `LocalDateTime` write to true
  UTC. Empirically re-verified against real dev Postgres (not mocked): created a
  `GROUP_BROADCAST` with an explicit 30s-future `broadcastEndTime`, confirmed it read as active
  throughout the window and correctly expired only after the real 30s elapsed — no premature
  expiry at any point. Likely root cause of the original report: an 8-second test window plus
  ~55s of real elapsed time during manual `curl`/`psql` verification, misdiagnosed as a timezone
  bug. Also corrected a factual claim in the original report — `PATCH
  /api/posts/{postId}/broadcast-end-time` already exists and is reachable today, not a
  hypothetical future risk as originally framed. No regression test added:
  `:server:test` runs against H2 in-memory (Liquibase disabled), which shares the JVM's own clock
  and structurally cannot reproduce this class of bug (app-clock vs. a *separate* DB-server
  clock) — flagged as a testing-infrastructure limitation rather than worked around.
- **A12 (`DONE`, 2026-08-10,
  `modules/social/post-impl/docs/MVP/A12_REMOVE_POSTRESPONSE_SPORTNAME.md`) — removed
  `PostResponse.sportName`, both backend and client:** confirmed before any code change that the
  client's sport badges resolve entirely from `sportId` via `useSportCatalog()`/`sportKeyForId()`
  (SPORT-3) — `Post.sportName` was dead on the wire since SPORT-3 shipped, its only remaining trace
  a stale pre-A9 comment. Removed `SportResponse`/`SportService`/`getSportsForPosts()` from
  `PostServiceImpl` entirely (all 8 `mapToResponse` call sites), dropped the now-unused `sport-api`
  Gradle dependency from `post-impl`, removed `Post.sportName` from the client type and swept every
  other client reference (21 `src/` files + `e2e/mocks/fixtures.ts`/`paginatedFeedFixture.ts`) —
  verified each ambiguous `sportName:` occurrence individually rather than bulk-deleting, since
  `Session`/`Location`/`SportProfile` have their own real, actively-used `sportName` fields.
  `:modules:social:post-impl:test`, `:server:test`, client `tsc -b`, and client Vitest (793/793)
  all pass. 12 of 26 e2e specs failed on a `seedAuthenticatedSession` login timeout — confirmed
  pre-existing/environmental by re-running the same specs against a stashed pre-A12 baseline
  (identical failure count and point), not a regression from this change.
- **MVP backlog:** 21 tickets (A1–A12, A14–A17, B1–B6) in
  `modules/social/post-impl/docs/BACKLOG_MVP.md` — A13 no longer a standalone entry (merged into
  A15); all 21 `DONE`
- **A1 (2026-06-30):** JWT-based identity — all `@RequestParam userId` removed from `PostController`; write endpoints use `@AuthenticationPrincipal`, read endpoints use `Authentication` + `SecurityUtils.extractUserId()`; `GET /api/posts/user/{userId}` renamed to `GET /api/posts/mine`
- **A2 (2026-06-30):** Fix post delete permission — `PostServiceImpl.deletePost()` now allows group owner/admin to delete GROUP_POST and GROUP_BROADCAST posts in their group (reuses existing `GroupService.isGroupOwner/isGroupAdmin`)
- **A3 (2026-07-01):** Group posts membership gate — `getGroupPosts()` now throws `ForbiddenException` for unauthenticated or non-member callers; `ForbiddenException` added to `modules/common`
- **A4 (2026-07-01):** Comment fixes — `getPostComments()` now verifies parent post is `isActive=true` before returning comments; soft-deleted post's comments return 404 instead of leaking data; depth enforcement (Fix 2) dropped as unnecessary
- **B1/U1 (2026-07-01):** Friendship system — `UserFollow` entity + `user_follows` table replaced; `friend_requests` + `friendships` tables (V019); `UserFriendService` interface in `user-api` with 10 methods; `UserFriendController` at `/api/users/friends` (8 endpoints); two-row-per-pair friendship design for O(1) `findByUserId`; 18 Spock tests
- **B2 (2026-07-01):** Personalized main feed — `GET /api/posts/feed` now requires auth (401 for guests); returns caller's own USER_FEED posts + friends' USER_FEED posts + GROUP_POSTs from sport-matched groups, ordered by `last_interaction_at DESC`; V020 migration adds `last_interaction_at` column + feed index; `createComment()` updates `last_interaction_at` on the parent post; `GroupService.getGroupIdsBySportProfiles()` added to group-api + implemented in group-impl; `UserFriendService` injected into `PostServiceImpl` via user-api interface; empty-list JPQL sentinel pattern; 4 new Spock tests
- **B5 (2026-07-01):** Hashtag service — auto-extracts `#word` patterns from post content on create (normalized lowercase, deduplicated, max 30); decrements counts on post delete; `HashtagRepository` + `PostHashtagRepository` added; `CreatePostRequest.hashtags` field removed (auto-extracted); `PostResponse.hashtags` now populated; `GET /api/hashtags/trending`, `GET /api/hashtags/suggest?q=` (public); `GET /api/posts/hashtag/{tag}` returns public USER_FEED posts + GROUP_POSTs for caller's member groups; V022 adds `varchar_pattern_ops` index; `GroupService.getGroupIdsForMember()` added; 12 Spock tests
- **B6 (2026-07-01):** GROUP_BROADCAST management — one active broadcast per group enforced at create time (`existsActiveGroupBroadcast`); `broadcastEndTime` defaults to now+24h, must be strictly future (V023 adds column + partial index); group owner/admin can also edit a broadcast's content (moderator override in `updatePost()`, scoped to GROUP_BROADCAST only); `GET /api/posts/broadcast` lists active broadcasts for caller's sport-matched groups; `PATCH /api/posts/{postId}/broadcast-end-time` (owner/admin only) extends expiry; expiry is lazy (`broadcast_end_time > now()` filter), no scheduled job; 17 new Spock tests
- **A5 (2026-07-02):** Fix cross-domain violation in `CommentServiceImpl` — replaced direct `user-impl` `User`/`UserRepository` imports with `UserService` (`user-api`); new `resolveUserFullName()` helper preserves the exact `"Unknown User"` fallback via catching `ResourceNotFoundException`; removed the now-unnecessary `user-impl` Gradle dependency from `post-impl/build.gradle`; found during a cross-module audit alongside group-impl's sibling ticket A6; 1 new Spock test (17 total in `CommentServiceImplSpec`)
- **A6 (2026-07-03):** Fix N+1 hashtag lookup in feed mappers — `mapToResponse` (shared by all 5 paginated feed methods) no longer calls `hashtagService.getTagsForPost()` per post; new batched `HashtagService.getTagsForPosts(List<Long>)` + `PostHashtagRepository.findTagsByPostIds()` resolve the whole page's hashtags in 1 query instead of N; `likeCount`/`commentCount`/`isLikedByCurrentUser` were already addressed (Redis) or a deliberate design choice, confirmed during a cross-module N+1 audit alongside group-impl's A7/A8 and user-impl's U8 — not touched; 2 new Spock tests
- **A7 (2026-07-03):** Fix N+1 in `CommentServiceImpl.getPostComments` — `mapToResponse` no longer calls `userService.getUserById()` or re-queries replies per comment/reply; new batched `CommentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc()` + `UserService.getUsersByIds()` resolve the whole page's replies and authors in 2 queries total instead of 2 per comment; recursion into replies now happens over an in-memory map, naturally bounded to 1 level by A4's existing nesting rule (confirmed, not assumed); 1 test rewritten to exercise the real batched code path instead of an unrealistic `createComment`-based scenario
- **A8 (2026-07-08):** `server:test` needs Redis — chose Testcontainers over making the Redis-backed paths degrade gracefully (that would've meant adding fallback logic to ~10 call sites across `PostServiceImpl`/`CommentServiceImpl` that don't have any today, since `getCount()` — called on every response, not just like/unlike — has no try/catch); `BaseIT` gets a singleton `GenericContainer` Redis (`redis:7-alpine`), started once per JVM via a static initializer + bound via `@DynamicPropertySource`, reaped automatically by Testcontainers' Ryuk sidecar; no new Gradle dependency needed for the container itself, but `org.testcontainers:testcontainers` had to be bumped `1.19.3` → `2.0.5` (the old version hardcodes a stale Docker API version rejected by current Docker engines); the sibling `org.testcontainers:postgresql:1.19.3` dependency was confirmed dead (zero references anywhere in `server/src/test`) and removed rather than version-matched; `application-test.yml`'s dead `spring.data.redis.enabled: false` line removed alongside it
- **(2026-07-08):** Investigated and removed `JavaRevision.java`/`JavaRevisionTest.groovy` — a personal Java pass-by-reference scratch demo (not app code) swept into an unrelated feature commit back in March, asserting a stale/wrong expected value ever since; user confirmed deletion over fixing the assertion or leaving it. `server:test` is now fully green (27/27)
- **A16 (2026-08-12, `DONE`, `modules/social/post-impl/docs/BACKLOG_MVP.md`):** user spotted this
  module's own four `groupService.isGroupOwner(...) || groupService.isGroupAdmin(...)` call sites
  (`createPost`'s `GROUP_BROADCAST` guard, `updatePost`/`deletePost`/`updateBroadcastEndTime`'s
  moderator checks) right after group-impl's **B20** eliminated the identical composition
  internally — migrated all four to the new `canManagePosts(groupId, userId)` cross-domain call
  instead. Pure call-count reduction, no behavior change. `:modules:social:post-impl:test` and
  `:server:test` both green.
- **A17 (2026-08-12, `DONE`, `modules/social/post-impl/docs/MVP/A17_SESSION_POST.md`):** this module's
  half of `session-impl`'s **SESSION-10** — new `PostType.SESSION_POST` + internal-only
  `PostService.createSessionPost` (spoof-guarded like B9's `GROUP_SYSTEM`) + four `CommentService`
  bypass methods for `session-impl` to call. `PostGate.isAvailable` makes `SESSION_POST`
  unconditionally unavailable — this module carries **no** dependency on `session-api`, by design
  (an interim version did add one; reverted same-day). See the session module's §3 entry and §2.11
  above for the full cross-module design record and both ADR reversals.

#### `modules:social:group-api` + `modules:social:group-impl`
- `Group`, `GroupMember`, `GroupRole` (pre-seeded: owner/admin/member), `GroupJoinRequest`, `GroupSettings` entities
- `GroupServiceImpl` (600+ lines): full business logic, permission checks, ownership transfer, settings
- `GroupController` — 24 endpoints: group CRUD, member management, join request workflow, settings, permission checks
- Business rules enforced: unique names, owner-only delete, one pending request per user per group, owner cannot leave without transferring
- **A1 (2026-06-29):** JWT-based identity — caller `userId` extracted from JWT principal in controller; `SecurityUtils.extractUserId()` added to `common.auth`; `JwtAuthenticationFilter` principal changed from email → userId
- **A3 (2026-06-29):** Cancel join request — `DELETE /api/groups/join-requests/{requestId}`; hard-delete with caller ownership + group-active + pending-status guards; 5 Spock tests added; group-impl build.gradle fixed to run Groovy/Spock tests
- **B6b (2026-06-29):** Group info fields — added `rules` and `schedule` TEXT columns (V014 migration); editable via existing update endpoint; new `GET /api/groups/{groupId}/info` endpoint returns dedicated `GroupInfoResponse`; 3 Spock tests
- **B2 (2026-06-29):** Group–Sport association + UserSpace — `sport_id` added to `Group` (V015 migration); `createGroup` now requires `sportId` and validates creator has an active `UserSportProfile` for that sport via cross-domain `UserSportProfileService`; `getPublicGroups` accepts optional `?sportId=` filter; `UserSportProfileService.hasProfileForSport()` added; max-3 sport profiles enforced in `createProfile`
- **B5 (2026-06-29):** Group search & discovery — `GET /api/groups/public` extended with optional `keyword` (ILIKE on name) and existing `sportId` filter; new `GroupSearchResponse` DTO with `isMember` flag; member groups sorted first (alpha), then non-members (most members first); single LEFT JOIN with `SUM(CASE WHEN ...)` resolves memberCount + isMember in SQL (2 queries flat vs. prior 2+2N); 33 Spock tests passing
- **B3 (2026-06-30):** Three post types — added `PostType` enum (`USER_FEED`, `GROUP_POST`, `GROUP_BROADCAST`) to `Post` entity (V016 migration, TRUNCATE + CHECK constraint); enforced at create time: `USER_FEED` rejects `groupId`, group types require `groupId` + membership check (GROUP_POST: member; GROUP_BROADCAST: owner/admin only via cross-domain `GroupService`); `groupId` added to `PostResponse`; `findPublicPosts` now filters by `postType = USER_FEED`; post-impl switched to Groovy/Spock; full test suite rewritten; feed visibility filtering deferred to future post-module ticket
- **B6a (2026-06-30):** Pinned posts — `group_pinned_posts` table (V017 migration); owner/admin can pin/unpin `GROUP_POST` posts (max 10 per group, latest-first); cross-domain `PostService.getPostById()` validates post belongs to the group; `getGroup` now includes top 3 pinned posts in `GroupResponse.pinnedPosts`; `GET /api/groups/{groupId}/pins` for full list (members only); group-api gained `post-api` dependency; 11 Spock tests
- **B1 (2026-06-30):** Member invitation flow — `group_invitations` table (V018); 3-step flow: member invites → owner approves/declines → invitee accepts/rejects; gated by `allowMemberInvites` setting; duplicate pending invite silently returns existing; already-a-member returns 400; friend check stubbed pending U1; notifications stubbed pending ADR; 8 endpoints, 13 Spock tests
- **A5 (2026-06-30):** Test coverage gaps — 26 Spock tests added to `GroupServiceImplSpec` covering 8 previously untested methods: `removeMember`, `leaveMember`, `declineJoinRequest`, `addMember`, `updateMemberRole`, `getGroupMembers`, `getGroupSettings`, `getUserJoinRequests`; both happy path and all error paths (not-found, permission, state guards)
- **A6 (2026-07-02):** Fix cross-domain violation in `GroupServiceImpl` — replaced direct `user-impl` `User`/`UserRepository` imports with `UserService`/`UserFriendService` (`user-api`); new `UserService.getUsersByIds()` batch method (no `isActive` filter, no exception on miss) used at all 5 call sites, consolidating 3 of them from 2-3 individual lookups into 1 batched call each; enabled the friends-only invite gate in `createInvitation()` (`userFriendService.areFriends()`), previously stubbed pending U1 which is now done; removed the improper `user-impl` Gradle dependency + now-unnecessary JTS test dependency from `group-impl/build.gradle`; 1 new Spock test (non-friend invite → `BadRequestException`)
- **A7 (2026-07-02):** Fix N+1 queries in paginated list mappers — `getGroupMembers`, `getUserJoinRequests`/`getGroupJoinRequests`, `getGroupInvitations`/`getMemberSentInvitations`/`getUserPendingInvitations` now collect distinct ids from the page up front and do one batched lookup per dependency instead of a per-item query inside `Page.map()`; mappers changed to pure functions taking pre-resolved `Map`s; also fixed `getUserPendingInvitations`'s own per-item `groupRepository.findById()`, a 6th touch-point found during implementation and confirmed in scope; 3 Spock stubs updated to assert single batched calls
- **A8 (2026-07-02):** Fix N+1 in `getUserGroups` — replaced the per-page-item chain (1+4 queries/item) with 4 flat batched queries total: new `GroupMemberRepository.findByUserIdAndGroupIsActiveTrue()` filters deleted groups out at the pagination source (a deliberate behavior change — previously deleted groups lingered in "my groups"); new same-domain JOIN `GroupRepository.findGroupsWithMemberCounts()` resolves groups + member counts in one query; creator names and role names batched via existing `userService.getUsersByIds()`/`groupRoleRepository.findAllById()`, the latter using role ids already present on the page's `GroupMember` rows (no second membership query); new mapper overload added alongside the untouched single-item one used by `getGroup`/`createGroup`
- **A9 (2026-07-08):** Privacy/membership check on `getGroup` — a private group with a non-member (or anonymous) caller now throws `BadRequestException` (400, matching this module's existing permission-failure convention) before the response is built, instead of returning full details including pinned posts to anyone authenticated; public groups and member access to private groups unchanged; reuses existing `isGroupMember()`; 4 new Spock tests in `GroupServiceImplSpec`
- **B8 (2026-07-20, `modules/social/group-impl/docs/MVP/B8_INVITATION_STATUS_FILTER.md`):** `GET /api/groups/{groupId}/invitations/sent` previously hardcoded its status filter to `pending_owner` only, so it could never return an invitation waiting on the invitee's response — filed for the client's upcoming GRP-3 (Members tab, "waiting for user accept"/"waiting for group approve" sections). Shipped as a single, unfiltered call: the endpoint now always returns both `pending_owner` and `pending_user` rows together in one page, distinguished by each row's `status` (revised same-day from an initial `status` query-param design, once the user compared it against GRP-3's total request count and wanted both statuses in one request rather than one call per status). `GroupService.getMemberSentInvitations` is now `(groupId, inviterId, pageable)`; new `GroupInvitationRepository.findByGroupIdAndInviterIdAndStatusIn`. `:server:test` green (26/26 `GroupControllerTest` cases unaffected). Live `bootRun` verification skipped both times — port 8080 already held by a pre-existing process not started this session, not restarted to avoid disrupting a possibly-in-use dev server.
- **B7 (2026-07-20, `modules/social/group-impl/docs/MVP/B7_GROUP_TYPE_TIERS.md`):** started as an audit-and-confirm ticket for the client's GRP-1 Settings tab (privacy/permission-model checks against `UpdateGroupRequest`/`updateGroupSettings`/`deleteGroup`/`getGroupSettings` — all confirmed already correct, just under-tested; added the missing admin/member Spock cases). The one real finding — `group_settings.max_members` was stored but never validated or enforced anywhere, not on write, not at join time — turned into schema work once a floor-check on the raw value wouldn't have made the cap meaningful: new `group_types` table (migration `V026`) with 3 fixed tiers, DEFAULT/50 (every group's silent default, existing rows backfilled), STANDARD/100, PREMIUM/500; `group_settings.max_members` dropped in favor of `group_settings.group_type_id`; `UpdateGroupSettingsRequest.maxMembers` removed (no more manual cap setting — changing type is a separate flow, filed as **B10**). Cap enforcement — not in the original scope, raised as an explicit decision with the user and built now rather than deferred — added via `GroupServiceImpl.enforceMemberCapacity()`, called from `addMember`/`acceptJoinRequest`/`acceptInvitation`. `:modules:social:group-impl:test` green; full backend `compileJava`/`compileTestJava`/`compileTestGroovy` green (confirms no breakage in `GroupControllerTest`, which never referenced `maxMembers`). `:server:test`'s Testcontainers-backed `GroupControllerTest` not run — no Docker daemon in this environment, pre-existing limitation. No live `bootRun` walkthrough this session — flagged for B10 pickup.
- **B10 (filed 2026-07-20, `modules/social/group-impl/docs/BACKLOG_MVP.md`):** `TODO` — group type change flow (upgrade/downgrade). Filed directly out of B7: groups are silently `DEFAULT` forever today with no way to move to `STANDARD`/`PREMIUM`. Design questions flagged for pickup: who can change type (owner-only vs. an approval/payment gate — tiers read like a monetization surface), the downgrade-below-current-member-count case, and endpoint shape (`PUT .../settings` field vs. dedicated `PUT .../type`).
- **B9 (2026-07-21, `modules/social/group-impl/docs/MVP/B9_GROUP_WELCOME_SYSTEM_POST.md`):** new `GROUP_SYSTEM` post type (migration `V027`), auto-created welcome message ("{name} joined the group 👋" / "...— invited by {inviter} 👋") on `acceptJoinRequest`/`acceptInvitation`, authored by the group's *current* owner (resolved dynamically, no dedicated system-user account — that idea from the original ticket draft was dropped during scoping). `createPost` rejects caller-supplied `GROUP_SYSTEM` (closes the impersonation hole); new internal-only `PostService.createSystemPost`; `updatePost`/`deletePost` reject `GROUP_SYSTEM` unconditionally, even for the nominal author. Bigger-than-planned change: `addMember` no longer inserts a member directly — it now creates a self-approved (`pending_user`) `GroupInvitation` that still requires the friends-only gate and the target's acceptance, collapsing its trigger into the same `acceptInvitation` path (roleName param dropped; promote via `updateMemberRole` after accept). `:modules:social:post-impl:test`, `:modules:social:group-impl:test`, `:server:test` all green (30/30 on `:server:test`, Docker started mid-session).
- **A10 (2026-07-21, `modules/social/group-impl/docs/MVP/A10_MULTI_SPORT_FILTER_PUBLIC_GROUPS.md`):** filed mid-scoping of the client's GRP-6 (Join Group modal multi-select sport filter) once a client-side per-sport fan-out was reversed in favor of a real backend filter. `GET /api/groups/public` gained an optional `sportIds` (`List<Long>`) param alongside the existing single `sportId` (kept for back-compat) — `sportIds`, when non-empty, takes priority over `sportId` rather than the two being combined. Resolved to one canonical list in `GroupServiceImpl` before the repository is touched; both `searchPublicGroupsWithCounts`/`searchPublicGroupsAnon` JPQL changed from `= :sportId` to `IN :sportIds` (a pattern already used elsewhere in this repository for nullable list params, so not a new risk). `:modules:social:group-impl:test` and `:server:test` both green; live-verified against a running `bootRun` instance with 3 real sport-scoped groups (multi-value filter, legacy single filter, no-filter, and priority-when-both-present all confirmed correct against real HTTP responses, not just mocked tests). Unblocks GRP-6 (`client/docs/BACKLOG_MVP.md`).
- **B11 (2026-07-23, corrected 2026-07-24, `modules/social/group-impl/docs/MVP/B11_JOIN_INVITATION_RACE_CONDITIONS.md`):** reconciled the three race conditions between `group_join_requests` and `group_invitations` filed while scoping the client's GRP-7 (full rule diagrams: `documentation/md/adr/JOIN_GROUP_ADR.md` §5). Three rules in `GroupServiceImpl`: (1) `createInvitation` — an owner/admin's own invitation skips `pending_owner`, created directly at `pending_user` (or `accepted`, if rule 2 fires in the same call); (2) every place an invitation is about to enter `pending_user` checks for an existing `pending` join request from the same person first — if found, the invitation goes straight to `accepted` and the join request is marked `accepted` too, not left dangling; (3) `createJoinRequest` — if the requester already has a `pending_user` invitation, a `GroupJoinRequest` row is still created (no synthetic response, no contract change) but directly as `accepted`, crediting the invitation's approver as `reviewedBy`. New shared `finalizeMembership()` helper replaces the capacity+insert+welcome-post block that was about to be duplicated a 4th time. Deliberate consequence, confirmed with the user: rules 2/3 can leave two `accepted` rows (one invitation, one join request) for the same real join event — no merge/suppression added; noted on GRP-7's backlog entry for the client's future display decision. **Follow-up fix (2026-07-24):** the initial pass wired rule 2 into only the two call sites the ADR named, missing a third — `addMember` (B9's owner/admin direct-add) also creates a self-approved `pending_user` invitation and needed the same check; caught by the user re-reviewing the rules against the code, not by the original tests. Fixed by reusing the same `acceptJoinRequestAsSideEffect` helper. `:modules:social:group-impl:test` (117 tests) and `:server:test` both green; all races — including the `addMember` one — live-verified against a running `bootRun` instance with real registered users, friend requests, and group invitations/join requests. Unblocks GRP-7 (`client/docs/BACKLOG_MVP.md`).
- **B16 (2026-08-10, `DONE`, `modules/social/group-impl/docs/MVP/B16_GROUPS_SPORT_ID_PARTIAL_INDEX.md`):**
  `groups.sport_id` (`V015`) had no index at all; the two real consumers
  (`searchPublicGroupsWithCounts`/`searchPublicGroupsAnon`) always filter
  `isActive=true AND isPrivate=false` alongside it — added a partial index
  (`idx_groups_sport_id_public_active`) matching that exact predicate via
  `V047__add_groups_sport_id_public_active_partial_index.sql`. Also removed the confirmed-dead
  `findByIsActiveTrueAndIsPrivateFalseAndSportId` derived method (superseded by A10's list-based
  queries, zero callers). On the live dev data (25 rows) the planner correctly picks a seq scan
  over the index — expected at this row count; forcing `enable_seqscan=off` confirmed the index
  itself is valid and picked (`Index Cond: (sport_id = 1)`).
- **B17 (2026-08-11, `DONE`, `modules/social/group-impl/docs/MVP/B17_DROP_GROUP_TABLES_CROSS_DOMAIN_FKS.md`):**
  filed 2026-08-10 from a repo-wide sweep for cross-domain DB-level FKs (following `post-impl`'s
  A15/A13 precedent), found 5 in this module — `groups.created_by`,
  `groups.recurrence_location_id`, `group_members.user_id`, `group_join_requests.user_id`/
  `reviewed_by` — all pre-date the 2026-07-07 cross-domain-refs rule, all already plain `UUID`/
  `Long` fields at the JPA layer, no `@ManyToOne` anywhere. Dropped via
  `V049__drop_group_tables_cross_domain_fks.sql`, schema-only, no entity/service/DTO change.
  Confirmed `UserServiceImpl.deleteUser()` is soft-delete-only before dropping
  `groups.created_by`'s `ON DELETE CASCADE` — that cascade has never fired in practice. Verified
  live: constraints confirmed via `\d <table>` before/after against the running `sportconnect_dev`
  container, migration applied cleanly via `:server:bootRun` (23ms), server booted and served a
  clean `401` on `/api/groups/public`. `:modules:social:group-impl:test` and `:server:test` both
  green.
- **B18 (2026-08-11, `DONE`, `modules/social/group-impl/docs/MVP/B18_GROUP_ACTIVE_PERMISSION_GATE.md`):**
  `isGroupMember`/`isGroupOwner`/`isGroupAdmin` never checked `group.isActive` — a former member of
  a since-soft-deleted group could still pass every one of these live gates (create posts in it,
  moderate it, list its posts, pass `session-impl`'s group-linked-session gate). Fixed via a new
  `isGroupActive(groupId)` (new `GroupRepository.existsByIdAndIsActiveTrue`, deliberately distinct
  from the existing `findByIdAndIsActiveTrue` to avoid doubling that method's call count in the ~5
  call sites that already fetch the group and then check permissions in the same method) that the
  three permission checks now call first. **Diverged from the ticket's own two suggested
  approaches** — both would have broken a large swath of the 143-test `GroupServiceImplSpec` for
  reasons the ticket didn't anticipate (colliding with ~30 existing `1 *` cardinality assertions on
  `findByIdAndIsActiveTrue`, or with 130 lines already stubbing the `GroupMemberRepository` lookup
  methods for unrelated permission-gating). The distinct-method design needed only one new line in
  `setup()` to keep all 143 existing tests green unchanged. Implemented and verified incrementally
  per explicit user request (add methods → confirm zero impact → wire in → confirm predicted
  74/143 failures → add the `setup()` stub → confirm 143/143 green again → add 8 new dedicated
  tests → 151/151 green). `isGroupActive` is interface-only, no controller endpoint (same
  precedent as `getGroupsWithAutoGenerateSessionsEnabled`) — confirmed with the user before
  building. Live-verified end-to-end against a running `bootRun` instance and the real dev
  Postgres: created a group, confirmed `is-owner`/`is-member` both `true`, soft-deleted the group
  via the existing owner-only `DELETE` endpoint, re-checked all three permission endpoints — all
  now correctly `false`. `:modules:social:group-impl:test` (151) and `:server:test` both green.
- **B19 (2026-08-11, `DONE`, `modules/social/group-impl/docs/MVP/B19_GROUP_GENERAL_DATA_ENDPOINT.md`):**
  new `PUT /api/groups/{groupId}/generalData` (`UpdateGroupGeneralDataRequest`:
  `groupName`/`description`/`avatarUrl`/`coverUrl`/`rules`/`schedule`), alongside the existing `GET
  /{groupId}/info` — closes the asymmetry where that read endpoint had no scoped write counterpart
  and the client had to write `rules`/`schedule` through the generic `updateGroup`/`PUT
  /{groupId}` (`GroupResponse`, which never carries those fields) and manually patch its query
  cache from what it *sent* rather than the server's actual response. `GroupInfoResponse` expanded
  with `description`/`avatarUrl`/`coverUrl` for read/write symmetry.
  `GroupServiceImpl.updateGroupGeneralData` mirrors `updateGroup`'s exact permission
  (owner-or-admin)/partial-update/name-conflict-backstop shape; `getGroupInfo` and this method now
  share one `mapToGroupInfoResponse` helper. `isPrivate` deliberately excluded — stays on
  `updateGroup` as its own immediate-apply toggle. `UpdateGroupRequest`/`PUT /{groupId}` keeps
  accepting `rules`/`schedule` too (not removed) — back-compat precedent, same reasoning as A10
  keeping the legacy `sportId` filter param. Confirmed with the user via two decisions before
  implementing: add alongside (not replacing) `GET /info`, and scope the write DTO to the full
  field set now rather than just `rules`/`schedule`, so future UI doesn't need another backend
  ticket. Unblocks client **GRP-9**. `:modules:social:group-impl:test` and `:server:test`
  (`GroupControllerTest`) both green.
- **B20 (2026-08-12, `DONE`, `modules/social/group-impl/docs/MVP/B20_CAN_MANAGE_SELF_CONTAINED_QUERY.md`):**
  `canManageMembers`/`canManagePosts` composed `isGroupOwner || isGroupAdmin`, each of which
  independently re-checked `isGroupActive`, re-fetched the caller's `GroupMember` row, and
  re-resolved a role by name — redundant work on every non-owner caller (the `||` only
  short-circuits when the caller *is* the owner). Refactored both to a new private
  `hasManagerRole(groupId, userId)` helper: one `isGroupActive` check, one
  `findByGroupIdAndUserId`, one `findById(roleId)` role lookup (mirroring `getUserRoleInGroup`'s
  existing pattern) compared against `"group_owner"`/`"group_admin"`. `isGroupOwner`/
  `isGroupAdmin`/`isGroupMember`/`isGroupActive` themselves unchanged — confirmed they still have
  standalone callers (`/permissions/is-owner`/`is-admin` endpoints, B7 tier logic) so weren't
  touched. Confirmed with the user before implementing that the client doesn't consume the
  standalone `/permissions/is-owner`/`is-admin` endpoints (only a planned future check for a
  not-yet-built "create broadcast" action), so this was a safe internal-only refactor with no
  client-facing behavior change. `:modules:social:group-impl:test` green. Same-session follow-up:
  `post-impl` **A16** migrated its own 4 identical `isGroupOwner || isGroupAdmin` call sites to
  `canManagePosts` too.

#### `modules:notification:notification-api` + `modules:notification:notification-impl`
- **NTF-1 (2026-08-17, `DONE`, `modules/notification/docs/MVP/NTF-1_MODULE_SCAFFOLDING.md`):** new module scaffolding — `Notification` entity (`V053` migration, replaces the dead `V005` table which had zero owning code and cross-domain FKs to `users(id)`) with ID-only `recipientUserId`/`entityId` (`entityId` is a `String`, deliberately untyped — spans domains with incompatible id types, `Long` for `Post`/`Group`/`Session`, `UUID` for `FriendRequest`/`Friendship`), aggregation upsert keyed on `(recipientUserId, type, entityType, entityId)` scoped to unread, bounded 3-entry `actorIds` via a small `UuidListConverter` (no array-column precedent in this codebase); `NotificationGate implements ResourceGate<Notification>` (trivial `isAvailable`, ownership-only `isVisibleTo`); `GET /api/notifications`, `GET /api/notifications/unread-count`, `PUT /api/notifications/{id}/read`. **Delta from the ticket's own text:** no explicit `isActive` re-check added (locked in with the user before design) — inherits the same app-wide JWT-only gating gap (U12) every other endpoint has today, rather than being the first module to close it. First real caller of `recordEvent` will be NTF-2's RabbitMQ consumer. Depends on C3 (`modules/common`'s transactional outbox).
- **NTF-2 (2026-08-17, `DONE`, `modules/notification/docs/MVP/NTF-2_RABBITMQ_CONSUMER.md`):** `sportconnect.events` consumer — **scoped to session events only** (the ticket's original text covered all 4 domains, but only `session-impl`'s SESSION-15 has a real producer; `post-impl`/`group-impl`/`user-impl`'s outbox tickets are still `TODO`, so their consumption is deferred to follow-on tickets, matching the vision doc's session > post > group > friend rollout priority). `SessionEventsConsumer` (`@RabbitListener`, queue `notification.events.session`, pattern `session.*.*`) deserializes SESSION-15's 6 event DTOs and delegates to `SessionEventProcessor` (a separate `@Transactional` bean — `@Transactional` on a self-invoked method would've silently never gone through the Spring proxy). **Duplicate-delivery dedup built now, not deferred:** `common`'s `OutboxRelay` gained a deterministic AMQP `messageId` (`routingKey:rowId`); a new `processed_messages` marker table (`V055`) makes a RabbitMQ redelivery a safe no-op in the same transaction as the resulting `recordEvent` call(s). Fan-out events (comment created, participant joined) resolve recipients via a new `SessionService.getParticipantIdsByStatuses` (session-api), gated on the session's own status — no notifications at all for a `CANCELLED`/`COMPLETED` session, even for an event published before the status changed; single-recipient events skip self-notification. Malformed/unroutable messages are logged and dropped (permanent failures), while a genuine processing failure is left to propagate for RabbitMQ's normal retry. **Bean-name collision caught by `:server:test`, not module tests:** `session-impl`'s `SessionOutboxRabbitConfig` and this ticket's first draft both declared a `@Bean TopicExchange sportconnectEventsExchange()` — fine in isolation, `BeanDefinitionOverrideException` in the real merged `server` context. **Dedup mechanism itself was broken on the first pass — added `SessionEventsConsumerIntegrationTest` (new `RabbitMqTestContainerBase`, chained onto the existing `RedisTestContainerBase`) after the user asked whether IT coverage existed, and it immediately caught two compounding JPA bugs no Spock spec could see:** (1) `ProcessedMessage.messageId` has no `@GeneratedValue`, so Spring Data's default new-entity check silently routed `save()` through `merge()` (select-then-update) instead of `persist()` — a genuine duplicate never actually threw, it just quietly updated the same row, so redelivery doubled `actorCount` instead of being deduped; (2) forcing `persist()` via `Persistable.isNew()` surfaced that catching the resulting `DataIntegrityViolationException` in application code doesn't help — Spring/JPA marks the transaction rollback-only the instant the low-level exception occurs, so it still failed to commit with `UnexpectedRollbackException`. Fixed by replacing both with `ProcessedMessageRepository.insertIfAbsent`, a native `INSERT ... ON CONFLICT DO NOTHING` that never throws — a duplicate just returns 0 affected rows. Live-verified end-to-end against the real dev stack too: a real HTTP-triggered session invite produced a real `Notification` row; a real join produced the correctly-resolved fan-out (recipient = the other `JOINED` participant, actor correctly excluded from its own notification). Unblocks nothing further yet — NTF-3 (STOMP delivery) and the deferred post/group/friend consumption are next.
- **NTF-3 (2026-08-17, `DONE`, `modules/notification/docs/MVP/NTF-3_STOMP_LIVE_DELIVERY.md`):** STOMP-over-RabbitMQ live delivery — Spring WebSocket STOMP in broker-relay mode (`/ws`, no SockJS), auth via `StompAuthChannelInterceptor` reading the JWT off the CONNECT frame's `Authorization` header (`auth-api`'s `JwtTokenService`, same interface `JwtAuthenticationFilter` uses internally — no query-param workaround needed, unlike `services/chat`'s WS route, since STOMP frames support custom headers). **Mid-ticket architecture pivot, confirmed with the user:** raised the question of whether STOMP makes sense given the future mobile phase — iOS forbids background WebSocket entirely, structurally the same gap FCM/APNs exist to solve. Decided **hybrid**: STOMP stays scoped to web/in-app/connected-session delivery only, FCM deferred to the (already-`PROGRESS.md`-earmarked) mobile phase as a separate future ticket — documented in the vision doc's Client delivery bullet, `PROGRESS.md` §2.7, and this ticket's own Delta note so a future reader doesn't assume STOMP extends to mobile. `SessionEventProcessor` publishes a `NotificationLiveUpdateEvent` per recipient after `recordEvent` (now returning `NotificationRecordResult(notificationId, unreadCount)` instead of `void`); `NotificationLiveUpdateListener` (`@TransactionalEventListener(AFTER_COMMIT)` — a different concern from the vision doc's earlier outbox-durability discussion of the same annotation, documented as such) pushes via `NotificationPushService`/`SimpMessagingTemplate.convertAndSendToUser`, fanning out to every tab/device the recipient has open. Payload is a lightweight ping (`notificationId`, `unreadCount`), not the full `NotificationResponse`. **`reactor-netty` had to be added** — `StompBrokerRelayMessageHandler` needs it and it doesn't come transitively from `spring-boot-starter-websocket`; missing it broke every `@SpringBootTest` in the server module, not just this ticket's own. Client: minimal `useNotificationLiveSocket`/`useUnreadNotificationCount` hooks (`@stomp/stompjs`, new dependency) wired into `AppShell`, a placeholder unread badge on `TopBar` (CLIENT-NOTIF-1 replaces it with the real dropdown), new `/ws` Vite proxy entry. New `NotificationStompIntegrationTest` (real `@SpringBootTest(RANDOM_PORT)`, real RabbitMQ+STOMP via a new `RabbitMqStompTestContainerBase`) proves a consumed session event produces a real STOMP frame end to end — hit and fixed three Windows/Testcontainers-specific gotchas along the way (file-mounting the STOMP plugin was unreliable on this host, fixed via a live `rabbitmq-plugins enable` call instead; the default host-port wait strategy was flaky, switched to a log-message wait; the broker-relay's own connection is async, needed an `isBrokerAvailable()` poll before the test's client connects). Also live-verified against the actual running dev stack (`docker compose` RabbitMQ recreated with the plugin, real `:server:bootRun`, real `@stomp/stompjs` script) both directly and through the real Vite dev proxy — full browser-visual confirmation wasn't possible in this environment (no Chrome extension connection), but everything upstream of the TopBar's own rendering (already Vitest/RTL-covered) is verified. Closes out the notification module's MVP backlog (NTF-1/2/3 all `DONE`).
- **NTF-4 (2026-08-18, `DONE`, `modules/notification/docs/MVP/NTF-4_NOTIFICATION_RESPONSE_ENRICHMENT.md`):** filed mid-pickup of the client's `CLIENT-NOTIF-1` — NTF-1 deliberately shipped `NotificationResponse` with zero enrichment (raw `actorIds`/`entityId`), which would leave the client dropdown unrenderable. `NotificationResponse` gains `actors: List<NotificationActorSummary>` (`id`/`fullName`, batch-resolved via `user-api`'s existing `getUsersByIds`) and `entityTitle` (nullable; the session's `title` for today's SESSION-only scope, via a new `SessionService.getSessionTitlesByIds` batch method on `session-api`, `null` for any future entityType). `NotificationServiceImpl.getNotifications` collects every distinct actor/session id across the whole page before mapping, one batch call each (skipped entirely on an empty page) — same no-N+1 shape as `SessionServiceImpl`'s existing batch-resolution pattern. Same "server denormalizes a display name" precedent as `SessionResponse.createdByFullName`.

#### `server`
- `SportConnectApplication.java` — main entry point with full component scan
- `application.yml` — PostgreSQL, Redis, Liquibase, JWT, mail, CORS, Swagger/OpenAPI configured
- `application-dev.yml` — dev database (`sportconnect_dev`), shorter JWT expiry

#### Database Migrations (Liquibase, all applied)
| Migration | Content |
|---|---|
| V001 | users, roles, user_roles |
| V002 | refresh_tokens, email_verification, password_reset_tokens |
| V003 | sports, facility_types |
| V004 | posts, post_media, post_likes, comments, comment_likes, post_shares |
| V005 | user_follows, hashtags, post_hashtags, notifications, user_blocks, post_reports |
| V007 | group_roles (pre-seeded with 3 roles) |
| V008 | groups table |
| V009 | group_members table |
| V010 | group_join_requests table |
| V011 | group_settings table |
| V012 | adds group_id, is_hidden, is_system_post to posts |
| V013 | updates sports with icon_url, category, min/max players |

**~29 total DB tables.**

### 3.2 Frontend — rebuilt from scratch (old client removed 2026-07-06)

The original CRA-based client (auth pages, social feed, groups UI, localStorage token handling) was
**deleted on 2026-07-06** for a from-scratch rebuild. Functionality the old client had
(login/register, feed, likes/comments, group switching) is re-scoped in the Client MVP Backlog's
AUTH and FEED integration phases (see section 5) — this time with in-memory access tokens +
httpOnly refresh cookie instead of localStorage.

**HF-00 (scaffolding) is DONE** (2026-07-06, `client/docs/MVP/HF-00_PROJECT_SCAFFOLDING.md`): Vite 7 +
React 18 + TS strict + Tailwind v4 (design tokens in `src/index.css` `@theme`, 1:1 with the mockup) +
React Router stub routes + Vitest/RTL + Storybook (addon-a11y) + Playwright (e2e +
visual-regression projects) + ESLint 9 (jsx-a11y)/Prettier, pnpm-managed, re-wired into Gradle
(`./gradlew :client:buildClient`, part of the root `build`). All placeholder checks pass (lint,
2 unit tests, build, 2 Playwright tests, Storybook build).

### 3.3 Test Coverage (all Spock Framework, Groovy)

| Module | Tests | Coverage |
|---|---|---|
| auth-impl | ~35 (4 files) | JWT lifecycle, refresh token, auth filter, token entity |
| user-impl | 23 (3 files) | UserService CRUD, User/Role entity, geospatial |
| sport-impl | ~20 (4 files) | SportService, UserSportProfileService, entities |
| social/post-impl | 13 (1 file) | PostService CRUD, likes, feed, auth checks |
| social/group-impl | 71 (2 files) | GroupService + GroupController, permission system |

**Total: ~162 unit tests, all passing.**

---

## 4. In-Progress / Partially Implemented

### 4.1 Forgot-password endpoint is a placeholder
`AuthController.forgotPassword()` returns success but does not look up the user by email or send a reset email. Needs integration with `UserService.getUserByEmail()`.

### 4.2 Social feature tables exist but no service implementation
These tables were created in V004/V005 but have no business logic or API:
- `user_follows` — to be **dropped** and replaced by `friendships` table (Post MVP ticket B1)
- `hashtags`, `post_hashtags` — extraction + service planned in Post MVP ticket B5
- `post_shares` — deferred to V1 (no sharing in MVP)
- `notifications` — dead, will be **dropped and replaced** (not reused) by a new domain-owned table
  under `modules/notification`, per `documentation/md/vision/NOTIFICATION_MODULE_VISION.md`
  (2026-08-16) — this table's cross-domain FKs and stale `type`/`entity_type` enum predate current
  rules and don't cover `group`/`session`
- `user_blocks` — deferred; not yet planned
- `post_reports` — deferred; not yet planned

### 4.3 Sport thumbnail images not placed yet
The directory `modules/sport/sport-impl/src/main/resources/images/sports/` and V013 migration exist, but the 12 PNG image files need to be placed there and a `WebMvcConfigurer` ResourceHandler needs to be configured.

### 4.4 Scratch files in production modules
- `SportConnectApplication.java` contains an unrelated `lengthOfLongestSubstring()` LeetCode method
- `modules/user/user-impl/src/main/java/com/sportconnect/user/leetcode.java` and its Spock spec are scratch files

---

## 5. Planned / Upcoming Features

### Post Module MVP Backlog (10 tickets, all TODO)
Full detail in `modules/social/post-impl/docs/BACKLOG_MVP.md`.

| Ticket | Title | Key dependency |
|---|---|---|
| A1 | JWT-based identity | — |
| A2 | Fix post delete permission (group owner/admin) | A1 |
| A3 | Group posts membership gate | — |
| A4 ✓ | Comment fixes (depth + post-active check) | — |
| B1 ✓ | Friendship system (replaces user_follows) | A1 |
| B2 ✓ | Personalized main feed | A1, B1 |
| B3 ✓ | Redis like/comment/reply counters | — |
| B4 ✓ | Redis comment preview cache | Sorted Set per post; DEL on delete/post-delete; partial indexes on comments table |
| B5 ✓ | Hashtag service (auto-extract, trending, suggest) | — |
| B6 ✓ | GROUP_BROADCAST management | A1, A2 |

**MVP scope decisions (2026-06-30):** Text-only posts and comments. No media, no sharing, no visibility enforcement, no real-time — all deferred to V1. Friendship replaces following. Feed ordered by `last_interaction_at`. Hashtags auto-extracted from `#word` in content. GROUP_BROADCAST is a separate section with 1-per-group limit and 24h default expiry.

### Client MVP Backlog (SportHub rebuild — 36 tickets, Phase 0 complete, created 2026-07-06)

**HF-0 DONE** (2026-07-06, `client/docs/MVP/HF-0_SHARED_TYPES_AND_MOCK_DATA.md`): home-feed types +
mock data ported from the approved mockup (dynamic timestamps, coverage criteria encoded as Vitest
assertions).

**HF-10a DONE** (2026-07-06, `client/docs/MVP/HF-10a_VISUAL_REGRESSION_HARNESS.md`): visual-regression
harness — reference mockup moved to `client/design-reference/` with the Tabler icon font vendored
(the mockup's CDN link was a 404), 9 committed baselines (375/768/1280px × default/basketball/empty)
under `e2e/visual/__screenshots__/`, deterministic re-runs verified. Phase 0 is complete —
HF-1..HF-6 component tickets are unblocked and parallelizable.

**HF-1 DONE** (2026-07-06, `client/docs/MVP/HF-1_TOPBAR_NAVTABS.md`): TopBar + NavTabs in `src/shared/`
plus the shadcn/ui foundation (token-styled Button/Avatar, `cn()`, `components.json`, `@/` alias),
`@tabler/icons-react`, new design-system utilities (`border-hairline`, `max-w-frame`, 11/13px type
steps), and an `AppShell` layout route giving every page the shared shell with real NavTabs
navigation. 13/13 unit tests, e2e click-through, Storybook stories all green.

**HF-2 DONE** (2026-07-06, `client/docs/MVP/HF-2_SPORTSWITCHER.md`): shared SportSwitcher — controlled
pill row with synthetic "All" pill, 2px accent active border, always-visible dashed "Add sport"
(aria-disabled at the 3-sport cap — mockup parity decision, supersedes the spec's hide-at-cap rule),
pills wrap on narrow screens. Sport types re-homed to `src/shared/types/sport.ts`; shared
`getSportIcon()` registry added. 18/18 tests, 4 Storybook stories verified against the mockup.

**HF-3 DONE** (2026-07-06, `client/docs/MVP/HF-3_POSTCARD_FEED.md`): PostCard + Feed — controlled like
toggle (parent owns state), ramp sport badges, clickable hashtags, per-sport empty state, relative
time via date-fns behind a shared `formatRelativeTime()` helper; new `rampStyles` static class map
and directional `border-hairline-t/b` utilities (fixing a border-stacking bug that also affected
NavTabs). 27/27 tests, 7 Storybook stories, badge colors verified by computed style.

**HF-4 DONE** (2026-07-06, `client/docs/MVP/HF-4_UPCOMINGMATCHES.md`): UpcomingMatches right-rail card —
sport-filtered match list capped at 4 visible (`maxVisible` prop; spec's open question resolved),
open/full CTAs distinct by text, per-match `aria-label`s, new shared `formatStartTime()` (future
counterpart of `formatRelativeTime`). Mock-backed for the whole MVP — no matches backend exists.
40/40 tests, 5 Storybook stories verified against the mockup.

**HF-5 DONE** (2026-07-07, `client/docs/MVP/HF-5_TRENDINGHASHTAGS.md`): TrendingHashtags right-rail
card — full-row clickable hashtag buttons (tag accent left, muted count right), caller-provided
order enforced by test, long tags truncate, muted empty state. Stays global (epic open question #1
resolved: no activeSport filter); FEED-6 later swaps mock for `GET /api/hashtags/trending`.
44/44 tests, 3 Storybook stories verified against the mockup.

**HF-6 DONE** (2026-07-07, `client/docs/MVP/HF-6_GROUPBROADCASTS.md`): GroupBroadcasts right-rail card —
clickable broadcast rows (spec wins over the mockup's static divs), ramp initials avatars,
shared relative time, `line-clamp-2` messages (screenshot check caught that `block` +
`line-clamp-2` silently disables clamping — never combine them). Global like HF-5; FEED-7 later
swaps mock for `GET /api/posts/broadcast`. 48/48 tests, 3 Storybook stories.

**HF-7 DONE** (2026-07-07, `client/docs/MVP/HF-7_HOMEFEEDPAGE.md`): HomeFeedPage assembled — the full
Home Feed screen is now live at `/`. `useHomeFeedData()` hook (CLAUDE.md `{ data, isLoading,
isError }` shape supersedes the epic's flat sketch — this is the FEED/SPORT de-mock seam),
page-local `activeSport` driving Feed + UpcomingMatches in one render pass, synchronous like
toggle, md (768px) rail-stacking breakpoint. Verified in a real browser at 1280/375px.
55/55 tests. **Phase 2 (page integration) complete.**

**HF-8 DONE** (2026-07-07, `client/docs/MVP/HF-8_RESPONSIVE_A11Y_PASS.md`): responsive + a11y pass —
committed axe/overflow gate (`e2e/flows/a11y.spec.ts`, @axe-core/playwright) at 375/768/1280.
Sport ramps pass AA (8.3–8.9:1); two real failures found and fixed: `text-muted` darkened
#888780→#6e6d66 (was 3.4:1; reference HTML updated, 9 baselines regenerated) and NavTabs
overflowed 375px (now scrolls within itself). Keyboard walk verified. 8/8 e2e, 9/9 visual, 55/55 unit.

**HF-10b DONE** (2026-07-07, `client/docs/MVP/HF-10B_VISUAL_REGRESSION_CI_GATE.md`): full-page visual
regression + the repo's **first CI** (`.github/workflows/client-ci.yml`: lint/tsc/unit/e2e/visual
on PRs touching `client/**`, + PR template). One-time human mockup-parity review passed, then
baselines re-taken from the real page (frozen clock) — ongoing gate is tight self-regression
diffing (mockup pixel-match is impossible: computed times, SVG vs webfont icons). Token audit
clean. Manual bootstrap remains: Linux baseline artifact swap + marking the check required
(documented in the summary).

**HF-11 DONE** (2026-07-07, `client/docs/MVP/HF-11_E2E_HOME_FEED_JOURNEY.md`): 7-step Home Feed E2E
journey (`e2e/flows/home-feed-journey.spec.ts`) — load, sport filter, clear, like round-trip,
hashtag/CTA reachability (no-op callbacks asserted as such — premise corrections vs the epic),
Add-sport at-cap state. No MSW (all mock-driven); the MSW handler follow-ups for FEED/SPORT
tickets are recorded on the spec + backlog. 9/9 e2e, 55/55 unit.

**HF-9 DONE — HOME FEED EPIC CLOSED** (2026-07-07, `client/docs/MVP/HF-9_QA_ACCEPTANCE_CHECKLIST.md`):
all 7 acceptance items executed — 6 pass with evidence (Storybook build, 56/56 unit incl. new
repeated-toggle math test, 9/9 e2e, 9/9 visual, HF-10b token audit); item 7 (E2E green *in CI*)
conditional — CI has never executed. Follow-up **HF-12** (CI bootstrap + first green run, mostly
manual GitHub steps) added to the backlog as the epic's release condition. All 14 HF tickets done;
next is Phase 5 (MSW-0/AUTH-0; re-verify auth backlog A2 first).

**HF-12 DONE — CI LIVE AND GREEN** (2026-07-08, `client/docs/MVP/HF-12_CI_BOOTSTRAP.md`): repo work
pushed to GitHub; first `client-ci` runs caught a real bug (`**/lib` gitignore swallowed
`client/src/shared/lib` — CI-only TS2307s, fixed with scoped negation); Linux baselines swapped
via the update-baselines dispatch artifact (PR #2); **fully green run merged**. HF-9 item 7
resolved → Home Feed epic release condition met. Caveat: branch protection unavailable (GitHub
Free + private repo) — red checks block by convention only.

**AUTH-0 DONE** (2026-07-08, `client/docs/MVP/AUTH-0_TYPES_API_CLIENT_STORE.md`): auth types
(`src/features/auth/types.ts`), shared `ApiResponse<T>` envelope (`src/shared/types/api.ts`, new),
axios `apiClient` (`withCredentials`, `/api` proxy, separately-testable `attachAuthHeader`
interceptor), Zustand `authStore` (no persist middleware — the point). Resequenced ahead of MSW-0
(user decision — MSW-0's own acceptance criteria needs this ticket's types first). Backend gap
found and fixed along the way: `AuthServiceImpl.toUserResponse()` was missing `avatarUrl`/
`phoneNumber` entirely (only 6 of the real `UserResponse`'s fields), which the epic doc's own
"reality check" had missed — added both, `HashMap` replacing the null-hostile `Map.of(...)`.
8/8 new unit tests, 64/64 full suite, strict `tsc`, lint, and build all clean.

**MSW-0 DONE** (2026-07-08, `client/docs/MVP/MSW-0_MOCK_SERVICE_WORKER_HANDLER_SETUP.md`): browser-mode
MSW wired into a Playwright fixture (`e2e/mocks/test.ts`, `page.addInitScript` dynamic-imports
`e2e/mocks/server.ts` by URL — `src/` never imports MSW, zero production bundle impact). Scoped to
auth handlers only (`e2e/mocks/handlers/auth.ts`) — feed/groups/sport handlers deferred to
FEED-0/FEED-6/FEED-7/SPORT-1, same resequencing principle as AUTH-0. Self-verifying proof spec
(`e2e/flows/msw-setup.spec.ts`, 4/4 passing) asserts `response.fromServiceWorker()` since no login
UI exists yet to drive this through. 13/13 e2e, 64/64 unit, clean build.

**AUTH-1 DONE** (2026-07-09, `client/docs/MVP/AUTH-1_LOGIN.md`): Login — two-column card
(`LoginPage`/`LoginForm`/`CommunityIllustration`) built against a new `design-reference-login.html`
the user created mid-ticket, which became the authoritative visual spec and expanded scope beyond
the epic's plain text (OAuth buttons rendered-but-disabled per the backlog's OAuth deferral,
password show/hide toggle pulled forward from AUTH-6, illustration + `/register` link built at full
fidelity). `useLogin()` (new `@tanstack/react-query` dependency, first ticket needing it —
`QueryClientProvider` added to `main.tsx`) wraps the mutation and populates `authStore` directly.
Found and fixed a real, previously-invisible bug along the way: `cn()`
(`src/shared/lib/utils.ts`) was silently dropping the custom `border-hairline` utility whenever
merged with a `border-{color}` class — `tailwind-merge` misclassified it into the border-color
conflict group — breaking every `Button` `default`/`outline` variant's border app-wide, unnoticed
until AUTH-1's borderless OAuth buttons had nothing left to mask it. Fixed via
`extendTailwindMerge`; the fix is correctly global but changes Home Feed's already-shipped
rendering, so HF-10b's committed visual-regression baselines are now stale — filed as **HF-13**
(regenerate via the existing `update-baselines` CI dispatch) rather than blocking this ticket.
Verified against both MSW and the real running backend (registered a live user, confirmed
`AuthResponse.user`'s shape matches exactly, including AUTH-0's `avatarUrl`/`phoneNumber` fix).
77/77 unit tests, clean build.

**AUTH-2 DONE** (2026-07-09, `client/docs/MVP/AUTH-2_REGISTER.md`): Register — `RegisterPage`/
`RegisterForm` against `POST /api/auth/register` (auto-logs-in, same `AuthResult` shape as login).
Extracted `AuthShell` from `LoginPage`'s inlined two-column shell so Login and Register share the
same illustration/tagline panel (no `design-reference-register.html` exists; user confirmed reusing
Login's shell plus a disabled OAuth row for visual parity). Found jsdom hardcodes
`tooShort: () => false`, so `minLength` never blocks submission under Vitest/RTL — replaced that
test with an attribute assertion and verified the real constraint manually against a live browser +
the real backend instead. Verified against the real running backend via a throwaway Playwright spec
(fresh registration → auto-login → Home Feed; duplicate email → real `"Email already registered"`
inline, no redirect). 91/91 unit tests, clean build.

**AUTH-3 DONE** (2026-07-09, `client/docs/MVP/AUTH-3_SESSION_BOOTSTRAP.md`): Session bootstrap on app
load — `useSessionBootstrap()` fires `POST /api/auth/refresh` once on mount (App.tsx, every route,
since ProtectedRoute doesn't exist yet), restoring `authStore` from the httpOnly cookie so a valid
session survives a hard refresh; a failed refresh is the normal logged-out case, silent, no visible
error. Guarded with a `useRef` against React 18 StrictMode's dev-only double-invoke of mount
effects, which would otherwise fire two concurrent `/refresh` calls sharing one single-use cookie —
traced through `AuthServiceImpl`/`AuthController` and confirmed harmless even unguarded (loser gets
a 401 with no `Set-Cookie`), but wasteful. `App.test.tsx` restructured so every case renders through
a `QueryClientProvider` (previously only `/login` did — a real gap `App`'s new unconditional
`useSessionBootstrap()` call would have crashed on). Real-backend verification surfaced a genuine,
unrelated bug: `JwtTokenServiceImpl.generateToken()` had no random component, so two tokens for the
same user within the same second collided on `refresh_tokens.token`'s `UNIQUE` constraint (500) —
AUTH-3's automatic on-load refresh made this newly reachable (e.g. a second tab opened right after
signup). Fixed with a `jti` (`UUID.randomUUID()`) claim, bundled into this branch per user decision
— see **A4** (`modules/auth/docs/MVP/A4_JTI_REFRESH_TOKEN_UNIQUENESS.md`). 95/95 client unit tests,
auth-impl suite green, clean build.

**AUTH-4 DONE** (2026-07-10, `client/docs/MVP/AUTH-4_PROTECTED_ROUTE_LOGOUT.md`): ProtectedRoute +
logout — `AppShell`'s route now gated by `ProtectedRoute` (loading state while bootstrapping, `/login`
redirect-back via router state, `/` redirect on `requiredRole` mismatch); `useLogout()` clears the
session even if `POST /auth/logout` fails. Logout entry point is a new avatar dropdown menu (new
`DropdownMenu` primitive on `@radix-ui/react-dropdown-menu`, new `--shadow-menu` token) — direction
approved via an HTML mockup pitch built from real design tokens before implementation, verified via
Storybook rather than frozen as a visual-regression baseline (too small an addition to the *existing*
TopBar for that machinery). Redirect-back after auth applies to both Login and Register, per user
decision. Found and fixed a real, unrelated regression: `ProtectedRoute` broke 4 previously-green E2E
specs that assumed unauthenticated access to Home Feed (`a11y`, `smoke`, `home-feed-journey`, the
visual-regression spec) — fixed with a new `seedAuthenticatedSession()` E2E helper, after two dead
ends confirmed empirically (direct cookie injection is invisible to MSW's private
`localStorage`-backed cookie store; a raw mocked-fetch login races AUTH-3's bootstrap effect against
MSW's per-navigation worker-ready handshake, ~80% failure rate under parallel workers). Working design
drives the real login form and relies on `ProtectedRoute`'s own redirect-back mechanism, reliable
across repeated parallel runs. Home Feed's 9 committed visual-regression baselines are now stale
(TopBar's markup changed) — filed as **HF-14**, same process as HF-13, not executed here.
Added `PublicOnlyRoute` (new, inverse of `ProtectedRoute`) after review: an already-authenticated
visitor manually navigating to `/login`/`/register` previously just saw the form again, unguarded —
now redirects to Home Feed. Hit and fixed a second race the same shape as AUTH-3's StrictMode one:
`PublicOnlyRoute`'s reactive redirect competed with a just-completed login's own `navigate()` call
(both triggered by the same `setSession()` update) — fixed by deciding `redirect` vs `render` once,
guarded so it fires exactly one time (`useState` + a conditional `setState` during render, not a
`useRef` — the ref version passed every test but failed `pnpm lint` under
`eslint-plugin-react-hooks` v7's `react-hooks/refs` rule; the natural `useEffect` replacement then
tripped `react-hooks/set-state-in-effect`, landing on React's own documented pattern instead).
115/115 client unit tests, 13/13 e2e, clean build.

**HF-14 DONE** (2026-07-10, `client/docs/MVP/HF-14_REGENERATE_VISUAL_BASELINES.md`): regenerated
Home Feed's 9 committed visual-regression baselines via the `update-baselines` CI dispatch,
following AUTH-4's TopBar avatar-menu change (same pattern as HF-13's `cn()` follow-up). Diffed old
vs. new before replacing (all 9 genuinely changed) and human-reviewed two of them — the avatar
chevron renders correctly, nothing else shifted.

**AUTH-5 DONE** (2026-07-11, `client/docs/MVP/AUTH-5_401_REFRESH_RETRY_INTERCEPTOR.md`): 401
refresh-retry interceptor — `apiClient.ts`'s response interceptor gained an exported
`handleResponseError()` (same testability pattern as AUTH-0's `attachAuthHeader`): on a `401`, one
silent `/auth/refresh` + retry via `apiClient.request()`, excluding `/auth/refresh`/`/auth/login`/
`/auth/register` from the retry flow (recursion risk / not an expired-session scenario) but
deliberately *not* excluding `/auth/logout` (user decision — a logout racing an expired token
should still fully revoke server-side). Concurrent 401s share one module-level `refreshPromise` so
they don't race the backend's single-use refresh-token rotation. Refresh failure clears the session
and relies on `ProtectedRoute`'s existing reactive redirect rather than a manual
`window.location` jump. Verified against the real running backend (not just MSW): forced a `401` on
`POST /auth/logout` via Playwright route interception through the real TopBar dropdown, observed
`401 → refresh 200 → logout 200` — Home Feed itself has no real endpoint to force a 401 against yet
(still mock-backed pending FEED-1), so logout was the available real authenticated call. 13/13 new
+ 124/124 client-wide unit tests, clean build.

**AUTH-6 DONE** (2026-07-12, `client/docs/MVP/AUTH-6_AUTH_HARDENING.md`): auth hardening — scope split
during Phase 1: rate-limit error surfacing pulled out entirely after confirming the backend has no
rate-limiting implementation at all (no filter, no `bucket4j`/`resilience4j`, no config — documented
as an unbuilt TODO in `README_AUTH_SETUP.md`), filed as backend ticket **A5**
(`modules/auth/docs/BACKLOG_MVP.md`) instead of building against a made-up response shape; show/hide
toggle was already done in AUTH-1. Remaining scope — a11y hardening — extended `e2e/flows/
a11y.spec.ts` (HF-8's own delta said to extend it, not fork it) with an axe scan + no-overflow gate
for `/login`/`/register` at 375/768/1280px, plus dedicated Tab-order tests (axe doesn't check
interaction). First axe run caught a real bug: the primary submit button's white-on-`#378add` text
is 3.59:1, failing WCAG AA — traced to `design-reference-login.html`'s own inline style, not an
implementation drift (the mockup itself violates its own accessibility baseline). Fixed with a new
`--color-accent-solid` token (6.53:1) and updated the reference HTML to match, same pattern as HF-8's
`text-muted` fix. 124/124 unit tests unaffected, 27/27 e2e (21 in the extended a11y spec) pass, clean
build.

**AUTH-8 DONE** (2026-07-13, `client/docs/MVP/AUTH-8_E2E_AUTH_JOURNEY.md`): E2E auth journey — ships 6 of
the epic's 7 steps across two independent tests (not one continuous journey) and drops the "zero real
network calls" acceptance criterion, all tracing to one real, instrumented finding: MSW's
per-navigation Service Worker setup races the app's own bootstrap fetch, and the race gets *worse*
with more navigations in a test (confirmed via real timing data — Vite's module cache speeds up the
app's mount on repeat navigations, MSW's SW handshake doesn't get the same speedup, so the gap widens
in the app's favor). Four fixes tried and rejected before concluding this needs an architecture
change: a cookie mirror (necessary but not sufficient — real `Set-Cookie` is never honored for a
mocked response), gating the refresh request via `page.route()` (bypasses SW dispatch entirely),
gating the app's entry module the same way (deadlocked), and bounded retries (made it *worse* — 15
retries had a 0% success rate where 5 occasionally worked). Filed as backend/infra ticket **MSW-1**
(`client/docs/BACKLOG_MVP.md`) recommending a standalone mock HTTP server to replace the
per-navigation Service Worker setup entirely; step 5 (reload-persistence) deferred there. Step 6
(simulated expired session) redesigned to trigger via AUTH-5's 401-retry interceptor instead of a
reload — reaches the same target state reliably (20/20 clean runs under repeated parallel load, vs.
the reload version's ~35–60% failure rate) without ever risking the race. 124/124 unit tests
unaffected, 29/29 e2e pass across 6 consecutive full-suite runs.

**AUTH-7 DONE** (2026-07-13, `client/docs/MVP/AUTH-7_QA_ACCEPTANCE_CHECKLIST.md`): QA/acceptance pass
for the whole auth epic — 5/5 items pass. Drove the real UI (no MSW) against a real running backend
with a standalone Playwright script: register → auto-login → reload-persists-session → logout →
deep-link-redirect → re-login, 8/8 assertions green, zero tokens ever in `localStorage`/
`sessionStorage`. Re-verified BE-1/BE-2 directly against `AuthController.java` source (cookie-based
refresh, header-derived logout with no query param — confirmed live via `curl`, not just trusted from
the backlog note). `pnpm e2e` (29/29, including both `auth-journey.spec.ts` tests), `pnpm test`
(124/124), clean `tsc -b`/lint used as a local proxy for the "passes in CI" item, since this session
has no GitHub Actions access — flagged as a follow-up for a human to confirm on the actual
`client-ci` run. **Phase 5 (auth integration) is now fully closed.**

**FEED-0 DONE** (2026-07-13, `client/docs/MVP/FEED-0_TYPES_TANSTACK_QUERY_HOOKS_SCAFFOLD.md`): Phase 6
kickoff — `src/features/feed/types.ts` + 10 TanStack Query hooks (`usePersonalFeed`, `useGroupFeed`,
`usePostsByHashtag`, `useTrendingHashtags`, `useActiveBroadcasts`, `useUserGroups`, `useLikePost`,
`useUnlikePost`, `useDeletePost`, `useCreatePost`), plus `e2e/mocks/handlers/feed.ts`. No UI wiring —
foundation only. Live-backend verification (register/create/like/comment against a real running
server, not just MSW) found and filed two real backend bugs: **A9** (`PostResponse` never populates
`userFullName`/`sportName`/`shareCount` — blocks FEED-1) and **A10** (`GET /api/posts/hashtag/{tag}`
500s unconditionally, a query-generation bug — blocks FEED-6), both in
`modules/social/post-impl/docs/BACKLOG_MVP.md`. Also filed forward-looking Snowflake-ID migration
tickets (`modules/social/post-impl/docs/BACKLOG_V1.md` · C11, `modules/social/group-impl/docs/
BACKLOG_V1.md` · A1) after finding `User`'s UUID-vs-everything-else's-`BIGSERIAL` id split has no
documented rationale anywhere in the repo — ids stay `number` for now, by deliberate decision, not
oversight. One test-infra fix: `tsconfig.node.json` couldn't resolve a transitively-pulled `@/` alias
import (switched `module`/`moduleResolution` from `nodenext` to `esnext`/`bundler`, added `paths`).
One flaky pagination test replaced with a pure-function unit test after confirming via
`--no-file-parallelism` it was CPU contention, not a logic bug. 142/142 unit tests (3 consecutive
clean runs), 29/29 e2e, clean build/lint.

**A9 DONE** (2026-07-13, `modules/social/post-impl/docs/MVP/A9_POSTRESPONSE_MISSING_FIELDS.md`): fixed
`PostServiceImpl.mapToResponse()` never populating `userFullName`/`userAvatarUrl`/`sportName`/
`shareCount` (found during FEED-0's live-backend verification). Added
`SportService.getSportsByIds()` (new cross-domain batch method, `sport-api`/`sport-impl`, first
dependency from `post-impl` on the sport domain), batched the user/sport lookups per page the same
way A6/A7 already batched hashtags, and reused `CommentServiceImpl`'s exact `"Unknown User"` fallback
convention rather than inventing a new one. `shareCount` hardcoded to `0` (real sharing logic stays
deferred to V1's `C6`). Filed a follow-up (`modules/sport/sport-impl/docs/BACKLOG_MVP.md` · **A5**,
caching sport lookups) rather than building caching into this bug fix, per user direction during
design review — sport data is effectively static at runtime, but eviction strategy is its own
decision. Verified live against a running backend: `userFullName`/`sportName`/`shareCount` all
populate correctly now, on both the single-item and paginated/batched code paths, with a `null`
`sportId` still resolving to `sportName: null` without erroring. All post-impl and sport-impl tests
pass, whole-server build clean. **`:server:test`'s actual `@SpringBootTest` integration layer was
missed in the first verification pass** — asked directly whether IT tests were checked, ran them,
and `PostControllerIntegrationTest.shouldCreatePost` failed 500 (`Table "sports" not found"`): the
test profile's hand-maintained H2 `schema.sql` never had a `sports` table, since nothing before A9
queried it from a test-scoped path. Fixed by adding the table (mirroring the real Liquibase
migration's shape, no seed data). Full `:server:test` re-run green afterward.

**A10 DONE** (2026-07-14, `modules/social/post-impl/docs/MVP/A10_FIX_HASHTAG_ENDPOINT_500.md`): fixed
`GET /api/posts/hashtag/{tag}` 500ing on every call — `PostController`'s `@PageableDefault(sort =
"lastInteractionAt")` made Spring Data JPA append a second `ORDER BY` resolved against
`findPostsByHashtag`'s query root (`PostHashtag`, which has no such field), throwing
`UnknownPathException` before the repository's own static `ORDER BY ph.post.lastInteractionAt`
ever ran. Fixed by dropping the conflicting default sort from the controller (confirmed safe: the
client's `usePostsByHashtag` hook never sends a `sort` override, and `HashtagController`'s other
two paginated endpoints already use this same no-default-sort pattern) rather than restructuring
the query. Added a real `PostControllerIntegrationTest` case (no existing Spock coverage could
catch this — it's a Hibernate query-generation bug, invisible to a mocked-repository unit test),
which surfaced two more pre-existing test-infra gaps fixed in the same pass: `schema.sql` had no
`groups`/`group_members`/`group_roles` tables at all (nothing in `:server:test` had ever exercised
a real, unmocked `GroupService` call before — `getPostsByHashtag` does, for any authenticated
caller), and the new seed data for `group_roles` broke context reuse across test classes (H2
persists across separate `@SpringBootTest` context loads within one suite run, so a second
`schema.sql` execution hit a primary-key violation on a plain `INSERT`) — fixed via H2's `MERGE
INTO ... KEY(id)`. `:modules:social:post-impl:test` and `:server:test` (28/28) both green.

**Cursor pagination design + V1 ticket C12 filed** (2026-07-13,
`documentation/md/CURSOR_PAGINATION_MIGRATION.md`,
`modules/social/post-impl/docs/BACKLOG_V1.md` · C12): design discussion on why `Page<PostResponse>`
(offset `Pageable`) is the wrong shape for `post-impl`'s five feed-shaped read endpoints
(`/feed`, `/mine`, `/broadcast`, `/hashtag/{tag}`, `/group/{groupId}`) — a `COUNT(*)` on every
request, offset drift under concurrent inserts (duplicate/skipped posts on scroll), and `OFFSET`
scan cost growing with scroll depth. Decision: keyset/cursor pagination, new shared
`CursorPage<T>` in `modules/common`. Sequenced as C12, explicitly **after** C11 (the Snowflake ID
ticket filed during FEED-0) rather than independently: a cursor built from today's `BIGSERIAL` id
would encode a raw sequential value, and C11 landing afterward would change every id's
numeric range/ordering at the migration boundary, breaking any cursor already issued — shipping
C11 first avoids a transitional cursor format entirely. Confirmed via `PostRepository.java` that
four of the five endpoints order by creation (id-sortable once C11 ships) but
`findPersonalizedFeed` (`/feed`) orders by `lastInteractionAt` (bumped independently of id on new
likes/comments), so that one endpoint needs a compound `(lastInteractionAt, id)` cursor rather than
id alone. Also traced the client-side coupling: FEED-0's `PageResponse<T>` type and
`useInfiniteQuery`-based hooks (`usePersonalFeed`/`useGroupFeed`/`usePostsByHashtag`/
`useActiveBroadcasts`, `getNextPageParam()`) all assume numeric page params and will need a
follow-up client ticket when C12 is scheduled, same pattern as C11's own client-impact note.
Design/ticket only — no code changed.

**FEED-1 DONE** (2026-07-14, `client/docs/MVP/FEED-1_FEED_POSTCARD_REAL.md`): de-mocked Home Feed's
`Feed`/`PostCard` against the real `GET /api/posts/feed` — larger than a data-source swap, since
HF-3 shipped with zero pagination affordance (flat mock array) and a completely different `Post`
shape. Added: real optimistic like/unlike/delete (`onMutate`/`onError`/`onSettled` against a new
shared `optimisticFeedUpdates.ts` cache helper), a new `useInfiniteScrollSentinel` hook
(`IntersectionObserver` + an always-rendered "Load more" button as the required keyboard/
screen-reader fallback), a temporary `sportIdMap.ts` bridging `SportKey` to the backend's real
`sportId` (confirmed live: Soccer=5, Basketball=6, Tennis=2 — the backend has no sport actually
named "Football"), and a new "..." delete menu on `PostCard` (reusing `TopBar`'s dropdown-menu
primitive), shown only for the caller's own posts. **Found and fixed a real bug in FEED-0's
already-built MSW fixtures while extending them, not replacing them:** `mockPost.sportId` was `1`
(Badminton) with `sportName: 'Football'` — inconsistent with the real backend; corrected to `5`
(Soccer). Also made the feed MSW handlers **stateful** (mutated by like/unlike/delete/create)
after catching — first in Vitest, then confirming the same root cause would hit e2e too — that a
stateless handler gets clobbered by the mutation's own background `invalidateQueries` refetch,
which a real backend wouldn't do (it would confirm the new state, not revert it). Rewrote
`home-feed-journey.spec.ts` (added a new delete step), `a11y.spec.ts`, and `app-home-feed.spec.ts`
(empty state now uses a real MSW override, replacing the `?visual-state=empty` seam per HF-10b's
own delta). Verified live against the actually running backend end-to-end (register → create →
feed → like → unlike → delete → hashtag, all correct — re-confirming A9/A10 still hold) and via a
real browser (Playwright, no MSW) against the real Vite dev server. `pnpm vitest run` 164/164,
`playwright --project=e2e` 29/29, Storybook builds clean. All 9 Home Feed visual-regression
baselines diffed at the time (real content + new delete-menu rendering, confirmed via direct image
inspection, not a regression) — filed as follow-up **HF-15**, now also `DONE` (see below).

**HF-15 DONE** (2026-07-14, `client/docs/MVP/FEED-1_FEED_POSTCARD_REAL.md`): regenerated Home Feed's
9 committed visual-regression baselines via the `update-baselines` CI dispatch, following FEED-1's
real feed content + new delete-menu rendering. Only 6 of the 9 actually changed byte-for-byte
(`default`/`basketball` at all 3 breakpoints) — the 3 `empty` state baselines came back
byte-identical to what was already committed, because the empty state's rendered result didn't
actually change: matches are still emptied via the `?visual-state=empty` query param, and the feed
is now emptied via a real MSW override (`seedEmptyFeedOnNextLoad`) instead of the old seam, but
both produce the same empty page. Human-verified the new `default`/`basketball` captures show the
3 real posts, correct sport badges, correct like/comment counts, and the 2 delete-menu icons as
expected. `pnpm exec playwright test --project=visual-regression` still reports all 9 as
"different" **when run locally on Windows** — expected per HF-12's own note (baselines are
Linux-rendered; local Windows runs diverge on font rendering; CI is authoritative). Confirmed via
direct diff-image inspection that the residual local diff is sub-pixel text-position/anti-aliasing
noise, not a content mismatch — same text, same layout in both images.

**FEED-2 DONE** (2026-07-14, `client/docs/MVP/FEED-2_COMMENTSECTION_REAL.md`): built a new real comment
thread (`CommentSection`, opened as a modal from `PostCard`'s comment icon) — no
`CommentSection` existed anywhere before this ticket, and no `design-reference-*.html` covered it,
so 3 scope questions (modal vs. inline, reply-to-comment in/out of scope, pagination style) were
confirmed with the user before implementation. Wired `GET`/`POST /posts/{postId}/comments`, delete,
and like/unlike, with FEED-1-style optimistic mutations (only a **root** comment's create/delete
touches the parent post's `commentCount` — verified directly against
`CommentServiceImpl`'s Redis counter keys, not assumed). New shared `Dialog` primitive
(`src/shared/ui/dialog.tsx`) and `--color-overlay` token. Mid-implementation design correction:
`CommentSection` initially owned its own data hook, breaking the established
presentational/controlled convention every other Home Feed component follows (and the reason none of
them need a `QueryClientProvider` to run in Storybook) — refactored so `HomeFeedPage` owns
`useCommentsData()` instead. **Found and fixed a real cache-rollback bug** in `useDeleteComment`:
two overlapping snapshots (one comments-only, one broader `feedKeys.all`) meant the broader one,
captured *after* the comment was already spliced out, silently clobbered the correct rollback on
error — caught by a dedicated test, fixed by taking one snapshot before either mutation runs.
Verified live against the actually running backend (register → create post → create root comment →
`commentCount` 0→1 → create reply → `commentCount` unchanged → like/unlike → delete reply → delete
root → `commentCount` 1→0, all matching the client's optimistic assumptions) and via a real browser
walkthrough (open dialog → post → like → close → confirm count updated → reopen → delete → empty
state). `pnpm vitest run` 198/198, `playwright --project=e2e` 29/29 (single-worker — 4 a11y specs
flake under this machine's default parallel workers, confirmed as timeout flakiness not a real
violation), `pnpm build` clean, Storybook stories visually confirmed. All 9 Home Feed
visual-regression baselines diff again (`PostCard`'s comment `<span>` → `<button>`) — filed
follow-up **HF-16** (`TODO`), same HF-13/14/15 precedent.

**FEED-2 addendum** (2026-07-14, same day, `client/docs/MVP/FEED-2_COMMENTSECTION_REAL.md`): a
retroactive `design-reference-post-modal.html` was extracted from the shipped dialog, then hand-
revised by the user into a richer design and the implementation brought in line with it —
`CommentSection`'s header now shows the commented-on post (author/time/sport badge, close button
stacked above the badge) instead of a generic "Comments" title, with the post's content repeated
above the comment list; the composer/reply "Post" buttons now swap muted-gray→solid-blue on
disabled/enabled (a scoped `Button` `className` override, not a new variant). `pnpm test` 200/200,
typecheck/lint/build clean, re-verified live against the running backend (confirmed the button's
actual computed background-color changes, not just a class name). Filed **FEED-11** (`TODO`) to add
`visual-regression` Playwright coverage for the modal — it has none today (Storybook + Vitest only),
unlike Home Feed's page-level baselines.

**FEED-2 follow-up, filed after merge** (2026-07-14, PR #32 already merged, so filed rather than
built on the merged branch): the user asked for the comment modal to fetch its own post
(`GET /api/posts/{postId}`) instead of reading it out of `HomeFeedPage`'s already-loaded feed cache,
specifically so the modal becomes reachable by a direct URL (a shared link, notification deep link,
or a post outside the currently loaded feed pages) rather than only openable by clicking through an
already-rendered post card. Filed as **FEED-12** (`TODO`) — a new `usePost(postId)` hook, a
`/posts/:postId` route, and sane close/back behavior when opened via direct URL. Sequenced before
**FEED-11** in the backlog's dependency notes (not a hard block): once the modal is URL-addressable,
FEED-11's visual-regression spec can `page.goto()` it directly instead of clicking through the feed.

**HF-16 DONE** (2026-07-14, `client/docs/BACKLOG_MVP.md`): regenerated Home Feed's 9
visual-regression baselines via the `update-baselines` CI dispatch, following FEED-2's `PostCard`
comment `<span>` → `<button>` change. Only 6 of the 9 actually changed byte-for-byte
(`default`/`basketball` at all 3 breakpoints) — the 3 `empty`-state baselines came back
byte-identical, since the empty state renders zero posts and the comment button never appears in
that capture. Human-verified the changed captures show correct content/layout/counts at all 3
breakpoints. `pnpm exec playwright test --project=visual-regression` still reports all 9 as
"different" **when run locally on Windows** — expected per HF-12's own note (CI is the authoritative
Linux-rendered environment); confirmed via direct diff-image inspection of the byte-identical
`empty` state that the local diff is purely Windows/Linux font-rendering noise, not a content
mismatch.

**FEED-3 DONE** (2026-07-14, `client/docs/MVP/FEED-3_CREATEPOSTFORM_REAL.md`): built the real post
composer (`CreatePostForm`, `src/features/home-feed/components/`) wired to `useCreatePost()` —
content-only (5000-char limit), Photo/Location/Tag-sport stay inert per the ticket's design delta;
only USER_FEED posts from this composer (group posting waits on FEED-4/5). `useCreatePost`'s
onSuccess now prepends the real server-returned post directly into the one feed cache it belongs to
(`optimisticFeedUpdates.ts`'s new `prependPostToFeedCache`) instead of a blanket invalidate, meeting
the "prepend without a full refetch" acceptance criterion; `onSettled` still invalidates in the
background for eventual consistency. Hoisted `POST_BUTTON_DISABLED_OVERRIDE` (the muted-gray→
solid-blue disabled swap) from `CommentSection` into `shared/ui/button.tsx` since this ticket made
it a 3rd call site (also consolidated `CommentItem`'s inlined copy). Renamed
`design-reference-home-feed-v2.html` → canonical `design-reference-home-feed.html` per the backlog
delta (also fixed a stray CDN icon-font link the v2 file shipped with, back to HF-10a's vendored
path). Live-verified against the real running backend (registered a test user, browser walkthrough):
composer renders, Post button enables/disables correctly (blue/white when enabled, confirmed via a
zoomed screenshot after the full-page screenshot looked ambiguous), posting prepends the real post
with correct author/timestamp and clears the textarea, renders cleanly at 375px. `pnpm exec vitest
run` 213/213, `pnpm exec tsc -b` clean, `pnpm lint` clean, `pnpm exec playwright test --project=e2e`
29/29 (confirms the new composer doesn't break `home-feed-journey`/`a11y`/`smoke`). Visual-regression
baseline regen (composer shifts Home Feed's 9 committed baselines, same as HF-13/14/15/16) was
planned HF-15/16-style (same branch, before merge) but the PR merged first — done as a same-day
follow-up instead, see below.

**FEED-3 baseline regen DONE** (2026-07-15, `client/docs/BACKLOG_MVP.md` · FEED-3 entry): regenerated
Home Feed's 9 committed visual-regression baselines via the `update-baselines` CI dispatch, following
FEED-3's composer landing. All 9 changed byte-for-byte this time (unlike HF-16's 6-of-9) — the
composer renders on every state including `empty`, unlike HF-16's comment button which only appeared
on rendered posts. Human-verified `default`/`empty`/`basketball` at all 3 breakpoints — composer,
sport badges, and like/comment counts all correct, nothing else drifted. `pnpm exec playwright test
--project=visual-regression` still reports all 9 as "different" locally on Windows — expected per
HF-12's note (CI is the authoritative Linux-rendered environment); confirmed via diff-image
inspection the local diff is pure sub-pixel font-rendering ghosting, not a content mismatch.

**FEED-4 DONE** (2026-07-15, `client/docs/MVP/FEED-4_GROUP_SWITCHING_REAL.md`): built group switching as
a new **Groups page** (`/groups`, replacing the `ComingSoonPage` stub), not an inline control on Home
Feed as the epic implicitly assumed — user decision after a design discussion, since a group's own
sport (`Group.sportId`) naturally bounds the switcher to a handful of pills per sport instead of an
unbounded dropdown. `activeSport` promoted from `HomeFeedPage`'s local state into a new shared
`feedSpaceStore.ts` (Zustand) alongside `selectedGroupId`, so the Groups page inherits and can change
the same sport filter Home Feed uses; switching sport always resets the group selection back to "All"
(groups are 1:1 with a sport). Zero joined groups for the active sport renders "Join Group"/"Create
Group" as two buttons (no-ops until FEED-5); one or more collapses both into a right-aligned "..."
menu instead. No post composer on "All" (no single group to attribute a post to) — reusing
`Feed`/`PostCard`/`CreatePostForm`/`CommentSection`/`CommentItem` on the new page required promoting
them from `features/home-feed/components/` to `shared/components/` (git mv, no logic changes).
"All" on the Groups page has no aggregate backend endpoint, so it derives from `usePersonalFeed()`
(which already blends in sport-matched `GROUP_POST`s) filtered client-side. Fixed a latent e2e fixture
bug along the way: `mockGroup.sportId` was `1` (Badminton), never matching the app's 3 known sports
despite the group's own football theming — the first ticket to actually filter by it. `tsc -b`/`eslint`
clean, `pnpm test` 51/51 files (232/232 tests). Live-verified in a real browser via a temporary
Playwright script (not committed): confirmed all 5 requested states — both switchers render, zero-vs-
nonzero-groups button/menu collapse, composer show/hide on group selection, and sport-switch reset —
via screenshots and `aria-pressed` assertions.

**FEED-5 DONE** (2026-07-15, `client/docs/MVP/FEED-5_GROUP_CREATE_JOIN_MODALS.md`): wired real group
creation (`POST /api/groups`) and join requests (`POST /api/groups/join-requests`) into FEED-4's
`GroupSpaceSwitcher` entry points. Joining is by group **name**, not id (`CreateJoinRequestRequest`
has no `groupId` field), so `JoinGroupModal` searches/browses `GET /api/groups/public` rather than
taking a raw name. Mid-ticket scope addition (user decision): the Groups page's right rail now
matches Home Feed's exactly — required relocating `UpcomingMatch`/`TrendingHashtag`/`GroupBroadcast`
(types, mock hooks, and their components) from `home-feed/` to `shared/` the same way FEED-4 already
relocated `sportProfiles`, and deleting the now-empty `home-feed/mockData.ts`. `GroupSpaceSwitcher`'s
zero-groups buttons restyled to match `SportSwitcher`'s dashed "Add sport" pill, with search/plus
icons also added to the "..." dropdown's menu items. Mid-implementation refactor: the modals
initially called their data hooks directly, which broke Storybook testability and this project's
"presentational and controlled" component convention — refactored to presentational components fed
by `GroupsPage` (new `useJoinGroupModalData.ts` mirrors `useCommentsData`'s role for the join
search/mutation state); both modals reset their fields via a changing `key` prop on open rather than
an effect calling `setState` (React's own `react-hooks/set-state-in-effect` guidance). New MSW
`groups.ts` handler file (first ticket needing new group endpoints) is stateful, and moved
`GET /groups/user/:userId` out of `feed.ts` into it — that handler was static before, which would
have clobbered `useCreateGroup`'s optimistic cache write on the mutation's background refetch.
`tsc -b`/`eslint` clean, `pnpm test` 60/60 files (268/268 tests, up from 51/232 at FEED-4). Live-
verified in a real browser (temporary Playwright script, not committed): rail parity, menu/button
icons, created a group (appeared instantly, ramp-colored, auto-selected, composer shown), searched
and requested to join a group (row flipped to "Pending" in place). Caught and fixed one real bug
during that verification: `usePublicGroups` had no `enabled` gate, so the join modal's hook kept
fetching in the background even while closed.

**SPORT-1 DONE** (2026-07-15, `client/docs/MVP/SPORT-1_SPORT_SWITCHER_REAL.md`): de-mocked
`useSportProfiles()` against the real `GET /api/sports/profiles/user/{userId}`, closing out the last
mock-backed piece of HF-2's SportSwitcher. Mapping reuses `sportIdMap.ts`'s existing
`sportKeyForId()` (the same bridge FEED-1/FEED-4 already use for posts/groups) rather than a second
id↔key table; `label`/`icon`/`colorRamp` come from a new static `SPORT_PROFILE_CONFIG`, per the
ticket's own instruction to reuse sport-impl's A3 static-config approach instead of a
backend-driven mapping. Inactive profiles and any `sportId` outside the client's known `SportKey`s
are silently dropped rather than surfaced as an error. Found and fixed a latent bug along the way:
`UpcomingMatches.tsx` indexed `sportsByKey[match.sport]` unconditionally, safe only under the old
always-3-sport mock — now falls back to rendering without the sport badge (same pattern
`PostCard`/`Feed.tsx` already use), required by the ticket's own "zero sport profiles doesn't break
the page" acceptance criterion. **Scope addition mid-ticket:** "Add sport" was upgraded from a
callback-only no-op to a real flow — `AddSportModal` (sport + skill level required, years of
experience optional; same presentational/controlled shape as `CreateGroupModal`) and a new
`useAddSportProfile()` mutation wrapping `POST /api/sports/profiles`, cache-writing into
`useSportProfiles`' query via a shared `sportProfilesQueryKey` helper so the switcher updates without
a refetch round trip. Wired identically into HomeFeedPage and GroupsPage. New MSW `sport.ts` handler
file, stateful for all three endpoints (GET profiles, GET catalog, POST profiles) so a created
profile actually appears on refetch, same reasoning as `groups.ts`'s stateful group-creation handler.
`tsc -b`/`eslint` clean, `pnpm vitest run` 62/62 files (282/282 tests), `playwright --project=e2e`
29/29 passing. Live-verified against the real running backend and dev server (not MSW) in two passes:
registered a fresh user and confirmed the zero-profile state renders cleanly, then created 3 real
sport profiles via the API and confirmed all 3 pills render with the correct ramp/icon and "Add
sport" goes `aria-disabled` at the cap; separately, registered a second user and drove the actual
`AddSportModal` UI three times in a row (not the API) — submit gated on skill level, the pill appears
immediately without a reload, the picker correctly excludes already-added sports, and the real
backend's own cap makes "Add sport" unreachable after the third. Screenshots reviewed directly both
passes; verification scripts were temporary, uncommitted scratch files.

**Bug fix — Groups page composer 400s on every real group post** (2026-07-15, found while discussing
what to call FEED-3's composer area, not a backlog ticket): `useGroupsPageData.ts`'s `createPost`
called `createMutation.mutate({ content, groupId })` with no `postType`. `PostServiceImpl.createPost`
defaults an omitted `postType` to `USER_FEED`, then rejects `USER_FEED` + a non-null `groupId`
outright ("USER_FEED posts cannot be associated with a group") — so every group post was a guaranteed
400 against the real backend. FEED-4/FEED-5's own test suites never caught this because
`e2e/mocks/handlers/feed.ts`'s `POST /api/posts` handler didn't replicate that cross-field rule (it
happily accepted any `postType`/`groupId` combination) — exactly the gap `client/CLAUDE.md`'s testing
convention already calls out ("MSW passing does not prove the real backend still matches its
documented contract"). Fixed by sending `postType: 'GROUP_POST'` explicitly; also tightened the MSW
handler to enforce the same rule, so this exact bug class can't silently reappear and pass CI again.
`tsc -b`/`eslint` clean, full suite still 62/62 files (282/282 tests) — one existing test's expected
payload updated to include `postType: 'GROUP_POST'`. Live-verified against the real backend (not
MSW): registered a user, created a sport profile and a group via the API, then drove the actual
Groups page composer in a browser — confirmed `POST /api/posts` now returns `201` with
`postType: GROUP_POST` (previously would have been `400`), and the post renders in the group feed
immediately. Verification script was a temporary, uncommitted scratch file.

**FEED-6 DONE** (2026-07-15, `client/docs/MVP/FEED-6_TRENDINGHASHTAGS_REAL.md`): de-mocked
`shared/hooks/useTrendingHashtags.ts` against the real `GET /api/hashtags/trending`
(FEED-0's `useTrendingHashtags`), mapping the backend's no-leading-`#` `Hashtag` shape to the
client's `#`-prefixed `TrendingHashtag` convention. The click-through destination (unscoped by the
epic — no mockup covers it, same gap FEED-2 hit for comments) was resolved via a design
conversation: a **modal** (`HashtagPostsModal`, reusing `shared/ui/dialog.tsx` and `Feed` directly),
not a route — fully interactive (real like/unlike/delete/comment via a new
`useHashtagResultsData(tag, isOpen)` hook), wired identically into Home Feed and the Groups page.
Opening a post's comments from inside the hashtag modal closes it first, then opens
`CommentSection`, rather than stacking two dialogs. `usePostsByHashtag` gained an `enabled` param
(same reasoning as `useComments`) since the new hook is called unconditionally from the page.
**Bug found and fixed post-implementation (manual testing, before merge):** the first cut cleared
`activeHashtag` in the same handler that opened comments, which — because React batches both
state updates into one render — immediately swapped `useHashtagResultsData` to a different, empty
query before `activeCommentsPost`'s fallback lookup could read it, so `CommentSection` opened with
a null `post` (header/repeated content silently missing, comments themselves still worked). Fixed
by splitting "which tag to keep fetching" (`activeHashtag`) from "is the modal visually open"
(new `isHashtagModalOpen`) — opening comments now only hides the modal, leaving the tag's query
alive for the fallback; `activeHashtag` clears only on a real dismissal. Strengthened the existing
transition test to assert the post's name/content actually render, not just that a dialog exists.
`tsc -b`/`eslint` clean, `pnpm test` 64/64 files (298/298 tests, up from 62/282), `playwright
--project=e2e` 29/29 (rewrote `home-feed-journey.spec.ts` step 5, which previously asserted
hashtag clicks were inert no-ops, to assert the real modal + filtered content). Visual-regression
now shows all 9 Home Feed baselines legitimately stale — the Trending card renders 1 real row
instead of the old mock's 4, shortening the page; confirmed via image inspection this is the only
diff. Filed as **HF-17** (`client/docs/BACKLOG_MVP.md`, `TODO`), same HF-13/14/15/16 pattern rather
than regenerating locally (baselines are Linux-rendered via CI's `update-baselines` dispatch).

**FEED-6 follow-up — hashtags inline, post-like button in comment modal** (2026-07-15, same
ticket/branch, requested directly before merge): `PostCard` used to show a post's hashtags twice —
once inline in `post.content`'s plain text, and again as a separate row of pill buttons built from
the structured `post.hashtags` array. Replaced with a new shared `HashtagText` component that
parses any text for `#(\w+)` (the same pattern the backend's `HashtagServiceImpl` uses, so it
always matches what the backend actually indexed) and renders matches as inline clickable buttons
— `PostCard` no longer reads `post.hashtags` at all. Applied consistently to the comment modal's
repeated post content and to `CommentItem`'s comment bodies too (comments have no structured
hashtags field, but the same text-based approach works identically). Also found and fixed a real
gap while verifying this: the comment modal had no way to like the post itself — added a like
button (`onTogglePostLike`), wired to check the main feed cache first and only fall back to the
hashtag-results cache, so a post present in both never double-fires the like mutation. Caught one
`react-hooks/immutability` lint violation along the way (an early version mutated a shared
module-level regex's `lastIndex` inside the component) — fixed by switching to
`String.prototype.matchAll`, which clones the regex internally and never touches shared state.
`tsc -b`/`eslint` clean, `pnpm test` 65/65 files (310/310, up from 298), `playwright --project=e2e`
29/29. Visual-regression baselines gain a second (still-uncommitted) cause of drift — noted on the
already-filed **HF-17** rather than a new ticket, since it's the same "regenerate later, don't fix
now" situation.

**HF-17 DONE** (2026-07-15, `client/docs/BACKLOG_MVP.md`): executed the `update-baselines` dispatch,
downloaded `visual-baselines.zip`, and replaced all 9 `client/e2e/visual/__screenshots__/` PNGs
(confirmed via SHA-256 comparison before overwriting — all 9 changed, covering both FEED-6 causes:
the Trending card's real single row and the removed hashtag pill row). Human visual check across
`default`/`basketball`/`empty` at a spread of breakpoints confirmed correct rendering, nothing else
drifted. Local `pnpm exec playwright test --project=visual-regression` still reports all 9 as
"different" on Windows — expected per HF-12's own note — but diff ratios dropped back to the
established ~0.01–0.02 sub-pixel noise floor, consistent with font-rendering divergence only.

**FEED-7 DONE** (2026-07-16, `client/docs/MVP/FEED-7_GROUPBROADCASTS_REAL.md`): de-mocked
`shared/hooks/useGroupBroadcasts.ts` against the real `GET /api/posts/broadcast`
(FEED-0's `useActiveBroadcasts`), resolving each broadcast's group name/initials/sport-ramp via
`useUserGroups` (already mounted elsewhere, no extra network call). The "create broadcast" UI
(unscoped by the epic) was resolved via a design conversation: a **switcher inside
`CreatePostForm`** next to Tag sport, visible only for the selected group's owner/admin — not a
separate button or modal. The backend caps each group at one active broadcast at a time; rather
than block the switcher, submitting into a group that already has one open opens a new
`UpdateBroadcastConfirmDialog` instead, and confirming updates the existing broadcast's content via
a new `useUpdatePost()` mutation (echoing back its `locationName`/`sportId`/`visibility` — the
update endpoint isn't a partial patch, a real quirk documented but not fixed here).
`PostCard`'s comment button now renders disabled for `GROUP_BROADCAST` posts ("for now" — like
stays functional). `GroupBroadcast.id`/`.groupId` flipped from `string` to `number` to match the
real `Post` fields. `tsc -b`/`eslint` clean, `pnpm test` 67/67 files (326/326, up from 310),
`playwright --project=e2e` 29/29 (rewrote `home-feed-journey.spec.ts`'s broadcast-count assertions
from 2 to 1, matching the real MSW fixture). Live-verified end-to-end against the real running
backend (not MSW): registered a user, added a sport profile, created a group, and drove the actual
composer — broadcast creation, the confirm-update flow (second submission while one was active
correctly offered to replace it, verified in both the feed article and the rail card), disabled
comments, and working likes all confirmed. Found (but didn't need to fix — already FEED-3's
documented scope) a real, pre-existing gap during that verification: composer-created posts never
get a `sportId` (Tag sport is inert everywhere), so `Feed`'s own sport filter hides them under any
pill except "All" — only reachable in practice via a specific-group feed, worked around by picking
the group's sport inside `CreateGroupModal` instead of a sport pill (which resets group selection
per `feedSpaceStore`'s own coupling). Visual-regression baselines gain a third cause of drift (the
broadcasts card's real single row vs. the old mock's 2) — filed as **HF-18**
(`client/docs/BACKLOG_MVP.md`, `TODO`), same HF-13..HF-17 pattern.

**HF-18 DONE** (2026-07-16, `client/docs/BACKLOG_MVP.md`): executed the `update-baselines`
dispatch, downloaded `visual-baselines.zip`, and replaced all 9 `client/e2e/visual/__screenshots__/`
PNGs (confirmed via SHA-256 comparison before overwriting — all 9 changed, since the broadcasts
card is a global rail element present in every state). Human visual check across
`default`/`basketball`/`empty` at 1280px confirmed the single real "Friday Night Football" broadcast
row, correct group name/initials/message, correct posts/badges, and nothing else drifted. Local
`pnpm exec playwright test --project=visual-regression` still reports all 9 as "different" on
Windows — expected per HF-12's own note — diff ratios (0.01–0.04) consistent with the established
sub-pixel font-rendering noise floor.

**FEED-8 DONE** (2026-07-16, `client/docs/MVP/FEED-8_INTEGRATION_HARDENING.md`): loading skeletons +
error/retry states for every real-data rail surface on Home Feed and Groups (`Feed`,
`TrendingHashtags`, `GroupBroadcasts`, plus Groups-only `GroupSpaceSwitcher`), each retrying just its
own failed query rather than a page-level banner. `Feed` also handles the "pagination edge" case —
`isFetchNextPageError` swaps only the "Load more" control for a retry affordance, leaving
already-loaded posts on screen. Added MSW error-simulation plumbing (`e2e/mocks/apiErrors.ts` + 4
`simulate*ErrorOnNextLoad` fixtures) for FEED-10 to reuse. `tsc -b`/`eslint` clean, `pnpm test`
340/340 (up from 326), `playwright --project=e2e` 29/29, `--project=visual-regression` shows the same
pre-existing Windows/Linux noise as before this ticket (no new baseline-regen ticket needed).
Storybook `Loading`/`ErrorState`/`LoadMoreError` stories added and screenshotted for all 4 changed
components. Live-verified against the real running backend: Home Feed/Groups render correctly on the
golden path, no stuck loading or false error states. `SportSwitcher`'s equivalent loading gap and
`CommentSection`'s missing retry button were both flagged as out-of-scope follow-ups, not fixed here.

**FEED-10 DONE** (2026-07-16, `client/docs/MVP/FEED-10_E2E_FEED_GROUPS_JOURNEY.md`): new
`e2e/flows/feed-groups-journey.spec.ts` — the 8-step epic journey (pagination, like/comment/create,
group switching, group creation, trending/broadcasts incl. expiry exclusion, admin-vs-non-admin
broadcast toggle) plus the SPORT-1 delta (sport filtering + an isolated zero-profiles test). Found and
fixed a real latent bug along the way: `mockBroadcastPost`'s hardcoded `broadcastEndTime` had already
drifted into the past relative to "today," masked only because the old handler ignored dates entirely
— fixed to a relative `hoursFromNow(24)` and backed by a genuine expiry filter over a new
`mockExpiredBroadcastPost` fixture. Also wired up `CreatePostForm`'s previously-missing `isError` UI
(a small product fix, needed to make the epic's required "MSW-simulated error response" acceptance
criterion actually prove something). `GET /posts/feed` is now genuinely page-aware (harmless for every
existing spec's small fixture). `tsc -b`/`eslint` clean, `pnpm test` 341/341, `playwright --project=e2e`
31/31 (29 existing + 2 new, repeated 3× with no flakiness), `--project=visual-regression` unchanged
from before this ticket. Live-verified the real posting flow against the running backend shows no
false error state.

**FEED-9 DONE** (2026-07-17, `client/docs/MVP/FEED-9_QA_ACCEPTANCE_CHECKLIST.md`): manual QA pass against
a real running backend (not MSW) — registered real test accounts/group, seeded 21 posts to force a
genuine second feed page. All 5 checklist items pass: HF-3/5/6/2 real-data swaps show no visible
regression, pagination/optimistic-likes/comment-counts verified live, owner-vs-member broadcast
permission gating confirmed correct, SPORT-1's zero-profile and at-cap edge cases both verified live.
Found and fixed a real (if functionally harmless) React duplicate-key bug in `GroupsPage.tsx`
(`CreateGroupModal`/`AddSportModal` both keyed from a counter starting at `0`). Found and filed a real
backend bug, not fixed here: broadcast-expiry checks compare a JVM-local timestamp against the DB's
UTC clock (`A11`, `modules/social/post-impl/docs/BACKLOG_MVP.md`) — latent only, since the real
create-broadcast flow's `+24h` default margin masks the ~7h skew; would bite a future short-duration
broadcast feature. `pnpm e2e` 31/31, `pnpm test` 341/341, `tsc -b` clean, all local (CI run itself
unverified — no GitHub access this session, same caveat as AUTH-7).

**MSW-1 DONE** (2026-07-17, `client/docs/MVP/MSW-1_STANDALONE_MOCK_SERVER.md`): replaced MSW's
per-navigation browser Service Worker (a genuine race against the app's own bootstrap fetch, root-caused
during AUTH-8) with a standalone Node HTTP server, reusing the existing `e2e/mocks/handlers/*.ts` array
via `msw`'s own exported `getResponse()` — no new dependency. Surfaced and resolved a real design gap
the backlog entry didn't account for: `feed.ts`/`groups.ts`/`sport.ts`'s module-level mutable state
would corrupt across concurrently-running tests under one shared server process
(`fullyParallel: true`) — fixed via per-test session ids carried on a request header, with every
stateful handler now keyed through a new `sessionStore.ts`. AUTH-8's previously-skipped step 5
(reload-persistence) is restored and verified flake-free at `--repeat-each=10`; a real `Set-Cookie`
response is now genuinely honored by the browser, which a Service-Worker-mocked response never was.
`pnpm e2e` 32/32 (96/96 at `--repeat-each=3`), `pnpm test` 341/341, `tsc -b`/`eslint` clean,
`pnpm test:visual` shows only the same pre-existing Windows/Linux font-rendering noise documented
since HF-12 (confirmed via direct diff-image inspection, not a regression).

**FEED-12 DONE** (2026-07-17, `client/docs/MVP/FEED-12_COMMENT_MODAL_DEEP_LINK.md`): `/posts/:postId` is
now a real, URL-addressable route (Option A: renders `HomeFeedPage` underneath, dialog pre-opened) —
`CommentSection` gets its post from a new `usePost` hook instead of a feed-cache lookup, so a shared
link works even for a post the viewer's feed never fetched. New `toggleLikeForPost(post)` on
`useHomeFeedData`/`useGroupsPageData` fixes a real gap where liking a post from outside the owning
hook's own feed array silently no-op'd. Groups page adopts `usePost` too but stays local-state-only
(no route) — routing its opens through `/posts/:postId` would unmount Groups' own selected-group state
on close. Filed **ANON-1** in a new `client/docs/BACKLOG_V1.md` for the "should a shared link be
viewable while logged out" product decision, deliberately not answered here — MVP behavior is the
existing generic `ProtectedRoute` redirect-then-bounce-back. Live-verification against the real running
backend found and fixed a real bug: neither `usePost` nor the pre-existing `useComments` skipped
TanStack Query's default retry on a 404, so a deleted/bad-link post took ~7s to show "Couldn't load
this post." — fixed both, verified down to ~400ms. `pnpm e2e` 34/34 (new `post-deep-link.spec.ts`),
`pnpm test` 351/351, `tsc -b`/`eslint` clean. `client/docs/E2E_OVERVIEW.md` updated with the new spec.

**FEED-11 DONE** (2026-07-18, `client/docs/MVP/FEED-11_POST_MODAL_VISUAL_REGRESSION.md`): new
`e2e/visual/app-post-modal.spec.ts` — 9 baselines (empty/populated/draft × 3 breakpoints),
dialog-element-only screenshots (not full page), reusing `mockPost`/`mockComment` (a reply is added
live through the real "Reply" UI, no second fixture set). `tsc -b`/`eslint` clean, `pnpm e2e` still
34/34 (separate project, unaffected). Baselines generated via the `client-ci` `update-baselines`
dispatch (Linux-rendered, same as every HF-12–HF-18 precedent) and committed; human visual check of
`populated`/`draft`/`empty` confirmed correct nested-reply indentation, Post button disabled/enabled
treatment, and empty-state message. Local Windows `pnpm test:visual` shows the same established
~0.02–0.03 font-rendering noise floor as every other baseline set, not a content mismatch.

**Swagger — authorize with email + password** (2026-07-14,
`modules/auth/docs/SWAGGER_OAUTH2_PASSWORD_AUTH.md`, requested directly, not a backlog ticket):
replaced Swagger UI's plain `bearerAuth` scheme with an OAuth2 "password" flow
(`OpenApiConfig.java`) backed by a new adapter endpoint, `POST /api/auth/oauth-token`
(`SwaggerOAuth2TokenController`, `auth-impl`, `@Hidden` from the rendered docs) — accepts the
standard OAuth2 form fields, delegates to the same `AuthService.login()` the real
`/api/auth/login` uses, and returns the standard `{access_token, token_type, expires_in}` shape
(converting `expiresIn` from milliseconds to seconds, a real unit mismatch caught during
implementation). The real API's own auth mechanism is untouched — this only changes how Swagger
UI itself acquires a token for its "Try it out" calls. Live-verified: the issued token works
against a real protected endpoint, `/api/auth/oauth-token` is confirmed absent from `/api-docs`'s
rendered paths while `/api/auth/login` still appears, and a real browser walkthrough (Playwright)
confirmed the Authorize dialog now takes email + password and reaches "Authorized." `:modules:
auth:auth-impl:test` and `:server:test` both green.

**GRP-1 DONE** (2026-07-20, `client/docs/MVP/GRP-1_GROUP_PAGE_RESTRUCTURE.md`): first ticket of the
Groups-page epic flagged in `client/docs/BACKLOG_MVP.md`'s deferred-items table. Restructured
`GroupsPage.tsx` to match `design-reference-group-feed.html`: new `GroupCoverBanner`, a per-group
vertical tab nav (`GroupTabs`: Posts/Chat/Settings) replacing the always-visible composer+feed, and
`GroupDiscoveryPanel` for the "All groups" state. Settings tab ships gated to the real backend
(Privacy editable owner/admin, read-only member; Delete Group owner-only at the bottom; Leave Group
disabled for the owner) — three new mutations (`useUpdateGroup`/`useLeaveGroup`/`useDeleteGroup`).
Chat tab is a local-state-only UI (no backend exists) with a visible "not saved" disclaimer. Filed
**B7** (`modules/social/group-impl/docs/BACKLOG_MVP.md`) to audit the split settings-data contract
and **GRP-2** (client, blocked on B7) to extend Settings with the remaining `GroupSettings` fields.
67 new/updated tests, `tsc -b`/`eslint` clean, live-verified end to end against the real running
backend (register → add sport → create group → Posts/Chat/Settings tabs, owner-role Settings gating
confirmed with real API responses).

**GRP-2 DONE** (2026-07-21, `client/docs/MVP/GRP-2_SETTINGS_TAB_FULL_DATA_SET.md`): extended the Settings
tab with the three owner-only `GroupSettings` toggles (`allowMemberPosts`/`requirePostApproval`/
`allowMemberInvites`) plus a read-only group-type row — B7 shipped since GRP-1 filed this, replacing
the originally-planned settable `maxMembers` field with fixed group-type tiers, so no cap number is
shown at all (B10, not built, is what would make one meaningful again). Added a draft/Save flow
(disabled until something changed) and a Discard/Save confirmation guard covering three "leaving with
unsaved changes" triggers: tab/group switch, in-app navigation, and browser close/refresh (the last
can only ever show the browser's own native prompt, a hard platform limitation). The in-app-navigation
trigger needed `useBlocker`, which required migrating the whole app from `<BrowserRouter>` to
`createBrowserRouter`/`RouterProvider` — done first as an isolated, separately-verified step (not a
formally tracked ticket, referenced as "ROUTER-1" in code comments). A mid-ticket request to add
localization was deliberately deferred to its own unscoped **I18N-1** ticket
(`client/docs/BACKLOG_V1.md`) rather than bundled in. 417/417 Vitest (up from 395), `tsc -b`/`eslint`
clean, Storybook build clean, 35/35 Playwright `e2e` (34 pre-existing + a new `group-settings.spec.ts`
covering toggle+Save+persistence and both testable unsaved-changes-guard triggers);
`client/docs/E2E_OVERVIEW.md` updated to match. Also moved **B10** (group type change flow) from the
group-impl MVP backlog to its V1 backlog — B10 was the last remaining MVP ticket there, so the group
module's MVP backlog is now fully `DONE`.

**GRP-2 delta, same day:** reorganized the Settings tab into two default-expanded collapsible
sections — General ("group properties": name/description, Privacy, rules/schedule, Group type) and
Permission ("group settings": the three toggles) — and wired up `rules`/`schedule` as new editable
fields. These existed on the backend since B6b but were never readable client-side: `GroupResponse`
doesn't return them, only `GET /api/groups/{groupId}/info` does, which nothing called before this.
New `Collapsible`/`Textarea` UI primitives, new `useGroupInfo` hook, `useSettingsUnsavedGuard`
extended (not replaced) to track a second draft so rules/schedule share the *same* Save button and
unsaved-changes dialog as the toggles, per user decision. New MSW `PUT /api/groups/:groupId`
handler — didn't exist at all before, so Privacy's own e2e coverage had never exercised a real call
to it either. 430/430 Vitest (up from 417), clean `tsc -b`/`eslint`/Storybook build, 35/35 e2e.

**GRP-3 DONE** (2026-07-21, `client/docs/MVP/GRP-3_MEMBERS_TAB.md`): new Members tab in `GroupTabs`
(Posts → Chat → **Members** → Settings) — a "find member" filter + "Invite friend" button, then 5
status-grouped lists loaded together on tab activation: "Waiting for group approve" (owner/admin
only, real `GET/PUT /groups/{id}/join-requests*`, Accept/Decline), "Waiting for user accept" (B8's
`GET /groups/{id}/invitations/sent`, hidden when empty, per-row label distinguishing
`pending_owner`/`pending_user`), "Group administrator" (owner first) / "Members" (one
`GET /groups/{id}/members` fetch split client-side by role, size=100 — none of the 3 endpoints
support a keyword filter, a known MVP scaling limit), and "Blacklist" (permanent "Coming soon" — no
backend concept exists). `InviteFriendModal` ships mocked on purpose (pre-filled, static "coming
soon" results, no network call) — real search+invite is filed as **GRP-4**. Found and closed a real
gap: `a11y.spec.ts` had zero Groups-page axe coverage despite GRP-1/GRP-2 both claiming to extend it
— added one baseline check (owner role, Members tab, 1280px) rather than carrying the gap forward
again. Same-day follow-up: the signed-in user's own row in "Group administrator"/"Members" now shows
a muted "(you)" suffix (`GroupMembersTab`'s new `currentUserId` prop). 447/447 Vitest,
`tsc -b`/`eslint`/Storybook build clean, 38/38 Playwright `e2e` (new `group-members.spec.ts`, no
regression in `group-settings.spec.ts`). Verified live against a real running backend beyond MSW:
registered two users, created a group, ran a full
request→accept→re-fetch round trip via curl — every new endpoint's response shape matched the
client types exactly, no divergence from the design.

**GRP-6 DONE** (2026-07-21, `client/docs/MVP/GRP-6_JOIN_GROUP_MODAL_MULTI_SPORT_FILTER.md`): supersedes
the narrower GRP-5 (static single-sport indicator, never built). `JoinGroupModal` header
center-aligned (3-column grid); new interactive multi-select sport-filter pill row seeded from page
context (page's active sport tab → just that pill; "All" → every one of the user's sports),
freely re-toggleable before searching. Search no longer runs on an empty input, including on modal
open — a deliberate change from FEED-5's original "browse with no query" default (confirmed:
`GroupDiscoveryPanel`'s "Join Group" button with an empty shared input now opens straight to "No
groups found." instead of a browsable list — accepted, not a regression). Backend dependency **A10**
(`modules/social/group-impl/docs/BACKLOG_MVP.md`) shipped first: `usePublicGroups` now sends
`sportIds` (plural) in one combined request instead of the originally-planned per-sport client-side
fan-out; results come back as a single flat page (already carrying `sportId` per row) and are
grouped client-side into one section per sport, ordered to match the filter pills. Found and fixed a
real bug while wiring this up: axios's default array-param serialization uses bracket notation
(`?sportIds[]=1`), which Spring's `List<Long> @RequestParam` binding does not understand — confirmed
via a quick Node/axios repro before writing any component code; fixed globally via
`apiClient`'s new `paramsSerializer: { indexes: null }` (repeated bare keys,
`?sportIds=1&sportIds=2`), not a per-call workaround. 455/455 Vitest passing, clean `tsc -b`/`eslint`,
Storybook build clean. Verified live against a real running backend beyond MSW/mocks: registered a
test user with Football+Tennis sport profiles, created matching public groups under a second user,
and drove the actual browser UI (Playwright, ad hoc — not a committed spec, no existing e2e coverage
touched `JoinGroupModal`) confirming all-pills-preselected-on-"All", pill deselection narrowing
results, grouped section rendering, and the empty-search "No groups found." state — all four
screenshotted and matched the intended design exactly.

**GRP-6 addendum (2026-07-21, same doc, "Addendum" section)** — same-session follow-on that grew
from "JoinGroupModal" into an app-wide `Dialog` primitive change, since every modal shares it: (1)
new `src/shared/lib/modalAnchor.ts` (`ModalAnchorProvider`/`useAnchorBottom`) — modals on Home Feed
now position below the sport pill row, modals on Groups below the group pill row ("All") or the
group cover banner (a specific group selected), instead of viewport-centered; falls back to centered
for any page without a provider. (2) Fixed height reversed from an initial "all modals get a flat
`h-[85vh]`" pass (explicitly accepted tradeoff of tiny confirm dialogs rendering mostly empty) to a
narrower final shape: only `JoinGroupModal`/`CommentSection` get a fixed `60vh` (`DialogContent`'s
new `fixedHeight` prop) — everything else shrink-to-fits as before, capped by whatever ceiling
applies. (3) New shared `DialogHeader` component, adopted by all 7 other title+close modals
(`CreateGroupModal`, `DeleteGroupConfirmDialog`, `InviteFriendModal`,
`SettingsUnsavedChangesDialog`, `AddSportModal`, `HashtagPostsModal`,
`UpdateBroadcastConfirmDialog`) plus `JoinGroupModal` itself, replacing 8 duplicate hand-rolled
header implementations — not applied to `CommentSection`, whose header shows post author context
rather than a single title. jsdom has no `ResizeObserver`; added a no-op stub to `src/test/setup.ts`.
455/455 Vitest, clean `tsc -b`/`eslint`/Storybook build after each round; live-verified all three
anchor contexts (sport pill, group pill, cover banner) plus the fixed-60vh case in a real browser
against the real backend.

**HF-19 DONE** (2026-07-22): regenerated the `post-modal-*` visual-regression baselines
(FEED-11/FEED-12's comment-modal suite) — GRP-6's addendum gave `CommentSection` a fixed 60vh
height, so its dialog renders differently. SHA-256-compared the provided `visual-baselines.zip`
against the committed set before overwriting: exactly the 9 `post-modal-*` files changed (all 3
states × 3 breakpoints), the 9 `home-feed-*` files (no modal open in those captures) were
byte-identical — same "only the causally-connected baselines move" pattern HF-16 established.
Human-verified the new captures show the intended fixed-height empty space, not a rendering bug.

**FRIEND-1 scoped, GRP-4 reverted** (2026-07-22, `client/docs/BACKLOG_MVP.md`): picking up GRP-4
(wire invite-friend search to the real backend) surfaced a real gap — its invite flow requires the
invitee already be the inviter's friend (backend `A6`'s `areFriends` gate), but the client had no
way to become anyone's friend at all, despite the backend friendship system (`U1`) having shipped
long ago with 8 real endpoints (`/api/users/friends/**`) never wired to any client UI. GRP-4 was
reverted from `IN PROGRESS` back to `TODO`. Filed **FRIEND-1** (Friends page — status-grouped rail,
directory search via `U6`, a 50/50 profile/chat content panel, real friend-request actions) and
inserted it ahead of GRP-4 in the queue; design reference
`client/design-reference/design-reference-friend.html`. Two real backend gaps surfaced and scoped
around, matching this backlog's existing precedent for partial backend coverage: no presence system
exists at all (Online section ships permanently empty, all friends render under Offline, same
treatment GRP-3 gave its Blacklist gap), and no direct-message backend exists at all — not even a
filed ticket like group chat's CHAT-1 — so the chat panel ships as a local-state mock (per user
decision, matching `GroupChatTab`'s pre-CHAT-2 precedent) with real wiring filed as **DM-1**
(backend)/**DM-2** (client), same lineage as CHAT-1/CHAT-2. Scoping only this session, no code —
pick up FRIEND-1 in a future `/workon`.

**FRIEND-1 DONE** (2026-07-22, `client/docs/MVP/FRIEND-1_FRIENDS_PAGE.md`): built exactly as scoped
above — `FriendRail` (search + Add-friend directory search + 4 collapsible status sections),
`FriendProfilePanel` (cover/avatar/sport pills/collapsible Achievements/`friendshipStatus`-driven
action bar), `FriendChatPanel` (local-state mock, `GroupChatTab`-pre-CHAT-2 precedent), all real
against `U1`'s 5 friend-request endpoints + `U6`'s user search + the public user/sport-profile GETs.
Found and fixed a real gap while composing the selected person's sports: `useSportProfiles` (SPORT-1)
was hardcoded to the current authenticated user — extracted a new `useSportProfilesForUser(userId)`
in `shared/hooks/` so FRIEND-1 can fetch an arbitrary selected friend/search-result's sports without
duplicating the sportId→SportKey mapping a second time; `useSportProfiles()` now delegates to it,
existing test unaffected. Also added `shared/hooks/useDebouncedValue.ts` (new, generic — no debounce
hook existed anywhere in this codebase before; every prior search flow used explicit-submit).
New `e2e/mocks/handlers/friends.ts` (stateful) + `friends-journey.spec.ts` (7 steps) +
`a11y.spec.ts` extension, all green. **Live-verified against the real running backend** (not just
MSW): two real users registered via the actual UI, one searched the real directory for the other,
sent a real friend request, the other saw and accepted it, both reloaded and confirmed the real
accepted-friend state on both sides. `pnpm test:visual`'s 18 failures are the pre-existing
Windows-vs-Linux font-rendering noise floor (HF-12..19's own precedent) on Home Feed/post-modal
baselines — FRIEND-1 touches neither. GRP-4 (blocked on this ticket) is now unblocked.

**GRP-4 DONE** (2026-07-22, `client/docs/MVP/GRP-4_INVITE_FRIEND_REAL.md`): `InviteFriendModal` now runs
a real debounced `GET /api/users/search` and wires "Invite" to `POST
/api/groups/{groupId}/invitations`. Non-friend results are dropped entirely (not shown disabled);
already-a-member/already-invited friends are sorted to the end of the list, badged instead of
actionable (both per user decision during pickup, superseding the ticket's original "surface the
400 inline" framing for the non-friend case). Found and fixed a real pre-existing type bug while
live-verifying against the real backend: `UserSearchResult.username` (FRIEND-1's type) is nullable in
practice, not always a string — FRIEND-1 never rendered it so the gap was latent; this ticket's
`@{username}` row is the first place it would have broken. Live-verified the full contract (search's
`friendshipStatus` transitions, exact 400 messages/check order, idempotent re-invite) against the
real running backend beyond MSW.

**GRP-7 filed** (2026-07-23, `client/docs/BACKLOG_MVP.md`): found while closing out GRP-4 that the
invitation lifecycle past "create" is entirely unwired client-side — `POST
/api/groups/{groupId}/invitations` always creates a `pending_owner` invitation (even one the group's
own owner sends), but none of the six endpoints that move it forward (`GET {groupId}/invitations` +
approve/decline for the owner, `GET invitations/user` + accept/reject for the invitee) are called
anywhere in the app. So a GRP-4 invitation can be sent but never resolves. All 6 endpoints are
already `DONE` server-side — this is a pure client gap. Filed as GRP-7, scoping only (no code) —
two design questions (whether pending-owner invitations fold into `GroupMembersTab`'s existing
"Waiting for group approve" section or get their own, and where/how the invitee sees + accepts an
invitation) are left open for pickup.

**JOIN_GROUP_ADR written** (2026-07-23, `documentation/md/adr/JOIN_GROUP_ADR.md`): while scoping
GRP-7, the question came up of merging `group_join_requests` and `group_invitations` into one table.
Documented all 13 use cases both flows support, both schemas (current two-table vs. a proposed
merged `group_membership_requests` with a `type` discriminator), and pros/cons of each.
**Recommendation: keep the two tables** — the two flows have genuinely different approval-chain
lengths (1 reviewer vs. 2 sequential) and gates (friends-only + `allowMemberInvites`, invitation-only),
so merging only consolidates the read/list side (which GRP-7 already handles via a client-side
merge, at negligible cost) while the write/transition side — the more complex half — stays separate
either way. No schema change made; GRP-7 proceeds against the current schema.

**B11 filed, GRP-7 reverted to TODO** (2026-07-23,
`modules/social/group-impl/docs/BACKLOG_MVP.md`): picking up GRP-7 for real surfaced three
unhandled race conditions between `group_join_requests` and `group_invitations` — user-specified,
confirmed absent by reading the actual service methods (`createInvitation` always starts at
`pending_owner` regardless of inviter role; `approveInvitation` never checks for an existing join
request; `createJoinRequest` never checks for an existing invitation). Filed as backend **B11**:
(1) an owner/admin's own invitation should start at `pending_user`, skipping the redundant
self-approval step; (2) whenever an invitation is about to enter `pending_user` (via approval, or
directly per rule 1), check for an already-pending join request from the same user and short-circuit
straight to `accepted` for both records instead of leaving two disconnected pending rows; (3)
creating a join request should check for an already-`pending_user` invitation and accept that
instead of creating a redundant row. GRP-7 reverted from `IN PROGRESS` to `TODO`, blocked on B11 —
same pattern as GRP-4 reverting for FRIEND-1. No client code was written before the revert (caught
during Phase 1/2 exploration, not after implementation).

**GRP-7 DONE** (2026-07-24, `client/docs/MVP/GRP-7_INVITATION_APPROVE_ACCEPT_LIFECYCLE.md`, resumed once
B11 shipped): wired all 6 previously-unused invitation endpoints. Owner/admin approval merges into
`GroupMembersTab`'s existing "Waiting for group approve" section — join requests and `pending_owner`
invitations combined into one `approvalQueue`, sorted oldest-first, both row types sharing the same
Accept/Decline buttons. Invitee acceptance gets a new "Invitations" section on
`GroupDiscoveryPanel`'s All-groups landing state, hidden entirely when empty, accepting navigates
straight into the new group (`setActiveSport('all')` first, since `GroupInvitationResponse` carries
no `sportId` and the groups list is sport-filtered). 6 new hooks, `useGroupMembersTabData` extended,
new `useGroupInvitationsData` + `GroupInvitationsSection`. Live-verified all 6 endpoints against the
real running backend (not just MSW) — every response field matched the client type exactly. Full
Playwright `e2e` suite (43 specs) passes at reduced worker parallelism (`--workers=2`) — full
parallelism produced 27 scattered, unrelated timeouts confirmed as this sandbox's resource
contention, not a regression. Along the way, the new fixture data exposed a real pre-existing bug in
`group-members.spec.ts` (an unscoped "Accept" button lookup that broke once the approval queue could
hold two rows) — fixed. Vitest 510/510, `tsc -b` clean, Storybook builds clean.

**GRP-7 follow-up fix** (2026-07-24, same doc): user-reported bug — owner invites someone who already
has a pending join request (B11 rules 1+2, resolves straight to `accepted` + real membership) and
"nothing happened" in the UI. Root cause: `useSendGroupInvitation` (built in GRP-4, before B11
existed) only invalidated `feedKeys.sentInvitations` — correct assumption at the time ("creating an
invitation doesn't touch membership"), broken once B11 gave `createInvitation` accept-like side
effects GRP-4 couldn't have anticipated. Fixed by switching to the same blunt `feedKeys.all`
invalidation `useAcceptJoinRequest`/`useApproveInvitation` already use. Live-verified through the
real UI against the real backend: before the fix, the invite dialog and Members/approval-queue
sections all stayed stale; after, everything updates immediately with no manual refresh.

**B12 DONE + GRP-7 addendum** (2026-07-24, `modules/social/group-impl/docs/BACKLOG_MVP.md` +
`client/docs/MVP/GRP-7_INVITATION_APPROVE_ACCEPT_LIFECYCLE.md`): user-requested — a "Cancel" button on
a sent invitation while it's still `pending_owner`. No backend endpoint existed for this side
(only `cancelJoinRequest`, A3); new `GroupService.cancelInvitation`/`DELETE
/invitations/{invitationId}` mirrors `cancelJoinRequest` exactly (ownership + active-group +
status checks, hard delete, no new status literal). Scope boundary confirmed with user: cancel is
`pending_owner`-only, not available once an owner/admin has approved (`pending_user`). Client: new
`useCancelInvitation` hook, `GroupMembersTab`'s "Waiting for user accept" row gets a Cancel button
gated on `status === 'pending_owner'`. Both live-verified against the real running backend — the
new endpoint directly (non-inviter 400s, inviter succeeds, post-approval cancel 400s) and the
button through the real UI (renders, clicks, row disappears, no manual refresh). Backend Spock (5
new cases mirroring `cancelJoinRequest`'s own 5) + `:server:test` green; client `tsc -b` clean,
Vitest green.

**GRP-7 copy fixes** (2026-07-24, user-requested): the B12 button's label renamed "Cancel" →
"Withdraw" (prop/handler names left as-is, matching the backend method name); the `pending_owner`
status subtitle "Awaiting owner approval" → "Invitation sent — waiting for owner approval", reading
clearly as the sender's own status rather than an ambiguous third-party state.

**feedSpaceStore persisted to sessionStorage** (2026-07-24, user-reported): reloading the browser
while on a specific group's tab in `GroupsPage` reset to the "All groups" landing state — `/groups`
carries no `:groupId` in the URL (unlike `/posts/:postId`, FEED-12's deep-link route), so
`selectedGroupId` lived only in `feedSpaceStore`, a plain in-memory Zustand store wiped on every
reload. User chose `sessionStorage` persistence (via Zustand's `persist` middleware) over a
URL-param route change — smaller change, no routing/shareable-link implications, survives reload
but clears on tab close. All three state fields (`activeSport`/`selectedGroupId`/
`selectedGroupSportId`) persist together so a restored session never lands with a mismatched sport
tab vs. selected group. `activeGroupTab` (which per-group tab, e.g. Settings vs. Posts) stays
page-local/unpersisted — out of scope, resets to Posts on reload same as before. Live-verified
through the real UI against the real running backend: selected a group, reloaded, confirmed the
per-group tabbed view (not the discovery panel) rendered immediately. Full Vitest suite (511/511)
and the group-touching e2e specs (`group-settings`, `group-members`, `group-invitations`,
`feed-groups-journey`) all green — none assumed the old reload-resets-to-All behavior.

**InviteFriendModal reopen flash fixed** (2026-07-24, user-reported): searching in the modal, closing
it, then reopening with no pre-fill briefly showed the *previous* search's stale results before
clearing. Two compounding causes in `useInviteFriendModalData`: (1) the input/state reset only ran
via a `useEffect` on *reopen* — an effect can't run before the first paint, so that first paint still
showed the old query text, and TanStack Query (keyed on that exact text) returned its cached stale
results instantly; (2) even after the effect fired and cleared the input, the actual search-driving
`debouncedQuery` value lagged behind by the full 300ms debounce window, keeping the stale results
visible a bit longer. Fixed both: the reset now also runs on *close* (so a later reopen's first paint
already reflects it), and `useDebouncedValue` gained an `immediate` param (new optional 3rd arg,
default `false`, the one other consumer — `useFriendsPageData` — unaffected) that
`useInviteFriendModalData` sets to `!isOpen`, force-settling the debounced value the moment the modal
closes instead of waiting out the timer — closes the race deterministically regardless of how fast
the user reopens, not just for reopens that happen to land after 300ms of real time. Confirmed
`useJoinGroupModalData` doesn't share this bug — its equivalent "seed on open" is a direct synchronous
call at click-time (`openSearch`), not a post-open effect. New regression test in
`useInviteFriendModalData.test.tsx` (rerender through open→search→close→reopen, assert `rows` is
already empty on the very next render, no artificial wait). Live-verified through the real UI against
the real running backend: search → 1 result → close → reopen with no pre-fill → confirmed empty
input and no stale result, immediately and 500ms later. Full Vitest suite (512/512) and the
InviteFriendModal-touching e2e spec (`group-members`) both green.

**B13 DONE** (2026-07-24, `modules/social/group-impl/docs/MVP/B13_INVITATION_REJECT_REASON.md`): invitee
rejecting a group invitation (`PUT /groups/invitations/{id}/reject`) can now optionally include a
`reason` (new `RejectInvitationRequest` body, `@Size(max=500)`, nothing required at the API layer),
persisted on `GroupInvitation.rejectReason` (new nullable `TEXT` column, V028). New owner/admin-only
`GET /groups/{groupId}/invitations/declined` surfaces those rows with their reason — added rather
than repurposing `getGroupInvitations` (which stays `pending_owner`-only on purpose, so GRP-3/GRP-7's
approval queue doesn't get polluted with resolved rows) or `getMemberSentInvitations` (member-facing,
not owner/admin-facing — the user chose owner/admin-only visibility). Filed alongside client ticket
**GRP-8** (`client/docs/BACKLOG_MVP.md`), which needs this for its reason-gated reject confirmation
dialog. Full Spock coverage (reason persisted/omitted, new endpoint's happy path + non-owner/admin +
group-not-found cases) plus new `GroupControllerTest` MockMvc cases for both changed/new endpoints;
`:server:test` green. Live-verified end-to-end against the real running backend (register two users,
friend them, create a group, self-approved owner invitation, reject with a reason, confirm the new
endpoint returns it, confirm a non-owner/admin gets 400).

**B14 DONE** (2026-07-25, `modules/social/group-impl/docs/MVP/B14_INVITATION_CO_INVITER_TRACKING.md`):
when a second group member invites someone who already has a pending invitation to the group, that
no longer silently no-ops — a new `group_invitation_inviters` join table (V029) records them as an
additional co-inviter on the **same** canonical `GroupInvitation` row, surfaced via
`GroupInvitationResponse.inviterFullNames: List<String>`. Deliberately one row with multiple
inviters, not duplicate rows bulk-actioned together — the duplicate-row design would reintroduce the
exact multi-row race **B11** was filed to eliminate. Owner/admin joining a still-`pending_owner`
invitation as a co-inviter auto-approves it (same B11-rule-1 reasoning as a brand-new self-approved
invitation); `getMemberSentInvitations` now matches any co-inviter, not just the row's original
creator; `cancelInvitation` withdraws only the caller's own co-invite, deleting the invitation itself
only once its last co-inviter withdraws (a real design change from B12, confirmed with the user, not
assumed). N+1-safe batched mapping across all invitation-listing endpoints. Filed alongside client
ticket **GRP-8** (`client/docs/BACKLOG_MVP.md`), which needs `inviterFullNames` for its merged
"Invited by X, Y, Z" display. Confirmed (unit tests + live verification) that a *terminal* prior
invitation (`declined_by_owner` or `declined_by_user`) never merges — a subsequent invite always
starts a fresh row, per explicit user request to cover both statuses. 132 Spock tests green,
`:server:test` green, five-scenario live verification against a real running backend (merge,
cascade-withdraw, fresh-row-after-decline, owner/admin auto-approve, co-inviter's own sent-invitations
view).

**B15 DONE** (2026-07-25, `modules/social/group-impl/docs/MVP/B15_INVITATION_SPORT_ID.md`):
`GroupInvitationResponse` gains `sportId`, resolved from the already-loaded `Group` row with zero
new queries (no `sportName` — sports are static reference data already fully exposed via the
public `GET /api/sports`, so the client resolves the display name locally instead of the backend
joining it in per-response, unlike `post-impl`'s A9 pattern). Filed a follow-up ticket
(`modules/social/post-impl/docs/BACKLOG_MVP.md`'s new **A12**) to revisit whether A9's `sportName`
join on `PostResponse` is still needed for the same reason — not executed, since that field is
already shipped and client-consumed, unlike B15's brand-new field. Unblocks client's GRP-7 (real
sport-switch on accept, instead of forcing "All") and GRP-8 (add-to-profile confirmation).
`./gradlew :modules:social:group-impl:test` 131 green (added coverage for two previously-untested
methods, `getGroupInvitations` and `getUserPendingInvitations`), `:server:test` 34 green.

**GRP-8 DONE** (2026-07-25, `client/docs/MVP/GRP-8_INVITATION_LIFECYCLE_POLISH.md`): five-part Groups-page
polish, all backend deps (B13/B14/B15) shipped before pickup. (1) opening a specific group now
switches `SportSwitcher`'s active pill to match (`feedSpaceStore.selectGroup` derives it), including
GRP-7's accept-invitation flow — no more forcing "All" first. (2) the invitee-facing Invitations
section renders every co-inviter (B14's `inviterFullNames`, Oxford-comma joined) and Reject now opens
a confirmation dialog with an optional reason (B13), not a required field. (3) new "Join requests"
section on the All-groups view — withdraw a pending join request directly, no confirmation. (4) the
Members tab's owner/admin approval queue gets the same merged-inviter display as (2). (5) accepting an
invitation for a sport the invitee has no profile for shows a plain intro dialog ("This {sport}
group…", single OK button — a mid-session revision from the ticket's original `AddSportModal`-note-prop
sketch) before opening the existing `AddSportModal` pre-selected to that sport. **Follow-up fix (same
day, user-reported, revised three times):** part 1 only synced group→sport, not the reverse —
clicking "All" on Home Feed never touched the group selected on the Groups page, so returning to
Groups showed a stale group's tabs under a mismatched "All" pill (and clicking "All" while viewing a
group did nothing). Two intermediate revisions (shared store always clears on "All", then a
one-directional guard + derived `effectiveActiveSport`) were each an improvement but still left
`activeSport` as one field shared cross-page. **Final revision (user-requested): full separation** —
`feedSpaceStore` split into two independent stores, `homeFeedStore.ts` (Home Feed's own `activeSport`)
and `groupsPageStore.ts` (the Groups page's own `activeSport`/`selectedGroupId`/`selectGroup`).
Switching sport on either page can now never affect the other, by construction, not by guard logic —
`effectiveActiveSport` became unnecessary and was removed. Home Feed's `goToGroup` (a group post's
"> groupname" link) writes into `groupsPageStore.selectGroup` directly as a deliberate one-off
cross-store call ("open this group there"), without touching its own `homeFeedStore.activeSport`.
`client/CLAUDE.md`'s cross-page-state guidance updated (the original "promote to a shared store"
paragraph struck through with a note on why it reversed) since this is a real architecture decision,
not just a bug fix. Also wired `GroupsPage`'s `SportSwitcher` through the existing
unsaved-Settings-changes guard, since a sport switch can silently discard an unsaved Settings draft the
same way any other group-deselecting action already guards against. `pnpm test` 529 green (93 files),
`tsc -b` clean, lint clean, Storybook build clean, **`pnpm e2e` 46/46 green** — the earlier "couldn't
verify" was a stray leftover dev-server process Playwright was silently reusing; killing it and
re-running clean surfaced and led to fixing 3 real issues (a locator bug in my own new test, a mock
server override that only faked a GET response instead of the real state, and 2 pre-existing
`feed-groups-journey.spec.ts` steps whose "sport pill stays on All" assumption part 1 legitimately
invalidates) — see the summary doc's Verification section for the full breakdown.

**e2e headless-parallelism follow-up (2026-07-25, user-reported "headless fails, headed passes"):**
found and fixed 2 genuine timing races that only reproduced under `pnpm e2e`'s full 8-worker
parallelism, never in isolation: (1) `feed-groups-journey.spec.ts`'s manual "Load more" click racing
against `useInfiniteScrollSentinel`'s own auto-fetch trigger (a real, benign race for actual users too);
(2) `feed-groups-journey.spec.ts` step 9 and `group-invitations.spec.ts`'s Home/Groups cross-page test
clicking an unscoped `SportSwitcher` locator that both pages share the identical accessible name for —
under a contended route transition the click could silently land on the previous page's pill. Both
fixed at the test level (tolerate the auto-load race; wait for Home Feed's page-unique heading before
touching its Sport filter). 7/7 consecutive full-suite runs green after, vs. 3/3 consecutive failures
at the same two spots before. Full root-cause writeup in `GRP-8_INVITATION_LIFECYCLE_POLISH.md`'s
"Follow-up" section.

**GRP-9 DONE** (2026-08-11): moved the Settings tab General section's rules/schedule save off the
generic `useUpdateGroup`/`PUT /{groupId}` and onto the new dedicated `useUpdateGroupGeneralData`/
`PUT /{groupId}/generalData` (backend **B19**, filed and shipped same session). Removed a
workaround along the way: the old path patched the `groupInfo` query cache manually from what was
*sent*, since `updateGroup`'s `GroupResponse` return shape never carries `rules`/`schedule`; the
new endpoint returns a real `GroupInfoResponse`, so the cache is now set from the server's actual
response, matching every other mutation hook in the codebase. `currentUserId` dropped from
`useSettingsUnsavedGuard`'s signature (dead once the old `useUpdateGroup(currentUserId)` instance
was removed) — `GroupsPage.tsx`'s call site updated. `GroupInfo`/`UpdateGroupGeneralDataPayload`
types expanded to match B19's DTO (`description`/`avatarUrl`/`coverUrl` alongside
`rules`/`schedule`) — no new UI for those fields yet, matching B19's own scope decision. New MSW
handler for `PUT /api/groups/:groupId/generalData`. `pnpm vitest run` 795/795 green, `tsc -b`
clean, lint clean.

**Chat tickets moved to V1 (2026-07-26, user decision):** CHAT-1/CHAT-2/CHAT-3/CHAT-4 (real-time
group chat via PubNub + persistence) deprioritized out of the MVP backlog in full. Backend queue file
renamed `modules/social/chat-impl/docs/BACKLOG_MVP.md` → `BACKLOG_V1.md` (CHAT-1, CHAT-3); client
queue moved CHAT-2/CHAT-4's full ticket entries from `client/docs/BACKLOG_MVP.md` into
`client/docs/BACKLOG_V1.md`. `documentation/md/CHAT_SERVICE_INTEGRATION.md` (the architecture spec)
and both backlogs' cross-references updated to point at the new V1 locations. No code changed —
`GroupChatTab.tsx` keeps shipping as GRP-1's local-state-only mock with its "not saved" disclaimer for
MVP. Pick up via `/workon chat v1` or `/workon client v1` once resumed.

**Chat plan archived in full, fresh re-plan starting (2026-07-26, user decision):** rather than
resuming the V1-deprioritized queue above, the entire PubNub-based chat plan — decision doc
(`documentation/md/CHAT_SERVICE_INTEGRATION.md`), CHAT-1/CHAT-3 (backend backlog, was
`modules/social/chat-impl/docs/BACKLOG_V1.md` — that module directory, which held only this docs
folder and no code, was deleted), CHAT-2/CHAT-4 (client backlog), and the same-lineage DM-1/DM-2
(1:1 direct-message stubs filed alongside FRIEND-1, `client/docs/BACKLOG_MVP.md`) — was collected
and moved to `documentation/md/archive/chat/` (4 files: `CHAT_SERVICE_INTEGRATION.md`,
`CHAT-1_CHAT-3_BACKEND_BACKLOG.md`, `CHAT-2_CHAT-4_CLIENT_TICKETS.md`, `DM-1_DM-2_TICKETS.md`), each
annotated as archived. Live backlogs (`client/docs/BACKLOG_V1.md`, `client/docs/BACKLOG_MVP.md`) and
this file's own "Real-Time Chat" roadmap entry (§5) updated to point at the archive instead of
carrying the ticket text directly. No code changed — `GroupChatTab.tsx` and FRIEND-1's
`FriendChatPanel` keep shipping as their existing local-state-only mocks. Rationale: group chat and
1:1 direct messages were being planned as two separate, disconnected lineages (CHAT-1..4 vs.
DM-1/DM-2, the latter barely scoped); a fresh plan will treat chat as one feature. Next step: a new
planning pass (via `/feature` or `/vision`) to produce the replacement plan.

**Chat service structural scaffold — Go + Postgres (2026-07-26, user decision, plan at
`services/chat/CLAUDE.md` + `services/chat/docs/SYNC_DESIGN.md`):** the fresh chat plan above
landed as a decision, not a 3rd-party vendor: a **self-hosted Go + Postgres service**, the first
service in this repo that is not a Java Gradle module or part of the React client. Structure only —
this is not a feature-ticket breakdown, that's still a follow-up planning pass.

- **Location & build:** new top-level `services/chat/` (sibling to `modules/`/`client/`/`server/`/`infra/`),
  plain Go toolchain (`go build`/`go run`/`go test`, no wrapping Makefile), idiomatic package-by-domain
  layout (`internal/{config,auth,sync,conversation,message,ws,api,db,platform}`), `golang-migrate` for
  schema (`migrations/000001..000003`, numbered like Liquibase). Deps: `pgx/v5`, `golang-jwt/jwt/v5`,
  `coder/websocket` (the maintained fork of the now-deprecated `nhooyr.io/websocket`), `redis/go-redis/v9`,
  `testify` — versions verified live against pkg.go.dev, not recalled from training data.
- **Auth:** verifies the monolith's HS256 JWTs independently via the shared `JWT_SECRET` — no callback to
  Spring for authentication, ever.
- **Cross-service sync (Spring → chat, one-directional):** Redis Streams (`sportconnect:domain-events`,
  consumer group `chat-service`), not plain Pub/Sub (no persistence, would silently miss events during a
  restart) or a Postgres outbox (would mean a direct cross-service DB coupling, worse than an event
  contract). New Java-side publish sites added: `GroupServiceImpl.finalizeMembership`/owner-path in
  `createGroup` (`group.member_added`), `removeMember`/`leaveMember` (`group.member_removed`),
  `deleteGroup` (`group.deleted`), `UserFriendServiceImpl.establishFriendship`/`removeFriend`
  (`friendship.*`), `UserServiceImpl.updateProfile` (`user.profile_updated`, only when a displayable
  field actually changed) — all via `StringRedisTemplate`, matching `PostServiceImpl`'s existing inline
  pattern (`group-impl`/`user-impl` both gained `spring-boot-starter-data-redis`). New cold-start
  bootstrap: `/internal/sync/{group-members,friendships,users}` (new `InternalGroupSyncController`/
  `InternalUserSyncController`, cursor/keyset-paginated, N+1-safe role-name batching), gated by a new
  `SecurityConfig` filter chain (`@Order(1)`, `securityMatcher("/internal/**")`) checking header
  `X-Internal-Service-Secret` against required env var `INTERNAL_SERVICE_SECRET` (no dev default —
  fails loudly, same posture as every other secret in this stack; test profile needs its own value,
  added to `application-test.yml`).
- **Schema (chat-owned, no FKs into the monolith's tables):** `conversations`/`conversation_participants`
  unify GROUP and DIRECT chat in one lineage (a join table, not two nullable user-id columns — GROUP
  needs an arbitrary-N member list, so a join table is the only shape that avoids a second table for
  DIRECT); `chat_messages` keyed by `conversation_id`. Local read-only cache of the monolith's data:
  `group_members_cache`/`friendships_cache`/`user_profiles_cache`/`sync_state` — joined at query time in
  Go, never via SQL FK, since there's no shared schema at all across the service boundary.
- **Routing:** client reaches this service directly (`/api/chat/**` in `client/vite.config.ts`'s proxy,
  registered before the broader `/api` entry) — Spring is never a gateway for it. Prod reverse-proxy
  path-routing for this doesn't exist in-repo yet for any service — an infra follow-up, not solved here.
- **Dev infra:** `infra/docker-compose.dev.yml`'s Postgres container now seeds a second database
  (`sportconnect_chat_dev`, via `infra/scripts/init-chat-db.sql`) on the same instance — mirrors
  production (one RDS instance, one DB per service), not a second Postgres container.
- **Repo/tooling:** root `CLAUDE.md` gained a `services/` row + Go in the tech-stack line;
  `.claude/commands/workon.md` gained a `chat` branch across Phase 0b/2/3/4/5/6 (backlog path,
  explore/design/implement/verify/doc-summary conventions), so `/workon chat mvp` works once a backlog
  file exists there.
- **Verification:** Java changes (all of the above except the Go service itself) compiled and passed
  their Spock suites (`group-impl`, `user-impl`, `auth-impl`). **Correction (2026-07-27, see below):**
  `:server:test` was reported here as having "a large pre-existing block of MockMvc 403 failures,
  confirmed unrelated to this work" — that conclusion was **wrong**. The "confirmation" reverted only
  `SecurityConfig.java` via `git stash push -- <file>`, but `InternalServiceAuthFilter.java` was a
  brand-new *untracked* file at that point, which plain `git stash` (no `-u`) never touches — so the
  filter's `@Component` bug (see the 2026-07-27 entry below) stayed active in both the "buggy" and
  "control" runs, producing the same 33 failures either way for the same reason and making the
  comparison worthless. The 403s were never pre-existing; they were this session's own bug the whole
  time, now fixed — see below. **The Go code itself is unverified — no Go toolchain was available in
  this environment.** Every dependency version was checked live against pkg.go.dev; `go.sum` was not
  generated (needs network + the real `go` CLI). First pickup of anything in `services/chat/` must run
  `go mod tidy && go build ./... && go vet ./... && go test ./...` before trusting any of it — flagged
  in `services/chat/CLAUDE.md`'s "Before committing" section as a standing requirement, not a one-time
  caveat.
- **Not done in this pass (explicitly deferred):** the fresh feature-ticket breakdown (which endpoints
  ship first, group vs. DM sequencing) — `services/chat/docs/BACKLOG_MVP.md` doesn't exist yet; prod
  reverse-proxy config for any service; `/internal/**` network-isolation (must never be reachable from
  outside the Docker network — an infra ticket).

**Chat service — Go toolchain acquired, full local environment stood up and live-verified
end-to-end (2026-07-27):** the "unverified Go code"/"missing go.sum" gaps flagged above are closed —
a working `go` install was located (`go1.26.5`, just not on the PATH the assistant's tools initially
saw) and used directly for the rest of this work. `go mod tidy`/`build`/`vet`/`test` all clean.
Stood up the full local loop: created `sportconnect_chat_dev` (the container's data volume predated
`infra/scripts/init-chat-db.sql`, so the fallback manual `CREATE DATABASE` was needed — expected per
`services/chat/CLAUDE.md`), installed `golang-migrate` and applied all 3 migrations, added
`services/chat/.env` (gitignored, from `.env.example`) and a matching dev-only
`app.internal-service-secret` literal in `server/src/main/resources/application-dev.yml` (same
treatment already given `app.jwt.secret` there) so neither side needs manual exporting locally.

Two real bugs surfaced only by actually running both services together, not by code review — both
fixed and re-verified:
1. **Go route-registration panic at startup**: `POST /conversations/{id}/messages` and
   `POST /conversations/group/{groupId}` are ambiguous under Go 1.22+'s `net/http.ServeMux` (same
   method, same segment count, crossed wildcard/literal positions — e.g.
   `/conversations/group/messages` matches both). Fixed by nesting the two open-conversation routes
   under an extra `open` segment (`POST /conversations/open/group/{groupId}`,
   `POST /conversations/open/direct/{userId}`) so their length never collides with the 3-segment
   `/{id}/...` routes. `services/chat/README.md` updated to match.
2. **`InternalServiceAuthFilter` was rejecting every request in the entire app, not just
   `/internal/**`**: it was a `@Component`, and Spring Boot auto-registers any bean implementing
   `Filter` as a global servlet filter regardless of which `SecurityFilterChain.addFilterBefore(...)`
   it's also wired into — a well-known Spring Boot gotcha, invisible from reading `SecurityConfig`
   alone since that config *looks* correctly scoped. Found only by testing an unrelated public
   endpoint (`GET /api/sports`) after the internal endpoints already tested fine, and noticing it
   was also being rejected with the internal filter's exact error message. Fixed by removing
   `@Component` and constructing the filter directly inside `SecurityConfig`
   (`new InternalServiceAuthFilter(secret)`) instead of injecting it as a bean — see
   `services/chat/docs/SYNC_DESIGN.md` for the full writeup and the general rule this establishes
   for any future filter meant to be scoped to one chain. **This bug turns out to be the actual
   cause of the "pre-existing 403 block" reported in the 2026-07-26 entry above** — that
   comparison stashed only `SecurityConfig.java`, but the new `InternalServiceAuthFilter.java` was
   untracked and untouched by the stash, so its `@Component` bug stayed active in both runs
   compared. `:server:test` is fully green now (confirmed by a full, not targeted, run) — see the
   correction on that earlier entry.

**Live-verified, not just unit-tested:** registered a real user via the real running monolith,
updated their profile, confirmed the `user.profile_updated` event landed on the real Redis Stream
with the correct payload shape, started a real chat service instance, and confirmed it consumed
that exact event and updated its own `user_profiles_cache` — the full cross-service pipeline
(Java publish → Redis Stream → Go consumer → chat's own Postgres) works end to end with zero manual
steps in between. Also directly verified (via live HTTP calls, not just code reading) that all
three `/internal/sync/**` endpoints work with the correct secret and correctly reject the wrong one,
and that the chat service's own HTTP routes (`/healthz`, both renamed open-conversation routes) are
reachable and correctly auth-gated. `auth-impl`/`group-impl`/`user-impl` Spock suites re-run green
after both fixes.

**Automated regression coverage added for everything in this monolith change-set (2026-07-27,
user-requested audit + follow-up):** an audit found the entire chat-sync change set (Redis event
publishing, internal sync endpoints, the auth filter) had essentially zero automated tests — the
bugs above were all found by manual live testing, and nothing would have caught them again if
reintroduced. Added, and **proved each one actually catches its target** by temporarily
reintroducing the exact bug, confirming the new test fails, then reverting and confirming green:

- `InternalServiceFilterScopeIT` (new, `server/src/test/java/com/sportconnect/integration/`) — a
  `webEnvironment = RANDOM_PORT` test (real embedded server + `TestRestTemplate`, deliberately not
  `BaseIT`'s `MOCK` + `MockMvc` setup, which cannot reproduce Spring Boot's real global-filter
  auto-registration). Extracted `RedisTestContainerBase` out of `BaseIT` so both can share the one
  Testcontainers Redis without duplicating it. Confirmed: fails with the `@Component` bug
  reintroduced, passes with the fix.
- 9 new Spock tests across `GroupServiceImplSpec` (5), `UserFriendServiceImplSpec` (2),
  `UserServiceImplSpec` (2) asserting the actual event type + payload each `publishDomainEvent`
  call site produces (previously only "the constructor still compiles" was tested). Switched all
  three specs' `objectMapper` field from `Mock()` to a real `ObjectMapper` so payload JSON could
  be asserted for real. `UserServiceImplSpec`'s "does not publish when only non-displayable fields
  change" test confirmed to fail (`TooManyInvocationsError`) when the conditional was temporarily
  forced to always-true.
- `InternalGroupSyncServiceSpec` (new, 8 tests) and `InternalUserSyncServiceSpec` (new, 10 tests) —
  cursor parsing (blank → start, non-blank → parsed), limit clamping to `MAX_LIMIT`, `next_cursor`
  null-vs-populated on last/full page, and the N+1 role-name-batching guard. Neither service had
  any test before this (not part of any public `-api` contract, so nothing exercised them
  incidentally).
- `InternalServiceAuthFilterSpec` (new, 6 tests, matching this module's existing
  `JwtAuthenticationFilterSpec` pattern) — correct/wrong/missing/blank-secret cases against the
  filter directly. Confirmed to fail (missing `Content-Type`, empty body) when the original
  `sendError(...)` bug was temporarily reintroduced — though notably *not* on status code, since
  `MockHttpServletResponse` doesn't simulate the real container error-page redispatch that produced
  the live 401; that half is uniquely covered by `InternalServiceFilterScopeIT` above. Together the
  two tests cover both halves of the original bug; neither alone would have.

**Important correction surfaced by this pass:** re-running the *full* `:server:test` suite (not
just a targeted test) after all the above now shows **zero failures** — including
`GroupControllerTest`/`PostControllerIntegrationTest`'s 403 block, previously logged above as
"pre-existing, confirmed unrelated to this work." That confirmation was invalid: it stashed only
`SecurityConfig.java`, and `InternalServiceAuthFilter.java` was untracked at the time (plain
`git stash` never touches untracked files), so the `@Component` bug stayed active in both the
"buggy" and "control" runs — the 403s were this session's own bug the whole time, not pre-existing,
and are now fixed along with everything else.

**Chat MVP + V1 backlogs filed, 3 infra tickets added (2026-07-27, user-requested):** with the
backend live-verified end to end, filed the actual ticket breakdown for what's left to call the
*feature* — not just the service — complete.

- **`services/chat/docs/BACKLOG_MVP.md`** (new, CHAT-5..12 — numbering starts at 5 to avoid
  colliding with the archived `CHAT-1..4` in `documentation/md/archive/chat/`): backend test
  coverage the live-verification session exposed as missing (CHAT-5 repository/cache integration
  tests, CHAT-6 WebSocket broadcast + sync resilience tests — the backend itself already works,
  these just cover it with automated regression tests), then the entire client side, which nothing
  in this whole effort had touched yet (CHAT-7 chat API client + hooks scaffold, CHAT-8 wire
  `GroupChatTab`, CHAT-9 wire `FriendChatPanel` for 1:1 DMs, CHAT-10 E2E + MSW handlers including a
  real decision on the WebSocket-mocking question the archived plan had left open, CHAT-11
  hardening, CHAT-12 QA). **Scope decision recorded:** both group chat and 1:1 DMs ship in this
  MVP (the one already-built schema covers both); editing/deleting, read receipts, typing
  indicators, and attachments are explicit non-goals here.
- **`services/chat/docs/BACKLOG_V1.md`** (new, CHAT-13..16): the four deferred features above,
  each filed with open questions to resolve at pickup (e.g. CHAT-13's edit/delete needs a
  soft-delete-vs-hard-delete call and a schema migration either way; CHAT-15's typing indicators
  are flagged as a poor fit for this service's persistence-first design — ephemeral, likely
  Redis/in-memory rather than a new table) rather than any real design — none of these are close to
  ready to build, filed only so the ideas aren't lost.
- **`infra/documentation/BACKLOG_MVP.md`** gained **INFRA-7/8/9**: reverse-proxy path-routing for
  `/api/chat/**` (INFRA-7 — INFRA-3's existing Nginx/Caddy scope only covered one origin, predating
  `services/chat`'s existence), a CI/publish workflow for `services/chat/Dockerfile` (INFRA-8,
  mirrors INFRA-4's shape), and enforcing that `/internal/**` is actually unreachable from outside
  the Docker network in prod (INFRA-9 — today only an application-layer secret check stands
  between the public internet and a full membership/friendship/profile data dump; the network-layer
  isolation this depends on doesn't exist yet). INFRA-6's deploy-pipeline ticket amended with a note
  that it needs to cover restarting the chat container too, once INFRA-7/8/9 land. None of these
  three block running the chat service locally — dev already routes around all of them (Vite proxy,
  `go run`, no network boundary on a single dev machine).

**Chat V1 backlog emptied — all 4 tickets moved to MVP (2026-07-27, user decision, same day as
filed):** editing/deleting messages, read receipts, typing indicators, and attachments (CHAT-13..16)
are no longer deferred — they're now part of the chat MVP, sequenced after the core wiring tickets
(CHAT-8/CHAT-9, since each builds on basic send/receive existing) and before the E2E/hardening/QA
tickets (CHAT-10/11/12, whose scope now covers the full feature set, not just basic messaging).
This was a priority/sequencing move only — none of the four were actually scoped in the process;
each still carries its original open questions (e.g. CHAT-13's soft-delete-vs-hard-delete call,
CHAT-15's likely-Redis-not-Postgres design for ephemeral typing state) and needs its own Phase
1/2/3 pass at pickup, per root `CLAUDE.md`'s ticket-writing convention. `services/chat/docs/
BACKLOG_V1.md` is now empty (kept as a file for future deferred ideas, per convention).

**CHAT-5 — Repository/cache integration tests + this service's first CI pipeline (2026-07-27,
`services/chat/docs/MVP/CHAT-5_REPOSITORY_CACHE_INTEGRATION_TESTS.md`):** `internal/conversation`'s,
`internal/message`'s, and `internal/sync`'s hand-written SQL now has real DB-backed test coverage
(previously only pure-validation unit tests existed) — idempotent `GetOrCreate*Conversation`,
`IsActiveParticipant`, `AuthorizeByID`'s three outcomes, keyset pagination, batched sender-profile
resolution (with an explicit one-query assertion), and every `CacheStore` upsert/delete. Required a
small, behavior-preserving refactor first: the three repositories now depend on a new
`internal/db.Querier`/`TxQuerier` interface instead of the concrete `*pgxpool.Pool`, so tests can
hand them an open `pgx.Tx` (rolled back via `t.Cleanup` after every test, full isolation, verified
via direct `psql` counts afterward — zero leaked rows) instead of the real pool — no production
call site changed. Also added `.github/workflows/chat-ci.yml`, this service's first CI pipeline
(build/vet/test against a `postgres:16-alpine` service container), added mid-ticket after the user
asked whether chat had CI parity with `server-ci.yml`/`client-ci.yml` (it didn't). H2 was
considered and ruled out for this service specifically — it's a JVM/JDBC-only database and this
service's driver (`pgx`) only speaks Postgres's native wire protocol, with no ORM here to abstract
the gap the way Hibernate does for the monolith's own H2 test profile. `go build`/`go vet`/
`go test ./...` all green locally. `chat-ci.yml`'s own steps (not just the tests) were separately
verified by reproducing them locally end to end — a throwaway fresh `postgres:16-alpine` container,
`golang-migrate` installed and run against it from empty, then build/vet/test — all green; only the
GitHub-Actions-specific mechanics remain unverified until a real PR runs it (same HF-12-style
conditional as every other CI ticket in this repo).

**CHAT-6 — WebSocket broadcast + sync resilience tests (2026-07-27,
`services/chat/docs/MVP/CHAT-6_WEBSOCKET_SYNC_RESILIENCE_TESTS.md`):** real WebSocket broadcast-fan-out
coverage (a real router + real `coder/websocket` clients over `httptest.NewServer`), plus
`internal/sync.Consumer`/`Bootstrapper` resilience coverage. Found and fixed a real bug while writing
the consumer test: `Consumer.Run` only ever read Redis Stream entries with `>`, which Redis never
redelivers once an entry has been delivered to a consumer group — so a same-identity restart never
actually retried a never-acked entry, contrary to what `CLAUDE.md`'s own "Known gaps" note implied.
Confirmed empirically via `redis-cli` before touching code. Fixed with `Consumer.reclaimPending` (one
`XREADGROUP ... 0` read at the top of `Run`, before the main `>` loop). `Consumer`'s stream/group and
`Bootstrapper`'s page size became per-instance fields (defaulting to the real production values, no
`main.go` changes) so tests use throwaway stream/group names and a small page size instead of
touching real shared infrastructure. Bootstrap pagination test runs against the **real monolith**
(user decision, after being shown the real cost — the monolith's `MAX_LIMIT`/the client's hardcoded
request limit are both 500, which would've needed 501+ seeded rows; the user's own follow-up
question, "what's the page size, should we reduce it?", is exactly what shipped — a small
test-overridable page size needing only ~5 seeded rows against the real `/internal/sync/users`).
`chat-ci.yml` had two real gaps only caught by re-simulating it end-to-end exactly like CHAT-5 did
(fresh containers, `.env` hidden, only the workflow's own env values exported): no Redis service
container at all (added `redis:7-alpine`) and no `JWT_SECRET` (added, CI-only literal). Also added a
**README maintenance convention** to `services/chat/CLAUDE.md` (none existed before, unlike the
client's `E2E_OVERVIEW.md` rule) and did a full accuracy pass on `README.md`, which had been stale
since initial scaffold (still said "no Go toolchain has verified this code" long after CHAT-5/6
proved otherwise). `go build`/`go vet`/`go test ./...` green locally and in the re-simulated CI
environment, including confirming the monolith-dependent test SKIPs (not fails) exactly the way
`chat-ci.yml` will hit it.

**CHAT-7 — Chat API client + data hooks scaffold, client side (2026-07-27,
`services/chat/docs/MVP/CHAT-7_CHAT_API_CLIENT_AND_DATA_HOOKS_SCAFFOLD.md`):** first client-side chat
code — `client/src/features/chat/` (`types.ts`, `chatApiClient.ts`, `queryKeys.ts`,
`useChatConversation`/`useGroupChatData`/`useDirectChatData`). Refactored `apiClient.ts` into a
shared `createAuthenticatedClient(baseURL)` factory (same auth-attach + 401-refresh-retry behavior
for both the monolith client and the new chat client) — existing `apiClient` tests unchanged.
**Found and fixed a real, previously-undiscovered bug while live-verifying:** the chat service's
`internal/auth.Verifier` only ever accepted HS256-signed JWTs, but JJWT 0.12.x's
`signWith(key)` (the monolith's own call site) auto-selects the strongest HMAC-SHA variant the
key's byte length supports — the actual dev `JWT_SECRET` is long enough to produce **HS512**
tokens, which the verifier had been rejecting outright. This meant the chat service's JWT
verification had never actually worked against a real monolith-issued token in this environment;
only this package's own tests (which mint their own HS256 tokens) masked it, and CHAT-5/CHAT-6's
prior "live-verified" claims either predate this secret's length or only exercised token-less
paths. Widened `jwt.WithValidMethods` to accept HS256/HS384/HS512. Also found (not a pre-existing
bug, a genuine gap in the ticket's own premise): a browser's native `WebSocket` cannot set an
`Authorization` header during the handshake, so `GET /conversations/{id}/ws` was unreachable from
a real client — added `Verifier.MiddlewareWS` (header first, falls back to a `?token=` query
param, scoped to this one route only) plus a `vite.config.ts` fix (`/api/chat`'s proxy entry needed
`ws: true`, which the string-shorthand form doesn't provide). User chose the query-param approach
over a `Sec-WebSocket-Protocol` subprotocol or a short-lived ticket endpoint, after a security
tradeoff discussion (query strings can land in default access-log formats; headers/subprotocols
generally don't). Live-verified end to end against the real running monolith + chat service: a
freshly registered user's real HS512 access token, two independent WebSocket connections opened
with the query-param token, a REST-sent message broadcast to and received by both. Reconnect policy
(user decision): auto-retry with capped exponential backoff, refetching history on reconnect to
fill any gap; sent messages and WebSocket-pushed messages merge into the same TanStack Query cache
deduped by message id (the backend broadcasts a sent message back to the sender's own open
connection too, not just other participants). No component wiring in this ticket — `GroupChatTab`/
`FriendChatPanel` remain local-state mocks until CHAT-8/CHAT-9.

**CHAT-8 — Wire `GroupChatTab` to the real chat service (2026-07-27,
`services/chat/docs/MVP/CHAT-8_WIRE_GROUP_CHAT_TAB.md`):** `GroupChatTab`'s local-state-only mock swapped
for CHAT-7's `useGroupChatData(groupId)` — group chat is now real, persisted, and delivers live over
WebSocket. `GroupChatTab` calls the data hook directly rather than `GroupsPage` (a deliberate
exception to this app's usual page-owns-the-hook convention), justified by `GroupsPage` already only
mounting the tab while active and remounting it per group — exactly the lifecycle the hook's
WebSocket connect/disconnect needs. **Older chat history added mid-ticket (user decision, not in
the original ticket text):** `useChatConversation` switched from a plain `useQuery` to
`useInfiniteQuery` for message history, reusing this app's existing `Feed.tsx`/
`useInfiniteScrollSentinel` pagination pattern rather than inventing a new one — a
`loadOlderMessages()` + `hasOlderMessages`/`isLoadingOlderMessages`/`isLoadOlderMessagesError` were
added to the hook. **Structural finding, not anticipated in the design:** no existing infrastructure
in this repo mocks a real network+WebSocket-backed hook inside Storybook (every other component with
this tension avoids it by having the page own the hook) — split the component into a thin
`GroupChatTab` container (calls the hook) and a new presentational `GroupChatTabView` (everything
visual, driven by plain props), matching this app's established container/presentational split.
Full client suite green: 96 test files / 550 tests. Live-verified the pagination mechanics against
the real running services (55 sent messages, page-1/page-2 fetch, reconstructed in correct order) —
**not verified this session:** the actual rendered UI in a real browser (no browser tooling
connected), flagged explicitly as a follow-up manual check rather than silently skipped.

**Real bug found via the user's own manual browser check, same day:** `GroupChatTab` failed
immediately in a real browser with "Couldn't load this group's chat." — `vite.config.ts`'s
`/api/chat` proxy entry had no `rewrite`, so it forwarded the full `/api/chat/conversations/**` path
unchanged to the chat service, whose router (`internal/api/router.go`) registers routes with **no**
`/api/chat` prefix at all — every proxied request 404'd at the Go service. Confirmed directly:
`/api/chat/conversations/open/group/1` through the Vite proxy → `404`; the same route hit directly
at `:8081` (no `/api/chat` prefix) → `401` (auth-rejected but route-matched, as expected with a fake
token) — proving the route was always fine and the proxy was the sole problem. **This bug predates
CHAT-8** — present since the proxy entry was first added (at latest CHAT-7) — and was masked by
every prior "live verification" in this whole effort, because those always called the chat service
directly at `:8081`, never through `:5173`'s actual dev proxy, which is the only path a real browser
uses. Fixed with `rewrite: (path) => path.replace(/^\/api\/chat/, '')`; re-verified the full flow
(open, WebSocket connect, send, receive, history re-fetch) through the actual proxy path this time.
**Lesson recorded for future chat tickets:** a "live-verified" claim must specify whether it went
through the real dev proxy (`:5173`) or direct to the service (`:8081`) — they are not equivalent.

**CHAT-9 — Wire `FriendChatPanel` to the real chat service, 1:1 DMs (2026-07-27,
`services/chat/docs/MVP/CHAT-9_WIRE_FRIEND_CHAT_PANEL.md`):** `FriendChatPanel`'s local-state-only mock
swapped for CHAT-7's `useDirectChatData(userId)`, applying CHAT-8's exact pattern (thin container +
new presentational `FriendChatPanelView`, same reason: no Storybook infra for a real
network+WebSocket hook, and the panel needs to own the hook call so `FriendsPage`'s existing
`key={selectedPerson.id}` remount drives the WebSocket lifecycle) to the Friends page's chat panel.
Friends-only gate (`conversation.ErrNotFriends`) intentionally not re-implemented client-side — the
hook is always called, the server's real 403 drives the same generic error state a loading failure
would. Full client suite green: 97 test files / 560 tests. **Live-verified through the real dev
proxy (`:5173`) this time, per the binding note CHAT-8 left** — three users registered, two made
real friends via the monolith's friend-request/accept flow, a third left a stranger: the stranger's
`open/direct/{id}` correctly `403`s through the proxy, the real friend's succeeds (`200`), a
WebSocket opened through the proxy receives a REST-sent message, and 56 sent messages correctly
split across a 50/6 two-page fetch matching the client hook's pagination logic. Not verified this
session (same limitation as CHAT-8): the actual rendered UI in a live browser — flagged, not hidden.

**CHAT-13 — Editing and deleting messages (2026-07-28,
`services/chat/docs/MVP/CHAT-13_EDIT_DELETE_MESSAGES.md`):** filed unscoped with 5 open questions;
resolved with the user before any code: edit replaces content in place (+ nullable `edited_at`, not
a versioned history table), delete is soft (`deleted_at`, content also scrubbed to `''` server-side
so deleted text is never re-served), sender-only authorization (group-admin moderation would need
the documented role-sync gap closed first — deliberately out of scope), no time window, no delete
confirmation dialog (immediate, matching Slack/Messenger rather than this app's heavier
`DeleteGroupConfirmDialog` pattern). New migration (`edited_at`/`deleted_at` on `chat_messages`),
new `PATCH`/`DELETE /conversations/{id}/messages/{messageId}` routes. **Every WebSocket broadcast
now wraps in a `{type, message}` envelope** (`MESSAGE_CREATED`/`MESSAGE_EDITED`/`MESSAGE_DELETED`)
— a deliberate breaking change to the bare-message wire shape CHAT-7/8/9 shipped, updated in
lockstep on both ends since nothing external depends on the old shape yet. **UI change added
mid-ticket (user request):** own messages now align left, others' right (reversed from the usual
convention); group chat (only, not 1:1 DMs) shows a circular avatar next to other members'
messages, reusing the existing `Avatar` component already used by `FriendRail`/`PostCard`. Go suite
green (9 new tests). Full client suite green: 97 test files / 579 tests (29 new). Full `pnpm e2e`
green (46/46), no regressions. Live-verified edit/delete/re-edit-after-delete/WS-envelope-ordering
through the real dev proxy. Not verified this session (same outstanding gap since CHAT-8): the
actual rendered UI in a live browser.

**Two real bugs found via the user's own manual testing, same day, neither caught by the extensive
automated coverage above:** (1) sent messages could intermittently vanish —
`useChatConversation`'s WebSocket handlers guarded on a single shared `unmountedRef`, but React 18
`StrictMode` (enabled in `main.tsx`) double-invokes effects in dev, and the second mount resets that
ref before the first (torn-down) socket's async `onclose` necessarily fires — the stale `onclose`
then incorrectly triggered a reconnect whose `onopen` invalidated the messages query, racing a
just-sent message. Fixed by comparing socket identity (`socketRef.current !== socket`) in every
handler instead. (2) The actual reported symptom — **every message rendered as "Message deleted"
immediately, including ones just sent.** Root cause: `messageBody`'s `editedAt`/`deletedAt` Go
fields had `omitempty`, which omits a nil pointer field from the JSON entirely rather than emitting
`null`; the client's `message.deletedAt !== null` check then saw `undefined !== null` (`true`) for
every untouched message. Fixed by dropping `omitempty` — both fields are now always present,
explicit `null` when unset. Neither automated test suite caught either bug because both construct
fixtures as plain objects/structs, never round-tripping through actual JSON (de)serialization — new
regression tests added for both, confirmed to fail without their respective fix and pass with it
(temporarily reintroducing each bug to prove it), same verification method CHAT-6/CHAT-8 used: Go's
`internal/api/responses_test.go` (asserts actual marshaled JSON key presence, not struct values) and
client's `useChatConversation.test.tsx` (forces a real reconnect, then re-fires the stale socket's
close a second time). Client suite now 97/580, Go `internal/api` +1. Live-reverified through the
real proxy: a fresh sent message's raw JSON response now reads `"editedAt":null,"deletedAt":null`
explicitly.

**CHAT-14 moved back to `BACKLOG_V1.md` (2026-07-28, user decision, at pickup):** read receipts was
picked up first among the four unscoped CHAT-13..16 tickets, then moved back out of MVP scope before
any of its open questions were resolved — MVP now ships CHAT-13, CHAT-15, CHAT-16 only from that
original set of four. No code changed, backlog housekeeping only.

**CHAT-15 — Typing indicators (2026-07-28,
`services/chat/docs/MVP/CHAT-15_TYPING_INDICATORS.md`):** filed unscoped with 3 open questions; resolved
with the user before any code: purely in-memory/ephemeral (no schema change, no Redis key — a live
relay through the existing `internal/ws.Hub`), client-driven debounce (5s idle timeout after the last
keystroke, plus immediate stop on send/blur), group display shows name(s) up to a cap of two then a
count ("3 people are typing…"), never echoed back to the sender's own connection(s), no privacy
opt-out. New `Hub.BroadcastExcept` (skips every connection of a given user, not just one, covering
multiple open tabs) and `POST /conversations/{id}/typing` (reuses the existing membership/friendship
authorization, resolves the display name from the existing cache, no persistence). Client:
`useChatConversation` tracks `typingUsers` with a client-side ~8s safety-net expiry per user (guards
against a dropped stop signal or a mid-typing disconnect); both `GroupChatTabView`/
`FriendChatPanelView` got the debounce logic and a shared `formatTypingLabel` helper. Go suite green
(1 new integration test, real two-WS-client setup proving the exclusion). Full client suite green:
97 test files / 596 tests (17 new). `tsc -b`/`eslint`/`storybook build` all clean. **Not verified this
session:** a live two-browser-tab check through the real `:5173` dev proxy (no browser tooling
connected) — the new route follows the exact already-proxied `/conversations/{id}/...` shape, so the
risk is lower than CHAT-8's own discovered proxy bug, but it hasn't been re-confirmed with a real
browser; flagged in the ticket doc, not hidden.

**Real bug found via the user's own live testing of CHAT-15, same day:** a long unbroken run of
characters (e.g. digits with no spaces) in a message overflowed the chat bubble's background instead
of wrapping — pre-existing since CHAT-8/CHAT-13, not introduced by CHAT-15, just noticed while
testing it. Root cause: the bubble `<div>` in `GroupChatTabView.tsx`/`FriendChatPanelView.tsx` had
`max-w-[75%]` but no `overflow-wrap`, so a single "word" too long to fit rendered past the box's right
edge rather than breaking. Fixed by adding Tailwind's `break-words` to both bubbles. `tsc -b`/`eslint`/
Vitest (both view test files, 51 tests) all clean.

**Second real bug in the same bubbles, same day (user request → widen, then user-reported regression):**
asked to widen the bubble from 75% to ~85-90%; changing it to `max-w-[88%]` instead surfaced a
pre-existing, worse bug — short multi-word messages (e.g. `"sd s"`) started wrapping one word per line
even though nowhere near the intended width. Root cause: a percentage `max-width` has no reliable
containing-block width to resolve against in this component's nested flex-column layout (each message
row shrink-wraps to its own content rather than stretching to the panel's width), so the percentage
falls back to being sized by the bubble's *longest single word* rather than its actual line width —
the same ambiguity that (in a different manifestation) let the earlier long-digit-string bug through
too. Fixed by dropping the percentage entirely in favor of a fixed `max-w-sm` (384px, standard
Tailwind token) on both bubbles — the same fixed-cap pattern real chat UIs (WhatsApp Web, Slack, etc.)
already use, and one that has no containing-block ambiguity to resolve. `tsc -b`/`eslint`/Vitest (53
tests across both view files) all clean.

**Also grouped consecutive same-sender avatars (2026-07-28, user request):** `GroupChatTabView`'s
avatar now renders only on the last message of a consecutive run from the same sender (the earlier
messages in that run get an invisible same-size spacer instead, to keep bubble alignment stable) —
`FriendChatPanelView` untouched (a 1:1 DM never shows an avatar at all). 2 new tests.

**Friends page rail state persistence (2026-07-25, user-requested,
`client/docs/MVP/FRIEND-1_FRIENDS_PAGE.md`):** leaving the Friends page and coming back now restores the
rail's mode (friend list vs. directory search), search text, and selected person — previously all
three reset on every remount. New `friendsPageStore` (sessionStorage-persisted, same convention as
`feedSpaceStore`) replaces `useFriendsPageData`'s local `useState` for `query`/`isAddMode`/
`selectedPersonId`. The underlying friends/requests/search lists always refetch fresh on remount
already (TanStack Query's default `staleTime: 0`, shared cache across route changes) — no extra
wiring needed there. A restored selection that no longer resolves to anyone once the reloaded lists
settle clears back to "no selection" rather than lingering. `pnpm test` 529 green, `tsc -b`/lint clean.

**CHAT-10 — E2E + MSW handlers for chat (2026-07-28,
`services/chat/docs/MVP/CHAT-10_E2E_MSW_HANDLERS.md`):** picked up ahead of its listed order — CHAT-16
(file/image attachments) was picked up first per the backlog table, but its Phase 1 research found the
"reuse the existing media-upload path" premise false (no such pipeline exists anywhere in this app);
the user chose to swap CHAT-10 and CHAT-16's order rather than block on that. Resolved this repo's
first WebSocket-vs-MSW gap: `useChatConversation`'s socket is receive-only (every mutation is REST), so
a fake, in-page `WebSocket` (`e2e/mocks/fakeChatSocket.ts`, overrides `window.WebSocket` via
`page.addInitScript`) is a complete substitute for a live second client, not a partial one — the mock
server itself needed no WebSocket support. New `e2e/mocks/handlers/chat.ts` (stateful, raw JSON, no
`ApiResponse<T>` — chat is a separate backend) plus `group-chat.spec.ts`/`direct-chat.spec.ts` (7 steps
each: empty state, send, reload-persists, edit, delete, simulated real-time push, simulated typing).
Happy-path only (user decision) — error/edge states are CHAT-11's scope. `playwright.config.ts` also
gained `VITE_CHAT_PROXY_TARGET` for the mock server's dev-server webServer entry — without it,
`/api/chat/**` e2e requests silently targeted a real, absent `:8081` chat service. Full e2e suite green
(48 tests), `tsc -b`/`eslint`/Vitest all clean. A manual (uncommitted) axe probe found zero critical/
serious violations on either chat surface — `a11y.spec.ts` itself not extended, per its own
"only if it actually does" criterion; CHAT-11 still owns the full a11y pass.

**Chat service decision** (2026-07-22, archived 2026-07-26 —
`documentation/md/archive/chat/CHAT_SERVICE_INTEGRATION.md`): **PubNub**
chosen for real-time group chat transport, superseding the "Real-Time Chat" roadmap entry's original
self-hosted WebSocket/Spring STOMP plan (see that section below) — self-hosting a stateful realtime
layer would compete for RAM with the app itself on the single free-tier EC2 box
(`infra/documentation/MVP/INFRA-3_HOSTING_DECISION.md`), whereas a pub/sub SaaS offloads that entirely.
Verified current free-tier terms live (not from training-data recollection, since vendor pricing
shifts often): PubNub (200 MAU, permanent free, 7-day history) and Ably (similar, 1-day history) are
both genuinely free indefinitely at this project's scale; Stream Chat's free tier is dev-only and
jumps to $399+/mo, Sendbird's advertised free tier is mostly a 30-day trial — both rejected.
Architecture: headless PubNub JS client under the already-built `GroupChatTab.tsx` (GRP-1) — no
second UI system; short-lived (~1hr) membership-scoped backend-minted tokens, no active revocation
for MVP (bounded exposure via the short TTL instead); our own Postgres persists messages as the
source of truth, PubNub's own 7-day store bridges the gap until that ships. Scoped as 4 tickets
across two backlogs — CHAT-1/CHAT-3 (backend, `modules/social/chat-impl/docs/BACKLOG_MVP.md`,
new module) and CHAT-2/CHAT-4 (client, `client/docs/BACKLOG_MVP.md`) — sequenced
CHAT-1 → CHAT-2 → CHAT-3 → CHAT-4. Decision + ticket scoping only this session, no code — pick up
CHAT-1 in a future `/workon`.

**HF-13 DONE** (2026-07-09, `client/docs/MVP/HF-13_REGENERATE_VISUAL_BASELINES.md`): regenerated
HF-10b's 9 committed visual-regression baselines via the `update-baselines` CI dispatch, following
AUTH-1's `cn()` fix. Diffed old vs. new before replacing (all 9 genuinely changed, not a no-op) and
did a human visual check on two of them — borders now render correctly on post cards, sport-switcher
pills, match cards, and CTAs, nothing unintentionally broken.

**Infrastructure decisions** (2026-07-08, `infra/documentation/INFRASTRUCTURE_LAYOUT_AND_CICD.md`):
hybrid infra layout (artifact-scoped files stay in `client/`/`server/`, environment-scoped in
`infra/`, workflows must stay in `.github/workflows/`); **GitHub Actions is the CI/CD platform —
no Jenkins** (GHCR for images, Environments + approval gates + OIDC for deploys). Infra docs live
in `infra/documentation/` (deliberate amendment to the docs-placement rule). Gaps + proposed
tickets now on a real backlog: `infra/documentation/BACKLOG_MVP.md` — INFRA-1 (backend CI),
INFRA-2 (dev docker-compose), INFRA-3 (deploy pipeline, blocked on hosting decision) — picked up
via `/workon infra mvp` (workon command extended for the infra module).
- **INFRA-1 (2026-07-08):** Backend CI workflow — `.github/workflows/server-ci.yml` (JDK 21,
  `./gradlew build`, no service containers needed: H2 for schema, `BaseIT`'s Testcontainers Redis
  from A8 self-provisions via Docker already on `ubuntu-latest`); decoupled root `./gradlew build`
  from the client's pnpm/Vite build at the source (removed `build.dependsOn` wiring in both root
  `build.gradle` and `client/build.gradle`, rather than excluding it CI-side) so `./gradlew build`/
  `test` are backend-only by construction; generated the previously-missing POSIX `gradlew` wrapper
  (only `gradlew.bat` was tracked) with a `.gitattributes` LF/CRLF rule so it doesn't break on
  Linux runners. **Bootstrap confirmed:** `server-ci` went green on its first run (PR #4) — no
  baseline-bootstrap step needed, unlike `client-ci`'s HF-12. Required-check marking is still not
  mechanically enforceable on this repo (branch protection unavailable, GitHub Free + private).
- **INFRA-2 (2026-07-08):** Dev environment docker-compose — `infra/docker-compose.dev.yml`
  (`postgis/postgis:16-3.4` + `redis:7-alpine`, config values read directly from
  `application-dev.yml`, not guessed), deps-only per explicit scope discussion (server/client keep
  running natively — no Dockerfiles exist yet, and building them now would risk duplicating
  INFRA-3's eventual, hosting-decision-dependent work). Verified beyond the ticket's own bar: not
  just `docker compose up`, but a full `./gradlew :server:bootRun` against the stack — all 24
  Liquibase migrations succeeded, PostGIS dialect initialized, app served a real `200` on
  `/api/sports`.
- **Hosting decision (2026-07-08, `infra/documentation/MVP/INFRA-3_HOSTING_DECISION.md`):** AWS,
  free-tier-first — single EC2 instance (Docker + Nginx/Caddy + self-hosted Redis) + RDS
  PostgreSQL/PostGIS + S3/CloudFront for the client, GHCR for images, GitHub OIDC for deploy
  credentials; no ALB/NAT Gateway/ElastiCache/Fargate (all cost money outside free tier). Only
  `production` deploys to AWS for now — `dev`/`staging` stay local-only (INFRA-2). Unblocked and
  split the old INFRA-3 into **INFRA-3** (AWS foundation) → **INFRA-4** (server image/GHCR) +
  **INFRA-5** (client S3/CloudFront) → **INFRA-6** (`deploy.yml` orchestration), all `TODO` on
  `infra/documentation/BACKLOG_MVP.md`.
- **Swagger/OpenAPI integration (2026-07-08, `documentation/md/SWAGGER_OPENAPI_INTEGRATION.md`):**
  documented all 96 endpoints across 9 controllers (`@Tag`/`@Operation`/`@ApiResponses`, new
  `OpenApiConfig` registering a JWT bearer security scheme) — springdoc was already wired but had
  zero annotations anywhere. Also fixed `SecurityConfig` permitAll not covering the app's
  customized `/api-docs` path (was 401ing unauthenticated `/api-docs` fetches despite Swagger UI
  itself loading). Response codes verified per-endpoint against actual `throw new`/`orElseThrow`
  calls, not templated — surfaced that `post-impl`/`group-impl` use 400 (not 403) for every
  ownership/permission check, and that friend-request accept/decline/cancel are 404 (not 403) for
  a non-owner since the repository lookup itself is scoped by receiver/sender id. Live-verified:
  96 operations/9 tags in the generated spec, `/api-docs` reachable unauthenticated, and 4
  documented response codes (401/200/404/200) matched real requests against a running server.
Full detail in `client/docs/BACKLOG_MVP.md` — one ordered queue merging the two refined epics
(`client/docs/sporthub-home-feed-tickets.md` + `client/docs/sporthub-auth-feed-integration-tickets.md`),
same format as the server module backlogs (`/workon client mvp`).

| Phase | Tickets | Summary |
|---|---|---|
| 0 | HF-00, HF-0, HF-10a | Vite/TS/Tailwind scaffolding, shared types + mock data, visual-regression harness |
| 1 | HF-1..HF-6 | Home Feed components (TopBar/NavTabs, SportSwitcher, Feed, Matches, Hashtags, Broadcasts) |
| 2–4 | HF-7, HF-8, HF-10b, HF-11, HF-9 | Page integration, responsive/a11y, VR CI gate, E2E, QA |
| 5 | MSW-0, AUTH-0..8, AUTH-7 | Real auth integration (memory token + httpOnly cookie) |
| 6 | FEED-0..10, FEED-9, **SPORT-1** | De-mock feed/hashtags/broadcasts/groups — and the sport switcher (new SPORT-1 ticket) |

**Corrections found while creating the backlog (verified against source 2026-07-06):**
- `SportController` now exists (sport-impl A1–A4 all DONE) — the epics' "sport switcher stays mock" claim is stale; new ticket SPORT-1 de-mocks it. Only matches (HF-4) remain mock-only.
- BE-1 (refresh token → httpOnly cookie) and BE-2 (logout trusts client-supplied `userId`) were unshipped and untracked — ticketed as **A2/A3 in `modules/auth/docs/BACKLOG_MVP.md`**. **Both DONE as of 2026-07-08** — see below.
- Post-impl's old F1 (frontend personalized feed) is absorbed by FEED-1.

### Auth A2 + A3 DONE (2026-07-08) — client Phase 5 (AUTH-3/AUTH-5/AUTH-4) unblocked

**A2** (`modules/auth/docs/MVP/A2_REFRESH_TOKEN_HTTPONLY_COOKIE.md`): refresh token moved to an
httpOnly `Set-Cookie` (profile-conditional `Secure`, `SameSite=Strict`, `Path=/api/auth`);
`AuthResponse.refreshToken` now `@JsonIgnore`d, never in the JSON body. Verified live against a
running server (Docker Postgres/Redis), not just mocked tests.

**A3** (`modules/auth/docs/MVP/A3_FIX_LOGOUT_AUTHORIZATION.md`): `/api/auth/logout` now derives the
caller from the JWT principal (401 without one) instead of trusting a client-supplied `userId`.

**Verifying A3 live surfaced and fixed several genuinely unrelated pre-existing bugs**, all with
explicit go-ahead at each step (full story in A3's summary doc):
- A circular Spring bean dependency between `PostServiceImpl` ↔ `GroupServiceImpl` that prevented
  the app from starting at all (`@Lazy`-annotated constructor fix in `GroupServiceImpl`).
- An N+1 query in `GroupServiceImpl.getGroup()`/`.getPinnedPosts()` (previously flagged-but-not-
  ticketed in group-impl's A8) — fixed via a new batch `PostService.getPostsByIds()`.
- `server:test` was 23/27 red: `schema.sql` (H2 test fixture) hadn't tracked ~4 migrations' worth
  of columns/tables (`users.height_cm` etc., `posts.post_type` etc., the whole `hashtags` table) —
  fixed; and `@WithMockUser`'s principal shape doesn't match this app's userId-string convention,
  breaking ~21 integration tests — fixed via a new `BaseIT.authenticateAs()` helper.
- Found a real, separate gap: `getGroup()` has no private-group/membership enforcement at all —
  filed as **A9** in `modules/social/group-impl/docs/BACKLOG_MVP.md` (needs a product decision).
- Left one test failing on purpose: `server:test`'s Redis dependency has no test-time Redis
  available — filed as **A8** in `modules/social/post-impl/docs/BACKLOG_MVP.md`.
- `server:test` final state: 25/27 (the 2 remaining are `JavaRevisionTest`, unrelated environment
  noise, and the now-ticketed A8 Redis gap).

### Immediate Next (other backend completions)
- **Complete forgot-password** — wire up UserService lookup in `AuthController`
- **Notifications service** — vision scoped 2026-08-16:
  `documentation/md/vision/NOTIFICATION_MODULE_VISION.md`. New `modules/notification` domain
  (event-driven via RabbitMQ, not direct cross-domain calls), a shared transactional-outbox
  mechanism in `modules/common` (C3) that each producing domain builds on, aggregated
  per-recipient notifications (resets on read), STOMP-over-RabbitMQ live delivery to the client.
  Replaces the dead `V005` `notifications` table. v1 event scope, in rollout priority order:
  session (comments, join requests/invites — closes `NOTIF-1`) > post (likes, comments, thread
  replies) > group (join requests/invites) > friend (request received/accepted, closes `U1`'s
  `// TODO: notify` stub). Tickets filed: `common` C3, `modules/notification` NTF-1..3, `post-impl`
  B7, `group-impl` B21, `session` SESSION-15, `user-impl` U13, `client` CLIENT-NOTIF-1 — all `TODO`.

### Session & Location System (backend implemented 2026-07-30; client fully landed 2026-07-31)
- Full design: `documentation/md/SESSION_LOCATION_DESIGN.md`. Two new domains:
  **`modules/location`** (LOC-1, `DONE`) — a shared, crowdsourced, sport-scoped venue directory.
  Any authenticated user can add a `Location` (name, address, optional PostGIS point). No paid
  map API: a "Find on Google Maps" link-out button + paste-the-share-link-back flow, with the
  backend parsing (or, for short `maps.app.goo.gl` links, resolving via an SSRF-guarded
  domain-allowlisted redirect follow) coordinates out of the pasted URL — rendering is a free
  OpenStreetMap/Leaflet preview on the client. `claimedByVendorId` is a bare placeholder for a
  future Vendor/Facility feature to claim a `Location`.
  **`modules/session`** (SESSION-1/SESSION-2/SESSION-3, all `DONE`) — scheduled sports
  activities, group-linked (owner/admin-gated) or standalone (open to any user), always
  referencing a `Location` by id validated to match the session's sport. Minimal join/leave
  participation. Full status lifecycle: `SCHEDULED` → `ONGOING` → `COMPLETED` (automatic,
  job-driven) or `CANCELLED` (manual only, soft — `deleteSession` was removed entirely in
  SESSION-3, replaced by `cancelSession`/`POST /api/sessions/{id}/cancel`, which records
  `cancelReason`/`cancelledBy`/`cancelledAt`). `GROUP-RECUR-1` (`DONE`, in `group-impl`) added
  structured recurring-session-schedule fields to `Group` (day-of-week/time/duration/
  `recurrenceLocationId`, alongside the untouched free-text `schedule`) and an
  `autoGenerateSessions` toggle on `GroupSettings`; SESSION-2 added this repo's first
  scheduled-job infrastructure (`SchedulingConfig` + `SessionGenerationJob`, hourly generate the
  next occurrence / 15-min start `ONGOING` + close past sessions).
- New endpoints: `/api/locations/**`, `/api/sessions/**`, `GET`/`PUT /api/groups/{id}/recurrence`.
- **Client:** `CLIENT-LOC-1` (`DONE`, 2026-07-31, `client/docs/MVP/CLIENT-LOC-1_LOCATIONPICKER_COMPONENT.md`)
  — the shared `LocationPicker` component (search + Google-Maps-link paste-and-resolve +
  draggable OSM/Leaflet preview pin + Get Directions deep-link). New client dependency:
  `leaflet` + `react-leaflet@^4` (pinned to v4.x — v5 needs React 19, this app is on React 18.3.1).
  `CLIENT-SESSION-1` (`DONE`, 2026-07-31, `client/docs/MVP/CLIENT-SESSION-1_SESSION_UI.md`) — the real
  `/matches` page (replacing `ComingSoonPage`; nav tab was already wired to it), fully de-mocking
  `UpcomingMatches`: list (caller's standalone sessions + every group they belong to's sessions —
  no batch/discovery endpoint exists, a flagged backend gap), sport filter, create (standalone or
  for a group the caller owns/admins, via `LocationPicker`), detail dialog with join/leave and
  creator/owner/admin-gated cancel. Fixed a real integration bug found while wiring this up:
  `useLocationPickerData`'s returned field names never matched `LocationPickerProps`' expected
  names (CLIENT-LOC-1 shipped with no page consuming it, so nothing caught the mismatch).
- Deferred: full Calling System (Session Calling/Game Calling posts, slot-filling),
  geo-proximity/nearby search, Vendor/Facility claiming, `Location` editing, in-app routing,
  `TOURNAMENT`/`TRAINING` session types (enum reserved only), capacity/waitlist, session edit UI
  (hook exists, no UI), wiring group recurrence config into the Groups page Settings tab.
- **`LOC-2` (`DONE`, 2026-08-02, `modules/location/docs/MVP/LOC-2_FAVORITE_LOCATIONS.md`)**
  — favorite/unfavorite a `Location` + list favorites by sport (`user_favorite_locations` join
  table, no `sportId` column — always resolved via a join to `Location.sportId`). Favoriting
  requires an active `UserSportProfile` for the location's sport (`hasProfileForSport`, the same
  gate `createGroup` uses). Found and fixed a real pre-existing bug while verifying against a live
  server: a missing required `@RequestParam` (e.g. `sportId`) fell through to the generic 500
  handler instead of 400 — `GlobalExceptionHandler` had no `MissingServletRequestParameterException`
  mapping; added one, which also fixes the same latent bug on `GET /api/locations/search`. Client
  follow-up (favorites dropdown in `CreateSessionModal`, favorite-heart toggle in `LocationPicker`)
  not filed yet.
- **`SESSION-4` (`DONE`, 2026-08-02, `modules/session/docs/MVP/SESSION-4_STANDALONE_DISCOVERY.md`)**
  — `GET /api/sessions/discover`: standalone, `SCHEDULED` sessions the caller can browse and join,
  gated to sports the caller holds an active `UserSportProfile` for (via `getUserProfiles`, not
  the non-active-filtered `hasProfileForSport`), excluding sessions the caller created or
  currently has joined. Bundles **`SESSION-7`** (`sport_id`/`status`/`scheduled_start` partial
  index, its shape deliberately deferred until this query existed) in the same migration, which
  also promotes `sessions.sport_id` to `NOT NULL` — an invariant `createSession` already enforced
  at the app layer since SESSION-1. Also adds `GET /api/sessions/joined` (required `status` param,
  spans both session types) for a not-yet-built matches page's other two sections. Client
  follow-up (discover UI, matches page) not filed yet.
- **`SESSION-5` (`DONE`, 2026-08-02, `modules/session/docs/MVP/SESSION-5_CAPACITY_AND_FEE.md`)** —
  `Session` gains `capacity` (informational only — `joinSession` never enforces it, no waitlist)
  and fee fields (`feeType` enum `FREE`/`SPLIT`/`FIXED`, `feeAmountVnd` required only when
  `FIXED`, cross-field-validated in `SessionServiceImpl`). Both mandatory on
  `CreateSessionRequest`, editable via `updateSession`. Existing rows and auto-generated
  `GROUP_RECURRING` sessions (no capacity/fee input) backfill to `capacity=9999`
  (sentinel = uncapped) / `feeType=FREE` via `@Builder.Default`. Client follow-up (capacity/fee
  display + `CreateSessionModal` inputs) not filed yet.
- **`SESSION-6` (`DONE`, 2026-08-02, `modules/session/docs/MVP/SESSION-6_JOIN_APPROVAL_AND_INVITES.md`)**
  — `ParticipantStatus` gains `REQUESTED` (self-initiated join, awaiting creator/owner-admin
  decision via new `POST /api/sessions/{id}/participants/{userId}/approve`|`reject`) and
  `INVITED` (pre-seeded from `CreateSessionRequest.inviteeIds`, resolved only by the invitee's
  own `joinSession` call, bypassing approval). `Session` gains `autoApprove` (existing sessions
  backfilled to `true` to preserve their instant-join behavior; new sessions default `false`).
  The session creator is now auto-added as a `JOINED` participant at creation for standalone
  sessions (not group-linked). Approval queue reuses `GET .../participants` with a `status`
  filter rather than a new route. No second table/reconciliation layer, unlike the group module's
  join-request+invitation precedent this ticket was scoped against — justified since only one
  table (`SessionParticipant`) can ever target a given (session, user) pair here. No
  notifications, matching that same precedent's own unbuilt scope. Client follow-up (invite
  search, auto-approve checkbox, approval queue UI) not filed yet.
- **`CLIENT-SESSION-2` (`DONE`, 2026-08-03,
  `client/docs/MVP/CLIENT-SESSION-2_RAIL_CTAS_AND_CREATE_REDESIGN.md`)** — `CreateSessionModal`
  redesign: standalone-only (mode toggle removed), widened `max-w-2xl`, sport pre-selected from
  context, 4 rows (Sport/Title 2:8; Location/Location-note 7:3, selected name + button on one
  line; Starts-at/Duration 7:3; Description alone), collapsible sections styled after the Friends
  rail's own section headers. New `SessionStartTimePicker` — three independent native `<select>`s
  (Date/Hour/Minute) defaulting to Today/one-hour-from-now/:00, **not** a Radix Popover wheel:
  nesting Radix floating UI (Popover, DropdownMenu) inside this modal's own Dialog caused two
  separate confirmed-live bugs (a stuck pointer-events lock on outside-click; a DropdownMenu that
  silently never opened), so both the wheel and a favorites-dropdown location shell were reverted
  to plain primitives with no portal/dismissable-layer involved. "Create session" is always
  clickable; submitting while invalid shows per-field errors instead of disabling the button.
  Split into 4 backend-dependent follow-ups (capacity/fee, invite/auto-approve, favorites,
  discover — all backend-`DONE`, all client-`TODO`): CLIENT-SESSION-3/4/5/6. The rail CTAs
  (`UpcomingMatches` empty-state buttons + create-session hook extraction across pages), originally
  also in scope, split out as CLIENT-SESSION-7 (`TODO`) instead — not started this session.
- **`CLIENT-SESSION-3` (`DONE`, 2026-08-03,
  `client/docs/MVP/CLIENT-SESSION-3_CAPACITY_AND_FEE.md`)** — capacity + fee/pricing fields added to
  `CreateSessionModal` (SESSION-5's `capacity`/`feeType`/`feeAmountVnd`) and to the 3 read-side
  displays (`SessionListCard`, `UpcomingMatches`, `SessionDetailModal`). Capacity input is split
  into "Taken slot" (the creator + whoever's already with them, defaults to 1 when blank since the
  creator always auto-joins) + "Open slot" (required), summed into the single backend `capacity`
  field at submit time, with a live `"{taken}/{capacity} slots"` summary shown under the two inputs.
  Fee is a checkbox each for Free/Split cost plus a label+number-input for Fixed amount (not a
  button/select group) — typing into the amount field is what selects `FIXED`. The Fixed-amount
  field formats a thousand-space separator while typing (`"50 000"`), and every numeric field in
  the form (Duration, Taken/Open slot, Fixed amount) rejects non-digit keystrokes and pastes at the
  DOM event level, not just via `type="number"`. Read-side displays hide the capacity denominator
  for the backend's `9999` "uncapped" sentinel. `SessionListCard`'s session-type/group-name row was
  also removed (user decision) — `SessionDetailModal`'s own "Standalone"/"Group session" badge is
  untouched. Known consequence, not separately ticketed (user decision): the new `UpcomingMatches`
  text shifts Home Feed's visual-regression baselines, same class of drift HF-13..HF-19 each
  tracked — regen needs the same manual GitHub Actions dispatch those tickets used.
- **`CLIENT-SESSION-4` (`DONE`, 2026-08-04,
  `client/docs/MVP/CLIENT-SESSION-4_INVITE_APPROVAL.md`)** — `CreateSessionModal` gains "Invite your
  friend" (client-side fullname filter over `useFriends()`, 3+ characters, dismissible badges,
  feeding `inviteeIds`) and "Auto approve join request" (unchecked by default, inline warning on
  check, feeding `autoApprove`) — both plain conditional `<div>`s, not a Popover/DropdownMenu
  (same nested-Dialog focus-trap conflict CLIENT-SESSION-2 already hit twice). `SessionDetailModal`
  gains a "Waiting for approval" section (creator/owner-admin only, hidden when empty or once the
  session is no longer SCHEDULED/ONGOING) listing `REQUESTED` participants with
  Approve/inline-reject-reason actions, wired to SESSION-6's `?status=REQUESTED` +
  approve/reject endpoints. E2E fixture correction found during verification: the 3 pre-existing
  session fixtures needed `autoApprove: true` (matching SESSION-6's real backfill of pre-existing
  rows), not `false` — the join/leave e2e step broke until this was fixed.
- **`CLIENT-SESSION-5` (`DONE`, 2026-08-04,
  `client/docs/MVP/CLIENT-SESSION-5_FAVORITE_LOCATIONS.md`)** — favorite-toggle heart on
  `LocationPicker`'s search results + a real `DropdownMenu` favorites list replacing
  `CreateSessionModal`'s plain "Choose location" button (LOC-2). CLIENT-SESSION-2 had reverted an
  earlier DropdownMenu attempt after it appeared to "never open" live; this ticket found the real
  cause via a live investigation harness — `DropdownMenu`'s default `modal={true}` calls the same
  `hideOthers()`/`aria-hidden` mechanism the outer `Dialog` uses, and since the menu's portal is a
  DOM sibling of the Dialog's (not a descendant), opening it aria-hid the *entire parent Dialog*.
  Fixed with `modal={false}` on the nested menu, confirmed via a real browser interaction test
  (open/select/reopen/Escape/outside-click all verified). Also found and fixed two real bugs along
  the way: `shared/ui/button.tsx`'s `Button` was missing `React.forwardRef` (broke `asChild`
  ref composition app-wide, not just here), and an MSW route-ordering collision where
  `GET /api/locations/:locationId` was intercepting `GET /api/locations/favorites` before it
  (caused a permanently-stuck "Loading…" in e2e, masked by TanStack Query's retry backoff).
- **`CLIENT-SESSION-6` (`DONE`, 2026-08-05,
  `client/docs/MVP/CLIENT-SESSION-6_STANDALONE_DISCOVERY.md`)** — `/matches` rebuilt into two panels: a
  **Discover** grid (`GET /sessions/discover`, sport-filtered, client-side search) and a collapsible,
  calendar-day-grouped **"My sessions"** panel (created/managed/joined, any status). Layout built
  from a user-provided design export, not the backlog's original "modal or dedicated view, TBD".
  Backend delta: `GET /api/sessions/joined`'s `status` param is now optional (omitted returns every
  status in one page) — added so "My sessions" needs one query instead of a 4-call fan-out per
  `SessionStatus`; fully backward compatible.
  - **`CLIENT-SESSION-20` (`DONE`, 2026-09-09,
    `client/docs/MVP/CLIENT-SESSION-20_MY_SESSIONS_STATUS_ZONES.md`)** — revises the "My sessions"
    ordering: `groupSessionsByDate` now splits by **status** instead of date. Active
    (`SCHEDULED`+`ONGOING`) date-grouped ascending on top; history (`COMPLETED`+`CANCELLED`)
    date-grouped descending below (within-day: active asc, history desc). The same calendar day can
    now appear in **both** zones (e.g. a "Today" group for live/upcoming sessions above another
    "Today" group for completed ones); no divider. `SessionDateGroup` gains `zone`; `dateKey` is now
    `${zone}:${yyyy-MM-dd}` (opaque collapse-state identity, needed distinct per zone).
    `SessionDateGroup.tsx`'s props narrowed to `Pick<…,'dateKey'|'dateLabel'|'sessions'>` (never
    used `zone`); no `MatchesPage` change. Filed + built from a live-env observation — a completed
    10:00 session was sitting above a live 11:00 one on "Today". `groupSessionsByDate.test.ts`
    rewritten for the status-zone model; `useMatchesPageData.test.tsx` updated.
- **`CLIENT-SESSION-7` (`DONE`, 2026-08-06,
  `client/docs/MVP/CLIENT-SESSION-7_RAIL_CTAS_AND_HOOK_EXTRACTION.md`)** — `UpcomingMatches`'s empty
  state gains "Create a match"/"Join a match" CTAs on Home Feed/Groups/Friends. Scope grew at
  pickup (user decision): "Join a match" opens a new `SessionDiscoverModal` (reusing a
  `SessionDiscoverPanel` extracted out of `MatchesPage`) rather than just navigating to `/matches`
  as originally specced. `useCreateSessionModalData` (extracted out of `useMatchesPageData`) and
  the new `useDiscoverModalData` are each a self-contained hook shared by all four pages, so there's
  exactly one create-session and one Discover implementation, not four diverging copies.
  `FriendsPage` gained `ModalAnchorProvider` (anchored to its own hidden `<h1>`, no pill row to use
  instead) — the only rail-hosting page that didn't have one yet.
- **Session comments (`/vision` session held 2026-08-07,
  `documentation/md/vision/SESSION_COMMENTS_VISION.md`)** — a participant discussion thread below
  the session details in `SessionDetailModal`, reusing Post's comment shape (one-level nesting,
  likes) as a new domain-scoped `SessionComment` entity (not a reuse of `post-impl`'s `Comment`
  table). Gated to `JOINED`/`REQUESTED`/`INVITED` participants, participants-only read, refetch-based
  (no live updates), applies to both standalone and group-linked sessions. Filed as **SESSION-10**
  (`modules/session/docs/BACKLOG_MVP.md`, `TODO`) and **CLIENT-SESSION-8**
  (`client/docs/BACKLOG_MVP.md`, `TODO`, depends on SESSION-10). Open questions (not resolved):
  new-comment notifications, success metric.
- **MVP sport restriction (filed 2026-08-07)** — user decision to launch with only Badminton +
  Pickleball active; all other seeded sports deactivated. Filed as **A6**
  (`modules/sport/sport-impl/docs/BACKLOG_MVP.md`, `DONE`) — data migration + a real gap found in
  `createProfile()` (checked sport exists but not that it's active) — and **SPORT-3**
  (`client/docs/BACKLOG_MVP.md`, `DONE` 2026-08-07,
  `client/docs/MVP/SPORT-3_SPORT_CATALOG_REAL_FETCH.md`).
- **SPORT-3 (2026-08-07):** the client's sport catalog (`SPORT_PROFILE_CONFIG`/`ALL_SPORT_KEYS`/
  `SPORT_ID_BY_KEY`) was a hardcoded football/basketball/tennis config that never actually called
  `GET /api/sports`. Resolved the open design question left at filing (`SportKey` union vs. derived
  `string`) in favor of **`SportKey = string`, no compile-time closed set** — the id↔key map is now
  derived from the live catalog at runtime instead of hand-copied off a migration file. New
  `useSportCatalog()` hook + `sportCatalogStore` (a plain, non-hook-readable Zustand store —
  needed because `groupsPageStore.ts`'s `selectGroup` action resolves a sport synchronously and
  can't call a hook); every production call site of the old static config migrated (full scope,
  user decision, not split into a follow-up). **Found and fixed mid-implementation:** a real race —
  `sportKeyForId`/`sportIdForKey` read the catalog store via a plain non-reactive snapshot, so any
  page mounting before `AppShell`'s catalog fetch resolved would silently map every sport profile to
  nothing, with no re-render ever correcting it. Fixed by gating `AppShell`'s `<Outlet />` behind
  the catalog's `isLoading` and syncing the store synchronously in the render body (not a
  `useEffect`). **Also reshaped the entire MSW/e2e fixture graph** (`e2e/mocks/fixtures.ts`,
  `paginatedFeedFixture.ts`, 10 spec files, `client/docs/E2E_OVERVIEW.md`) from the old
  football/basketball/tennis universe to the real 2-sport one — user decision, made after the true
  cost (not just "10 files, minor tweaks") was surfaced explicitly; the old "user at the 3-sport
  cap" fixture is no longer representable at all with only 2 real sports. `pnpm test`
  (793/793), `pnpm e2e` (49/49), typecheck, and lint all green; visual baselines regenerated
  locally — Linux-rendered CI baselines still need the usual post-merge `update-baselines` dispatch
  (same HF-13..HF-19 precedent).
- **SESSION-9 (`DONE`, 2026-08-08,
  `modules/session/docs/MVP/SESSION-9_CALLER_PARTICIPATION_STATUS.md`)** — scope re-clarified at pickup:
  beyond the original "expose caller's status via `getSessionParticipants`" text, the user confirmed
  the caller's status needs to drive real Accept/**Decline**/**Cancel** actions (not just a disabled
  "waiting" state), on both the session card and `SessionDetailModal`. Design pivoted accordingly:
  `SessionResponse.callerParticipation` (batch-resolved, every session endpoint) instead of wrapping
  `getSessionParticipants` — which has real shipped client consumers that would have broken.
  `leaveSession` widened to accept `INVITED`/`REQUESTED` (not just `JOINED`), doubling as
  decline/cancel via the existing `DELETE /sessions/{id}/leave` — no new endpoint.
  `getSessionParticipants` itself ships unchanged. Live-verified against a running backend +
  Postgres (not just Spock): null/JOINED/INVITED→decline/REQUESTED→cancel all confirmed via curl.
  Client follow-up filed as **CLIENT-SESSION-9** (`client/docs/BACKLOG_MVP.md`, `TODO`).
- **SESSION-10 (`DONE`, 2026-08-12,
  `modules/session/docs/MVP/SESSION-10_SESSION_POST_COMMENTS.md`)** — session comments, but not as
  originally specced: instead of a new domain-scoped `SessionComment`/`SessionCommentLike` entity
  pair, every `Session` now gets a companion `Post` (`PostType.SESSION_POST`, post-impl's **A17**),
  created synchronously in the same transaction as the session, used purely as a comment-thread
  anchor. This reverses both `SESSION_COMMENTS_VISION.md` and the ADR §7 rejection of the same idea
  (both docs carry supersession notes) — see §2.11 above. Shipped in two passes: an **interim**
  design routed gating through `PostGate` calling into new `session-api` methods (bidirectional
  `-api` dependency, and the client called `post-impl`'s `/api/posts/{postId}/comments` directly
  via `SessionResponse.postId`) — this produced a real circular Spring bean dependency (`PostGate →
  SessionServiceImpl → PostServiceImpl → PostGate`), fixed with `@Lazy` on `SessionServiceImpl`'s
  `PostService` dependency, same fix `GroupServiceImpl` already uses for its own `group-impl ↔
  post-impl` cycle. The user then asked for a **one-way** dependency instead: `post-impl` now
  carries **zero** dependency on `session-api` — `PostGate.isAvailable` makes `SESSION_POST`
  unconditionally unavailable via `/api/posts/**` for every caller. `post-api`'s `CommentService`
  gained four bypass methods (`createSessionComment` etc., skipping `PostGate`, same shape as B9's
  `createSystemPost`); `session-impl` finally implements the standalone `SessionGate implements
  ResourceGate<Session>` the ADR originally specced, and new `session-api` endpoints
  (`GET/POST /api/sessions/{sessionId}/comments`, `.../comments/{commentId}/like`) are the client's
  only path to a session's comments. `session-api` gained a new `post-api` dependency (to reference
  `CommentResponse`/`CreateCommentRequest`, same precedent as `group-api`). With the bidirectional
  edge gone, so is the circular bean — `SessionServiceImpl` reverted to plain
  `@RequiredArgsConstructor`. The interim version of `SessionPostAccessGateIntegrationTest` (real
  MockMvc + Spring wiring + H2) is what caught the bean cycle before Spock (mocked collaborators)
  could have; it was rewritten for the final design. `V050`/`V051` migrations unchanged across both
  passes; `V051` truncates `sessions`/`session_participants` (no dev data worth a backfill) to add
  `sessions.post_id NOT NULL UNIQUE`. **Post-ship IDOR fix (same day):** a user question ("should
  the bypass methods check post type too?") surfaced a sharper gap — `likeSessionComment`/
  `unlikeSessionComment` took a client-supplied `commentId` never cross-checked against the
  session the caller was actually authorized for, so a participant of session A could like/unlike
  a comment belonging to session B's thread (or any other post's) by id alone. Fixed by adding a
  `postId` parameter `SessionServiceImpl` fills with its own resolved `session.getPostId()`
  (never client-supplied) and `CommentServiceImpl` verifies against the comment's real parent post;
  `createSessionComment`/`getSessionPostComments` also gained a `postType == SESSION_POST` check.
  Two new IT tests reproduce the exact cross-session and cross-post-type scenarios. **Also same
  day:** new `POST/DELETE /api/sessions/{sessionId}/like` (same bypass shape as comments, applied
  to the `SESSION_POST` anchor itself — `PostService.likeSessionPost`/`unlikeSessionPost`); and a
  `SessionController` auth-extraction cleanup — every endpoint now uses `@PreAuthorize
  ("hasRole('USER')")` + `Authentication authentication` + `SecurityUtils.extractUserId()`,
  uniformly (deliberately simpler than `PostController`'s own mixed A1 convention, which pairs
  `@AuthenticationPrincipal` with mutation/"MY OWN" endpoints and `Authentication`+`SecurityUtils`
  with "viewing a resource by id" ones) — `@PreAuthorize` and the extraction mechanism are
  orthogonal (an AOP gate evaluated before the method runs vs. how the method reads the
  already-authenticated principal), so combining `@PreAuthorize` with `Authentication`+
  `SecurityUtils` instead of `@AuthenticationPrincipal` is a valid, deliberate choice, not a
  workaround.
- **SESSION-11 (`DONE`, 2026-08-10,
  `modules/session/docs/MVP/SESSION-11_DROP_CROSS_DOMAIN_FKS.md`):** dropped the 4 cross-domain
  DB-level FKs found in the 2026-08-10 sweep — `sessions_created_by_fkey`,
  `sessions_cancelled_by_fkey`, `sessions_location_id_fkey`, `session_participants_user_id_fkey`
  — via `V046__drop_session_tables_cross_domain_fks.sql`. Unlike A13/A6/A8/A15/B17, this one isn't
  a "predates the rule" story: `sessions`/`session_participants` (`V031`/`V032`) were both first
  committed 2026-07-30, nearly a month *after* the 2026-07-07 cross-domain-refs rule, and the same
  migration's `sessions.sport_id` already gets it right (plain `Long`, no FK) — `created_by`/
  `cancelled_by`/`location_id` were missed despite that. Schema-only; all four were already
  `NO ACTION` (no cascade to lose) and already plain `UUID`/`Long` fields at the JPA layer.
- **SESSION-12 (`DONE`, 2026-08-12,
  `modules/session/docs/MVP/SESSION-12_PARTIAL_SCHEDULED_STATUS_INDEX.md`):** added
  `idx_sessions_scheduled_status_only` — a partial index on `sessions(scheduled_start) WHERE
  status = 'SCHEDULED'` (`V052`) — targeting `SessionGenerationJob.startOngoingSessions`'s
  15-minute `findSessionsToStart` query. Sessions are never purged, so the existing unscoped
  `idx_sessions_status_scheduled_start` grows with the table's whole history; the new partial
  index tracks only the live/pending slice instead, kept alongside the old one (which still
  serves `findSessionsToComplete`'s `status IN (SCHEDULED, ONGOING)` query). Schema-only, no
  code changes; confirmed via `EXPLAIN` that the planner picks the new index.
- **LOC-3 (`DONE`, 2026-08-10,
  `modules/location/docs/MVP/LOC-3_DROP_LOCATION_CROSS_DOMAIN_FKS.md`):** dropped the 2
  cross-domain DB-level FKs found in the 2026-08-10 sweep — `locations_created_by_fkey`,
  `user_favorite_locations_user_id_fkey` — via `V045__drop_location_tables_cross_domain_fks.sql`.
  Same "not predates the rule" finding as SESSION-11 — `locations.created_by` (`V030`,
  2026-07-30) and `user_favorite_locations.user_id` (`V038`, LOC-2, 2026-08-02) both post-date the
  rule, both missed despite `locations.sport_id` (same file as `created_by`) getting it right.
  Schema-only; confirmed no code path relies on `ON DELETE CASCADE` (same
  `UserServiceImpl.deleteUser` soft-delete finding as auth's A6).
- **Sweep also found 4 orphaned tables with zero owning code** (no entity/repository/service/
  controller anywhere in the repo, confirmed by grep): `notifications`, `social_accounts`,
  `user_blocks`, `user_sessions` (all from the initial `V001`/`V002`/`V005` migrations), plus
  `post_reports` (`V005`, noted on `post-impl`'s A15 instead). Not ticketed against any domain —
  no module actually implements them, so there's no owning backlog to file a fix-the-schema ticket
  against; flagged here in case someone wants to scope either "build the feature" or "drop the dead
  table" later, same "leftover placeholder, leave it alone" status as `sport-impl`'s `FacilityType`.
- **MVP backlog (session module):** as of 2026-08-19, 19 of 21 tickets `DONE`; `TODO` remain
  SESSION-8 and SESSION-21.
- **CLIENT-SESSION-8 (`DONE`, 2026-08-12,
  `client/docs/MVP/CLIENT-SESSION-8_SESSION_COMMENTS.md`):** an inline "Discussion" section in
  `SessionDetailModal` (list + post + delete-own-comment, one-level reply nesting, per-comment
  likes — reuses `CommentItem`, now with `onHashtagClick` made optional since session comments
  render as plain text). Rendered inline, not a second nested Dialog (this codebase's
  `SessionDetailModal` is already one, and stacking two broke earlier `CreateSessionModal`
  attempts) — unlike Post's own `CommentSection`. Visibility gate is the backend's real 403, not a
  client-side approximation: the client has no `callerParticipation` yet (CLIENT-SESSION-9,
  `TODO`), so `useSessionCommentsData` always attempts the fetch and hides the section entirely on
  a 403 rather than showing an error. Wired through the two hooks that actually assemble
  `SessionDetailModal`'s props (`useMatchesPageData`, `useDiscoverModalData` — shared by
  Home Feed/Groups/Friends). Found and fixed a real pre-existing test-hygiene gap along the way:
  `MatchesPage.test.tsx`'s `afterEach` reset the auth store's `user` to `null` without an explicit
  `cleanup()` first (Vitest runs `afterEach` hooks inside-out), harmless until this ticket's
  `currentUser` prop started dereferencing `user` — fixed with the same explicit `cleanup()`
  `HomeFeedPage.test.tsx`/`FriendsPage.test.tsx` already had. **Same-day delta:** also added the
  "like the session" heart button (originally out of scope) at direct user request — found a real
  backend gap first (`SessionResponse` had no `likeCount`/`isLikedByCurrentUser`; SESSION-10's
  like endpoints were write-only with no way to read state back), filed and shipped as backend
  ticket **SESSION-13** (`modules/session/docs/BACKLOG_MVP.md`, `DONE`) before building the
  client button against it.
- **SESSION-13 (`DONE`, 2026-08-12,
  `modules/session/docs/BACKLOG_MVP.md` § SESSION-13):** `PostService.getSessionPostLikeInfo`
  (new cross-domain batch method, `post-api`/`post-impl`) + `SessionResponse.likeCount`/
  `isLikedByCurrentUser` (`session-api`), batch-resolved in `SessionServiceImpl.mapToResponses`
  alongside the existing creator/sport/location/participant-count batch resolution — same no-N+1
  discipline applied across the `session-impl` ↔ `post-impl` boundary. Uses a real batch DB query
  rather than the per-post Redis-cache pattern regular posts use for likeCount — that cache was
  never populated for `SESSION_POST` likes in the first place, since nothing ever called
  `getCount` on that path. Filed and shipped mid-pickup on CLIENT-SESSION-8, the client ticket
  that needed it.
- **CLIENT-SESSION-9 (`DONE`, 2026-08-13,
  `client/docs/MVP/CLIENT-SESSION-9_PARTICIPATION_ACTION.md`):** the session card
  (`SessionListCard`/`UpcomingMatches`) and `SessionDetailModal` now derive their
  Join/Accept/Decline/Cancel/Leave action from `SessionResponse.callerParticipation` (SESSION-9)
  instead of the modal's old `participants`-array lookup. Card gets one new sibling button next to
  "View details" (Accept-only for INVITED — Decline stays modal-only, user decision); shared
  derivation logic lives in `shared/lib/sessionParticipation.ts`. E2E updated but could not be run
  live in this sandbox (pre-existing environment limitation, confirmed via an unmodified spec
  failing identically) — full unit/component suite (822 tests), `tsc`, and `lint` all green.
  **Same-day follow-up:** the Upcoming rail's "View details" (Home Feed/Groups/Friends) used to
  navigate to `/matches?session={id}`, switching the user away from whatever page they were on —
  now opens `SessionDetailModal` in place instead, reusing each page's existing
  `discoverModalData.onViewDetails` (view + Join/Leave only, no Cancel/approval queue, by user
  decision — full manager parity stays reachable only via the Matches page).
  **Same-day bug fix (user-reported):** adding a sport profile from inside the zero-profile
  "add a sport first" gate (SessionDiscoverModal/CreateSessionModal/rail) left the Discover
  session list showing 0 results — `GET /sessions/discover` is gated server-side to the caller's
  active sport profiles, and `useAddSportProfile` never invalidated that cached (empty) query
  after adding one, only the profiles query itself. Fixed by also invalidating every
  `sessionKeys.discover(*)` entry on settle.
  **Same-day delta (user-reported, reverses the "view + Join/Leave only" scope choice above):**
  the rail's in-place modal now has full manager parity with the Matches page (Cancel session +
  approval queue, when the caller manages that session) — extracted the whole `SessionDetailModal`
  data slice (real `canManage`, join/leave/cancel, approval queue, likes, comments) out of
  `useMatchesPageData` into a new shared `useSessionDetailModalData(sessionId)` hook, now used by
  both `useMatchesPageData` and `useDiscoverModalData` instead of the latter's old hardcoded
  `canManage: false`/inert cancel-approval stubs.
  **Same-day bug fix (found live via `home-feed-journey.spec.ts`):** any modal on a
  `ModalAnchorProvider` page (Home Feed/Groups/Friends), opened after the user scrolled the sport
  switcher/pill row out of the viewport, rendered entirely off-screen — `DialogContent`
  (`shared/ui/dialog.tsx`) trusted `useAnchorBottom`'s viewport-relative value unclamped, so a
  scrolled-off anchor produced a negative `position: fixed` `top`. Fixed by falling back to the
  existing centered layout whenever the anchor isn't currently within the viewport, reasoned
  through against 2 other options with the user first. New `shared/ui/dialog.test.tsx` (this
  component had no tests before); verified against the original failure end-to-end (full e2e
  suite, 49/49 passing).
- **CLIENT-SESSION-10 (`DONE`, 2026-08-14,
  `client/docs/MVP/CLIENT-SESSION-10_SESSION_MODAL_UX_UI_PASS.md`):** `SessionDetailModal` UX/UI pass —
  custom header with a sport chip, a capacity meter + collapsible "Players" section (renamed from
  "Participants") with avatar-stack/roster-chip views, the "waiting for approval" queue wrapped in
  a new amber card (first real use of the amber warning token), icons + a loading spinner on the
  Join/Accept/Decline/Cancel/Leave buttons, and the comment composer extracted into its own
  `SessionCommentComposer` component pinned in the dialog's footer. Modal-only by user decision —
  `SessionListCard`'s own layout/status-badge questions stay a follow-up. Full suite green
  (832 Vitest, 49 e2e via real Chromium, `tsc`/`lint` clean); Storybook not visually screenshotted
  (browser extension unavailable in this sandbox, same as prior tickets).
- **SPORT-4 (client-side `DONE`, 2026-08-15, `client/docs/MVP/SPORT-4_REAL_SPORT_ICONS.md`):** replaced
  the Tabler icon stand-ins (Badminton→tennis-ball, Pickleball→tournament-bracket) with the real
  backend-served `Sport.iconUrl` PNGs everywhere a sport badge renders (new shared `SportIcon`
  component, 8 call sites, `sportIcons.ts`'s lookup table deleted). Surfaced and fixed a real
  client/backend origin gap along the way: `iconUrl` is a server-relative path, and neither the Vite
  dev proxy nor the e2e mock server forwarded `/images/**` (only `/api` was proxied) — both fixed;
  production has the same gap for a different reason (S3/CloudFront client vs. EC2 backend, per
  INFRA-3), tracked as a delta on **INFRA-5** rather than solved here. Full suite green (837 Vitest,
  `tsc`/`lint` clean, Storybook builds); visual-regression baselines (18 affected) regenerated via
  the `update-baselines` CI dispatch and human-verified against the real render.
- **CLIENT-SESSION-11 (`DONE`, 2026-08-15,
  `client/docs/MVP/CLIENT-SESSION-11_SHARED_SESSION_CARD.md`):** de-duped `UpcomingMatches`' right-rail
  row and `SessionListCard` (Matches page) into one shared `SessionCard` component with a
  `compact`/`full` size variant — the two had been hand-kept-in-line since CLIENT-SESSION-10 rather
  than sharing an implementation, a real drift risk. Pure refactor, zero visual change: 838 Vitest
  passing, 49/49 e2e passing, visual-regression showed only Windows-vs-Linux font-rendering noise
  (confirmed via direct diff-image inspection — no baseline regen needed).
- **SESSION-14 (`DONE`, 2026-08-16,
  `modules/session/docs/MVP/SESSION-14_REDUCE_MAPTORESPONSES_ROUND_TRIPS.md`):** shipped narrower than
  originally scoped — only merge #1 (post-like count + caller-liked flag →
  `PostLikeRepository.countAndCallerLikedGroupedByPostIdIn`, one conditional-aggregation query
  replacing two) landed; merge #2 (participant JOINED-count + caller's row) was deliberately
  deferred at pickup, by user decision, given its payload tradeoff and bigger blast radius on
  `session-impl`'s core batch path — still `TODO`-shaped in the backlog entry, not filed as a new
  ticket. **Bundled addition (same pickup, user-requested):** `leaveSession` now rejects a
  standalone session's own creator (`BadRequestException`) — they're auto-`JOINED` at creation
  (`createSession`) but can't leave via this endpoint, only `cancelSession`. Scoped to standalone
  only; a group-linked session's creator isn't auto-joined and can still leave normally if they
  joined like any other member.
- **SESSION-15 (`DONE`, 2026-08-17,
  `modules/session/docs/MVP/SESSION-15_NOTIFICATION_OUTBOX_WIRING.md`):** notification outbox wiring —
  new `session_outbox_events` table (`V054`, C3's `OutboxEvent` shape) + 6 event types (`session.
  comment.created`, `session.join_request.created/approved/rejected`, `session.invitation.created`,
  and `session.participant.joined` — the last one a real gap the user caught mid-session, not in
  the original ticket text or `NOTIFICATION_USE_CASES.md`). Includes the full producer pipeline,
  not just row-writing: `SessionOutboxRelayJob` (`@Scheduled`) actually drains and publishes to a
  self-declared `sportconnect.events` topic exchange — SESSION-15 is the first ticket in the app to
  publish to RabbitMQ for real, chosen specifically so this could be live-verified against the real
  dev broker instead of waiting for NTF-2. Live-verified end-to-end via real HTTP calls (register
  users, create a session with an invitee, confirm the outbox row reached `SENT`; had the invitee
  join, confirmed exactly `session.participant.joined` fired). Found and fixed a real latent bug in
  `joinSession` along the way (`SessionParticipant.status`'s `@Builder.Default = JOINED` meant a
  brand-new participant's "previous status" silently read as `JOINED`, not absent) — caught by two
  failing tests before it shipped. Found and *documented but did not fix* a second, unrelated
  pre-existing bug in the same method (an already-`JOINED` caller re-invoking `joinSession` on a
  non-`autoApprove` session gets silently demoted to `REQUESTED`) — defensively guarded in the new
  outbox-firing code only, flagged for a separate ticket. Unblocks NTF-2.
- **SESSION-17 (`DONE`, 2026-08-17,
  `modules/session/docs/MVP/SESSION-17_OUTBOX_PENDING_PARTIAL_INDEX.md`):** found while walking through
  SESSION-15's sequence diagram — its own `idx_session_outbox_events_status_created` (`V054`) was a
  full composite index over every row regardless of status, but `SessionOutboxRelayJob.drain()`
  only ever queries `status = 'PENDING'`, and `SENT` rows are never archived. Replaced (`V056`) with
  a partial index scoped to `WHERE status = 'PENDING'`, same technique already established by
  `SESSION-12`/`B16`. Verified via `EXPLAIN` with `enable_seqscan` off, same as `B16`'s check.
- **CLIENT-NOTIF-1 (`DONE`, 2026-08-18, `client/docs/MVP/CLIENT-NOTIF-1_NOTIFICATION_BELL_DROPDOWN.md`):**
  the real bell + dropdown in `TopBar`, replacing NTF-3's bare badge placeholder — unread badge (live
  via NTF-3's STOMP subscription), a `Popover`-backed dropdown listing `GET /api/notifications`
  (paginated, fetched only once opened), click-to-mark-read + open the session's detail, and a
  client-side "Mark all read" fanning out one `PUT /{id}/read` per currently-loaded unread row (no
  bulk endpoint exists). **Surfaced and closed a real backend gap at pickup, filed and built as its
  own ticket (NTF-4) before any client code:** NTF-1 had deliberately shipped zero
  actor-name/entity-title enrichment on `NotificationResponse`, which would have made the dropdown
  unreadable — `notification-impl` now batch-resolves `actors`/`entityTitle` per page via
  `user-api`/`session-api`, no N+1. Mid-build correction: the first `NotificationBell` draft
  self-fetched its own data, caught against `client/CLAUDE.md`'s presentational/controlled
  convention and refactored into a shell-level `useNotificationBellData()` hook (owned by
  `AppShell`, same as `useSportCatalog`/`useNotificationLiveSocket`) feeding a fully prop-driven
  component. **Two post-ship corrections, same day, before merge:** (1) bold styling scoped to just
  the actor name(s)/`entityTitle` (`getNotificationText` now returns segments, not a string) plus a
  light-blue-bullet-and-black-text (unread) / gray-bullet-and-gray-text (read) treatment; (2)
  clicking a notification no longer navigates to `/matches?session={id}` — the user caught both the
  unwanted page switch and a real bug it had (`MatchesPage`'s `?session=` param is read once at
  mount, so navigating there again while already on `/matches` silently did nothing). Fixed by
  giving `AppShell` its own shell-level `SessionDetailModal` (reusing `useSessionDetailModalData`),
  opened via a plain callback with zero URL change, on whatever page the caller is on. Full suite
  green: `:server:test` (backend), 878 Vitest, `tsc`/lint clean, Storybook builds, 51/51 e2e
  (including a dedicated already-on-`/matches` regression case).
- **Backlog file structure convention (2026-08-18, `documentation/md/BACKLOG_STRUCTURE_CONVENTION.md`):**
  `client/docs/BACKLOG_MVP.md` had grown to ~3,260 lines (every ticket's full write-up inline),
  costing ~100K tokens — past the read-truncation cap — just to locate one ticket during a
  `/workon` pickup. Restructured (and documented as a repo-wide convention for any module's
  backlog) into a thin index — Open tickets in curated order, Done sorted by completion date
  descending — with full per-ticket detail moved into one file per ticket under
  `client/docs/MVP/<TICKET-ID>_<slug>.md` (no status in the filename — that would mean a rename on
  every status change and a third source of truth alongside the index row and the file's own
  `**Status:**` line). 74 tickets migrated, zero content loss, all cross-references repo-wide
  updated. **Known gap, flagged not fixed:** `.claude/commands/workon.md`'s Phase 6 still writes new
  ticket summaries to the old flat path — needs updating before `/workon` is relied on to keep a
  retrofitted module's backlog clean going forward.
- **Backlog file structure convention rolled out repo-wide (2026-08-18):** retrofitted the
  remaining 10 flat `BACKLOG_MVP.md` files onto the thin-index + per-ticket-file shape
  (`documentation/md/BACKLOG_STRUCTURE_CONVENTION.md`) — `services/chat`, `infra/documentation`,
  `modules/common`, `modules/location`, `modules/notification`, `modules/auth`,
  `modules/sport/sport-impl`, `modules/user/user-impl`, `modules/session`,
  `modules/social/post-impl`, `modules/social/group-impl` — done at the user's explicit request
  even for the three smallest backlogs (common/location/notification, 3-4 tickets each) that the
  convention's own "when to bother" guidance would otherwise have left flat. Built and reused a
  generic Node retrofit script rather than hand-editing: parses each flat file's Implementation
  Order table + per-ticket `###`/`##` sections, splits into Open/Done tables (Done sorted by
  completion date, best-effort-parsed per ticket) plus one file per ticket under a new `MVP/`
  subfolder, merging with any pre-existing standalone ticket doc (moved + backlog text appended
  under a `---`, not rewritten) or synthesizing a new file where none existed. Two content-loss
  bugs caught and fixed mid-run via dry-run verification before they touched real files: cross-cutting
  prose sitting between the table and the `## Tickets` heading (a "Dependencies" block, in
  auth/sport/infra/services-chat) was initially discarded silently; a ticket heading present in the
  file but deliberately absent from the Implementation Order table (`services/chat`'s CHAT-14, a
  "moved back to BACKLOG_V1.md" tombstone) was initially dropped instead of preserved as an
  untracked note. All 11 module/service backlogs now verify with zero missing/unlinked/duplicate
  links between each index and its `MVP/` folder. Fixed all 92 moved-file cross-references
  repo-wide (PROGRESS.md, session logs, other backlogs, source comments, a Java integration test,
  `server/src/test/resources/schema.sql`) via literal path substitution, confirmed zero stale refs
  remain by a full-repo grep. Left one pre-existing, unrelated stray file untouched:
  `modules/social/post-impl/docs/B3_THREE_POST_TYPES.md` — its content matches `group-impl`'s B3
  ticket, not `post-impl`'s own (coincidentally reused) B3 id, so it was never referenced by
  `post-impl`'s Implementation Order table in the first place; not this task's to resolve.
- **A7 (`DONE`, 2026-08-20,
  `modules/sport/sport-impl/docs/MVP/A7_ENFORCE_ISACTIVE_ON_SPORT_TAGGED_CREATE_PATHS_IN.md`):** filed
  as a three-line business-rule fix (reject a deactivated `sportId` on the group/location/session
  create paths); grew, on the user's direction, into the sport module's read/write policy being
  rewritten. **The bug the ticket itself got wrong:** it described
  `UserSportProfileService.hasProfileForSport` as "existence-only... by design", but the `sport-api`
  Javadoc, `LocationServiceImpl.favoriteLocation`'s error string, and `LocationService`'s Javadoc all
  described it as an *active-profile* check — three docs contradicting a one-line
  `existsByUserIdAndSportId` that checked neither the profile's nor the sport's `isActive`. Live
  consequence: `deleteProfile` only soft-deletes, so a user who deleted their Badminton profile kept
  every permission it granted (creating groups, favouriting locations) indefinitely. Renamed
  `hasActiveProfileForActiveSport` — the name stating both conditions is the fix for *why* it went
  unnoticed. Beyond that: a deactivated sport is now indistinguishable from a missing one
  (`getSportById` → **`requireActiveSportById`**, active-only, `ResourceNotFoundException`/404 rather
  than a 400 about a sport `GET /api/sports` never offered); `SportLookupCache` loads only active
  sports so hiding is the default rather than each caller's job, with the admin "includes inactive"
  listing bypassing the cache entirely (asserted by test) and `updateSport`/`deleteSport` already
  going straight to the repository, so reactivation still works; profiles under a deactivated sport
  are omitted from `getUserProfiles` and 404 individually instead of rendering a `"Unknown"` sport
  name; the max-3-profiles cap was removed (which invalidates A4's recorded "never a real N+1 risk
  because bounded to ≤3" reasoning — corrected in place, the batching is now load-bearing); and
  re-adding a deleted profile **reactivates the existing row** rather than being rejected —
  `(user_id, sport_id)` is `UNIQUE`, so the soft-deleted row both blocked a fresh insert and
  satisfied the old duplicate check, making `deleteProfile` a one-way door in both directions. Also
  moved every sport lookup in `UserSportProfileServiceImpl` off `sportRepository` onto the
  cache-backed `SportService` (A4/A5 had done this for `getUserProfiles` only), dropping the
  `SportRepository` dependency from that class. Corrected the ticket's session-gating instruction:
  it said to check "the request-supplied-`sportId` branch", but the group branch also honours
  `request.getSportId()` when present, so gating on `sessionType` would have let a caller-supplied
  inactive sport through — gated on `request.getSportId() != null` instead. **Deliberately not
  done:** caller `isActive` (all three endpoints still accept a deactivated caller — inherited U12
  gap, user's explicit call), and hiding groups/sessions/locations tagged with a deactivated sport
  from their own list endpoints (a bigger cross-domain product decision; raised, left unfiled).
  Verification: full `./gradlew test` green, plus a new 5-case
  `SportActiveGateIntegrationTest` through real MockMvc/beans/H2 — it exists because mocks cannot
  prove the two things that actually broke (that the active-scoped query really excludes a
  soft-deleted row, and that reactivation avoids the `UNIQUE` violation), and it required adding
  `user_sport_profiles`/`group_types`/`group_settings` to the hand-maintained H2 mirror. A late
  user review caught one more instance of the same root cause: `getProfileById`,
  `getUserProfileForSport` and `updateProfile` used unfiltered finders, so a soft-deleted profile
  `getUserProfiles` omits was still individually fetchable and editable — all three are now
  active-scoped, while `deleteProfile` and the reactivation lookup deliberately keep the
  unfiltered finders because they need to see the deleted row. That review also flagged that the
  sport check in those getters *read* as a name lookup despite being a real gate; both call sites
  now say so, with a test asserting the gate fires. The same misreading recurring twice was itself
  the signal that drove the final renames — `getSportById` → `requireActiveSportById` (a `get` that
  throws hides its enforcement at the call site) and `getSportsByIds` → `getActiveSportsByIds` (whose
  Javadoc managed to be wrong in *both* directions inside this one ticket, which is exactly why the
  contract now lives in the name). A second review pass found the sharper version of
  the same thing in `updateProfile`: its sport gate sat *after* `save()`, so a profile under a
  deactivated sport had every field mutated and saved before the throw, with only `@Transactional`
  rollback preventing a persist — correct by accident, and one refactor away from a real
  write-then-fail. Hoisted above every mutation, with a test pinning the ordering.
- **A12 (`DONE`, 2026-08-24,
  `modules/sport/sport-impl/docs/MVP/A12_SCHEMA_V2_DEFINITION_TYPES.md`):** schema v2 core — a
  sport-local `definitions` registry plus `DEFINITION`/`DEFINITION_LIST` type kinds, so an attribute
  value can be a record (or a list of records) instead of only a string/enum/list. Five DTO changes
  in `sport-api`, a three-pass registry validator addition to `SportAttributeSchemaValidator`, a
  record-cascade addition to the shared `SportAttributeValues`
  (`isValidRecord`/`filterScalarOrRecord`), and `DEFINITION_LIST`-aware dispatch in
  `ProfileAttributeFilter`. **No migration, no entity change** — `objectMapper.convertValue` already
  round-trips the whole DTO tree through `Sport.attributesSchema`'s untyped `Map`. **No cycle
  detection was written**, per the design doc's own instruction: the depth-2 rule (a definition
  referenced by another definition's field may hold only primitive fields) makes a cycle a direct
  contradiction caught by one pass, no traversal needed — proven by dedicated self-reference and
  two-node-cycle specs. **A design bug caught before any code shipped:** routing a nested
  `DEFINITION` field through a boolean-only validity check (mirroring the primitive types) would have
  stored the *raw* nested record on success rather than its *filtered* survivors, silently keeping
  junk fields the record-level "drop undeclared keys" rule was supposed to remove — fixed by having
  the shared dispatcher return the filtered value, not a boolean. **`version` was added, then removed
  entirely, same session.** A12's own ticket text initially omitted a rule item 10 already stated (a
  document using any v2 feature must declare `version: 2`) — caught mid-implementation and added. Then
  removed outright on review: nothing anywhere reads `version` to decide anything, so the gate rejected
  otherwise-valid documents over a labeling mismatch with zero behavioral effect, and there is no
  concrete plan to version the schema syntax — speculative machinery for a need that doesn't exist,
  against this codebase's own "don't design for hypothetical future requirements" rule. Deleted the
  DTO field, the gate, its three specs, and every `.version(...)`/raw `version:` fixture across five
  spec files — including two **pre-existing A9-era specs**
  (`UserSportProfileServiceImplSpec`, `SportServiceImplSpec`) found only by a repo-wide grep after the
  obviously-related files were already fixed. **A real asymmetry surfaced while doing this, checked
  live rather than assumed:** the stored-document read path (`objectMapper.convertValue`) has
  `FAIL_ON_UNKNOWN_PROPERTIES` on and threw for a stray `version` key in a fixture, but the `PUT`
  endpoint's `@RequestBody` binding is a different, lenient code path — verified against a running
  server, a `PUT` of the client's already-shipped `ADMIN-2` empty-prefill literal
  (`{"version":1,"groups":[]}`) still returns 200 with the field silently dropped, so that shipped
  client is unaffected. Verification: `SportAttributeSchemaValidatorSpec` **50 cases** (peaked at 53
  with the version-gate trio, net −3), `ProfileAttributeFilterSpec` +13, two new
  `SportAttributeSchemaIntegrationTest` cases (v2 round trip + atomic rejection of an unresolved
  `definitionRef`) — no new authorization boundary, so no new IT class. `:server:test` **118/118, 0
  failures**, re-run after the removal. Live-verified against a running server and real Postgres
  **twice** — once for the v2 core (registered a real admin, `PUT` a real v2 document, confirmed it in
  `jsonb_pretty(attributes_schema)`, proved atomic rejection, created a real profile exercising every
  branch of the cascade at once, output matched the specs exactly) and again after the `version`
  removal to prove the client-compatibility claim above. All test data removed afterward both times.
  **A third addition, same session: a default 10-item cap** (`SportAttributeValues.MAX_LIST_ITEMS`)
  on every `LIST`/`DEFINITION_LIST` value — a hardcoded default, not a new admin-configurable schema
  field, same YAGNI call as everything else deferred in this ticket; there is no real profile anywhere
  near the 4KB cap this protects (§13.2 measured 17.5% at a realistic maximum), so it bounds unbounded
  growth in principle, not a live size problem. Over the cap invalidates the **whole value**, gated on
  the **submitted** count rather than the surviving count — checking after per-element filtering would
  let a flood of malformed elements slip past the cap as long as few enough happened to be valid, which
  a dedicated 100-junk-elements Spock case proves does not happen. Also bounds an admin's `defaultValue`
  on a `LIST` attribute for free, via the shared `isValid`. Third live verification, on the same
  restarted server: a 500 on a schema `PUT` turned out to be a stale-classloader artifact from repeated
  recompiles against a JVM running since before several rebuilds, not a defect — resolved by a clean
  restart; then live-proved the exact boundary against a real profile (10 rackets kept in full; 11
  submitted as an update dropped the whole write, with the **original** 10 surviving completely
  unchanged, confirming A3's merge-keeps-prior-value semantics under this new cap). `sport-impl`
  **155/155**, `:server:test` unchanged at 118/118 (no new authorization boundary). **Client tickets
  updated in place** (still pre-merge) rather than filed separately: `SPORT-2` and `SPORT-6` both now
  require mirroring `10` as a hardcoded constant and blocking further additions client-side — same
  strict-client/lenient-server split as `isRequired`, higher-stakes here since an over-cap write drops
  the *entire* value, including edits to items that were individually fine.
- **Sport attribute schema v2 design (2026-08-24,
  `documentation/md/SPORT_ATTRIBUTE_SCHEMA_V2_DESIGN.md`; tickets A12–A16 backend, SPORT-2 rescoped
  + SPORT-6 client):** A9's format could not express a hand-written Badminton schema the user
  drafted — a shoe with a name *and* a size, several rackets each structured, bilingual labels, and
  "link this racket to a known item if we have one". v2 adds exactly one new **kind**: a
  **definition** (a named record shape declared once in a sport-local `definitions` registry and
  referenced by name), in two flavours — `DEFINITION` and `DEFINITION_LIST`. **The central invariant
  survives**: attribute keys stay unique per sport and `UserSportProfile.attributes` stays a *flat*
  `Map<String, Object>` — only the *value* under a key gains structure, and values were always
  untyped, so A3's entity, V025, the 4KB cap and merge-by-top-level-key are untouched, and **no
  migration is needed at all**. Four decisions carry the design: (1) the type reference is a
  **field** (`type: "DEFINITION"` + `definitionRef`), never a sigil syntax like `"#Shoe"`, so `type`
  stays a Jackson-deserializable closed enum and both the validator's and the renderer's `switch`
  stay exhaustive — v1 §2.3's trust boundary intact; (2) **`LIST` is not overloaded** — it means
  multi-select over `options` and keeps its shipped validation path literally unchanged, so repeating
  records get their own member rather than a conditionally-relaxed rule; (3) **depth 2** — a
  definition referenced *by* a definition holds only primitives, which makes cycles *structurally
  unrepresentable* rather than merely detectable, so no visited-set, no depth counter, no traversal
  is written; (4) **`isRequired` per definition field with a drop-the-record cascade** (a missing
  required field invalidates the whole record; an invalid optional field is dropped alone), scoped to
  records only so A9's contract that a profile write never fails on `attributes` content survives.
  That flag is deliberately **asymmetric** — the client blocks the save and shows an error, the
  server silently drops — so the server never assumes the client validated and the client never reads
  a 200 as "all of it stored". **Labels become locale maps** with a `defaultLocale`, resolved
  server-side from `Accept-Language`: attribute labels are admin-authored *dynamic* content and
  cannot live in a client translation bundle, which makes placement independent of the app having no
  i18n yet — and the authoring window is now, while the bilingual draft exists. Resolution maps onto
  the **two endpoints A11 already built** (user-facing resolves, admin twin returns raw maps) and must
  sit in the controller, *not* in `getAttributeSchema`, which `UserSportProfileServiceImpl` calls on
  every profile write and which must stay locale-independent for `SportLookupCache`. **`Reference`
  (`{ id?, value }`) is an entity link with a free-text fallback** — `id` is declared now though
  nothing populates it, making "unlinked" first-class from day one so a future Equipment domain needs
  **no backfill**; `url` was considered and **dropped**, since a linked item's URL belongs to the
  catalogue and an unlinked one is a user-pasted-link surface (scheme allowlisting, spam/phishing)
  bought for nothing. Before any catalogue exists, typeahead is bootstrapped from **what users
  already typed**, pooled by an admin-authored `searchScope` on the *attribute* (rackets don't pool
  across sports, court shoes do — product knowledge the server cannot infer), gated by a
  **frequency floor of N distinct users** that simultaneously filters typos and guarantees nothing a
  single user typed is shown to anyone else. Suggestions are **spelling convergence, not linking** —
  picking one still stores `id: null` — and the search response carries an optional `id` from day one
  so the client is unchanged when real items arrive. The payoff is concrete: equipment is a planned
  **partner-matching filter**, filtering works on `id` and not on free text, so the link rate decides
  whether that roadmap feature is buildable. **The window that forces sequencing:** A9 shipped
  unseeded and all 12 sports still carry `NULL`, so changing `label` from `String` to a map is free
  *today* and stops being free the moment anything is seeded — hence an earlier plan to seed
  Badminton in v1 format was **withdrawn**, and A15 seeds once, in v2, after A12 and A13.
  Deliberately out: `isAvailable` on definitions/fields, a cross-sport registry, per-attribute
  requiredness, `defaultValue` on record types, optimistic locking, and the delete-a-key path (still
  **A10**, which v2 *sharpens* rather than closes — `DEFINITION_LIST` can be cleared with an empty
  list while `STRING`/`ENUM` still cannot). **ADMIN-2 needs no ticket**: it shipped as a JSON textarea
  over the raw document, so it keeps working against v2 unchanged.
- **A11 (`DONE`, 2026-08-21,
  `modules/sport/sport-impl/docs/MVP/A11_ADMIN_SCHEMA_READ_AND_RENAME_COLLISION_GUARD.md`):** two
  gaps found while building client ADMIN-2 and fixed in that same branch rather than deferred.
  **(1) A9's schema read and write disagreed about inactive sports.** `replaceAttributeSchema`
  resolves via `findById` and edits a deactivated sport happily; `getAttributeSchema` reads the
  active-only cache and 404s for one — A9 recorded that asymmetry deliberately but not its
  consequence: **the admin editor could write a schema it could never read back**, breaking the
  configure-a-sport-before-activating-it flow. Fixed *additively* — new
  `getAttributeSchemaForAdmin` + `GET /api/sports/all/{sportId}/attribute-schema` (admin-only),
  leaving `getAttributeSchema` untouched for two independent reasons: it is called on **every**
  profile write and must keep its in-memory cache hit, and its active-only behaviour is what keeps a
  deactivated sport invisible to member-facing reads (A6/A7), which client SPORT-2 depends on. Path
  follows this controller's own `GET /api/sports` (active-only) vs `/all` (admin twin) convention.
  Worth recording because it looked like a risk and wasn't: that active-only resolution is **not**
  what enforces `isActive` on profile writes — `createProfile` calls `requireActiveSportById` first
  and throws there. **(2) A duplicate-name rename returned 500.** `sports.name` is `UNIQUE NOT NULL`
  but `updateSport` had no `existsByName` guard and `GlobalExceptionHandler` has no
  `DataIntegrityViolationException` case, so the most likely mistake in an admin rename form fell
  through to the catch-all and surfaced as "An unexpected error occurred". Added the guard (same
  message `createSport` produces), skipped when the name is unchanged so a form posting every field
  isn't a false collision. Tests: 6 new Spock, **5 new integration** — mandatory here, since this
  adds an authorization boundary and `/api/sports/**` is blanket `permitAll`, so only a real request
  proves anonymous callers are rejected; one asserts the member-404 and admin-200 **as a pair**, so a
  future "fix" that weakens the member read fails. `:server:test` and `./gradlew build` green, and
  every before/after case reproduced against a running server. **Not addressed:** a deactivated admin
  can still call these until their token expires (unchanged from A9; closes with U12), and
  `GlobalExceptionHandler` still has no `DataIntegrityViolationException` case, so any *other* unique
  constraint in the app still surfaces as a 500 — worth its own ticket.
- **A9 (`DONE`, 2026-08-20,
  `modules/sport/sport-impl/docs/MVP/A9_PER_SPORT_ATTRIBUTE_SCHEMA.md`):** per-sport attribute schema
  moved server-side — `sports.attributes_schema JSONB` (V059, nullable, deliberately unseeded), five
  typed DTOs in `sport-api` (`SportAttributeSchema`/`Group`/`Definition`/`Option`/`Type`),
  `SportService.getAttributeSchema` + `replaceAttributeSchema`, and two endpoints
  (`GET .../attribute-schema` authenticated, `PUT` admin-only). Reverses A3's "no schema table" call
  because the requirements changed, not the cost estimate. **Validation is deliberately asymmetric:**
  the admin `PUT` is strict and atomic (`SportAttributeSchemaValidator` — known types, leaf keys
  unique across the *whole* sport, non-empty unique options, `defaultValue` valid for its own node,
  key pattern, 16KB cap), while profile writes are lenient (`ProfileAttributeFilter` — unknown keys,
  wrong-shaped values and switched-off attributes are **silently dropped**, never rejected). That
  overrides the ticket's and design doc's stated "unknown key → reject", on explicit product
  decision; merge semantics are retained too, so an absent key keeps its stored value and a stale key
  survives. Both halves share one `SportAttributeValues.isValid`, so a schema can never declare a
  `defaultValue` the profile path would then silently drop. `Sport.attributesSchema` is an **untyped
  `Map`** on purpose: the entity rides the hot `SportLookupCache` path, so a typed field would make a
  no-longer-deserialisable document take down the whole cached catalogue rather than one endpoint.
  Admin writes bypass the active-only cache (`findById`, like `updateSport`/`deleteSport`) so an
  inactive sport stays editable, while the `GET` reads the cache and 404s for one (A7's collapse);
  zero new cache wiring. The `GET` is the **one non-public GET in `SportController`** — `/api/sports/**`
  is blanket-`permitAll` (an untickered initial-commit default), so it needed
  `@PreAuthorize("isAuthenticated()")`, chosen over `hasRole('USER')` because nothing in the codebase
  grants `ADMIN` and an admin-only account may not hold `USER`. **Scope expansion, fixed on the
  user's call:** writing the IT found that `GlobalExceptionHandler`'s `Exception.class` catch-all
  swallowed Spring Security's `AccessDeniedException`, so **every `@PreAuthorize` denial in the whole
  app returned 500 instead of 403** — including four already-shipped `SportController` admin
  endpoints. It hid because no IT had ever exercised a method-security denial: existing `isForbidden`
  assertions all come from domain `ForbiddenException`, and the three unauthenticated tests assert
  401 via filter-chain rejection on non-`permitAll` paths. Added an `AccessDeniedException` handler in
  `modules/common`. **Deliberately not done:** Badminton/Pickleball schemas left `NULL` (feature is
  inert until client ADMIN-2 ships), no delete-a-key path (**A10** filed — merge means a stored key
  can never be removed, and stale keys still consume the 4KB profile cap), no caller `isActive`
  checks (matches A7, closes with U12), no `NUMBER`/`BOOLEAN` types, schema kept out of
  `SportResponse` so the catalogue fetch stays lean. Verification: `sport-impl` 104/104 (up from 59)
  plus a 6-case `SportAttributeSchemaIntegrationTest` covering non-admin/anonymous 403s, the admin
  round trip through the real JSON column, atomic rejection, and the inactive-sport 404. Existing
  `UserSportProfileServiceImplSpec` cases needed a stubbed schema: their free-text keys would
  otherwise have been dropped, silently turning them into tests of the filter's drop path.
- **A8 (`DONE`, 2026-08-20,
  `modules/sport/sport-impl/docs/MVP/A8_DROP_DB_LEVEL_FK_ON_USER_SPORT_PROFILES.md`):** dropped the
  cross-domain DB-level FK `user_sport_profiles_user_id_fkey` → `users` (V058) — `users` is owned by
  `user-impl`, so the constraint was a hard schema coupling against "domain-scoped tables /
  cross-domain references use IDs only", and a blocking pre-step for ever extracting `sport` into its
  own service. Schema-only: `UserSportProfile.userId` was already a plain `UUID` (no `@ManyToOne`), so
  no entity/service/DTO/test change. Fifth migration of this kind, following V045 (location), V046
  (session), V048 (post — the A13 this ticket was filed alongside) and V049 (group).
  `user_sport_profiles.sport_id` deliberately kept: `sports` is this module's own table, so that FK is
  intra-domain and correct. **The cascade question, confirmed not assumed:** dropping the FK removes
  its `ON DELETE CASCADE`, but `UserServiceImpl.deleteUser()` is a soft delete (`isActive = false`) and
  a repo-wide grep finds zero `userRepository.delete`/`deleteById` callers — there is no
  hard-delete-user path, so the cascade has never fired; app-level orphan cleanup was deliberately not
  added, since it would mean a new `user-impl` → `sport-api` cross-domain call deserving its own
  ticket. The `:server:test` H2 mirror needed no change — A7 had already written
  `user_sport_profiles` there without this FK, anticipating A8. Live-verified against real Postgres:
  constraint name confirmed via `pg_constraint` before writing the migration, changeset applied
  through `:server:bootRun` (`Rows affected: 1`, app started), and post-state checked — only the
  `sport_id` FK remains, V058 recorded `EXECUTED`, all 5 indexes (incl. the load-bearing
  `UNIQUE(user_id, sport_id)`) and all 40 existing profile rows intact.
- **A13 (`DONE`, 2026-08-24,
  `modules/sport/sport-impl/docs/MVP/A13_LOCALIZED_ATTRIBUTE_SCHEMA_LABELS.md`):** localized
  attribute-schema labels — `label` became `Map<String, String>` on every labeled node
  (`SportAttributeGroup`/`Definition`/`Option`/`Field`), `SportAttributeSchema` gained
  `defaultLocale`, and `SportAttributeSchemaValidator` now rejects a missing/malformed
  `defaultLocale` and any labeled node whose map lacks that locale's entry or carries a malformed
  locale key. Resolution (exact locale tag → language-only → `defaultLocale`) lives in a new
  standalone `SportAttributeSchemaLabelResolver`, called only from `SportController.getAttributeSchema`
  — never from `SportService.getAttributeSchema`, which `UserSportProfileServiceImpl` also calls on
  every profile write and which must stay locale-independent for `SportLookupCache`. The caller's
  locale comes from a plain `Locale` controller-method parameter, resolved by Spring's default
  `AcceptHeaderLocaleResolver` from `Accept-Language` — no manual header parsing. Since the two
  `GET` endpoints (A11) now genuinely return different shapes, added six `Resolved*` DTOs
  (`ResolvedSportAttributeSchema`/`DefinitionType`/`Group`/`Definition`/`Option`/`Field`, mirroring
  `location-api`'s `ResolvedMapsUrlResponse` naming) rather than widening `label` to `Object` —
  confirmed with the user before implementing rather than decided unilaterally. The member-facing
  `GET /api/sports/{sportId}/attribute-schema` now returns `ResolvedSportAttributeSchema`
  (`label: String`); the admin `GET /api/sports/all/{sportId}/attribute-schema` is unchanged, still
  the raw `SportAttributeSchema` (`label: Map<String, String>`). This was a breaking DTO change with
  a closing window (v2 design §11): free today only because A9 shipped unseeded and A15 (seeding)
  hasn't landed yet. No entity/migration change — `objectMapper.convertValue` already round-trips
  the new shape through `Sport.attributesSchema`'s untyped `Map`. Tests: `SportAttributeSchemaValidatorSpec`
  +13 (65 total), new `SportAttributeSchemaLabelResolverSpec` (11 cases: exact/language/default
  precedence, default-only resolves for any locale, full-tree resolution, every non-label field
  carried through unchanged), `SportAttributeSchemaIntegrationTest` +3 (16 total — the resolved-vs-raw
  pair asserted together per the ticket's own instruction, since a future change resolving the admin
  endpoint would silently break ADMIN-2). `ProfileAttributeFilterSpec`/`SportServiceImplSpec`/
  `UserSportProfileServiceImplSpec` fixed for the DTO shape change only, no behavioral changes needed.
  `:modules:sport:sport-impl:test` **179/179**, `:server:test` **121/121**, 11/11 real IT classes (no
  new authorization boundary — `@PreAuthorize` unchanged on both endpoints, only response
  shape/content changed). Unblocks **A15** (seeding) and client **SPORT-2**.
- **i18n readiness tracker filed (2026-08-24, `documentation/md/I18N_READINESS.md`):** app-wide i18n
  (static UI copy, locale switcher, `User.preferredLocale`) is **not built or designed anywhere in
  this codebase** — no library in `client/package.json`, only one unanswered question in
  `ARCHITECTURE_PROPOSAL.md`. Filed a `NOTIFICATION_USE_CASES.md`-style running list (numbered
  `I18N-<n>` entries) so the interactions surfaced while building A13 aren't lost before app-wide
  i18n is ever scoped: the UI's chosen locale must drive the `Accept-Language` header sent on
  attribute-schema requests (client `SPORT-2`) or the two go out of sync; a future
  `User.preferredLocale` field should feed A13's resolver, not exist in isolation; A13's BCP 47
  locale codes should be the one code system the app uses, not reinvented; backend error/validation
  messages are English-only today and unaddressed; the client's ~15 hand-mirrored backend enums are
  translatable surface too; the client stack (Vite, not Next.js) rules out Next-specific i18n
  libraries.
- **A15 (`DONE`, 2026-08-25,
  `modules/sport/sport-impl/docs/MVP/A15_SEED_BADMINTON_AND_PICKLEBALL_SCHEMAS.md`):** seeded
  Badminton's real v2 attribute schema — **no code change**, pure operational data-seeding via the
  admin `PUT` (through the client's `ADMIN-2` page, done by the user directly — no standing admin
  credentials in this environment, and a direct DB role-grant was correctly blocked by the auto-mode
  classifier as a mutating action). Verified independently afterward: the stored document is a
  structural match to `A15_BADMINTON_SCHEMA_V2.json`; the member `GET` resolves correctly for both
  the default locale and `Accept-Language: vi` (A13's resolver working end-to-end against real
  content for the first time); the raw locale maps were confirmed directly against the Postgres row;
  a real profile write exercising the deepest nesting the schema offers (`footwear` →
  `DEFINITION_LIST` of `Shoe` → nested `ShoeSize`) round-tripped correctly with the top-level
  `attributes` map still flat, then was deleted (no leftover test data). **Pickleball stays
  unseeded** — no real content exists for it anywhere, and the ticket explicitly sanctions seeding
  Badminton alone rather than inventing attribute names for a sport with immutable keys. Every key
  in the seeded document (`handedness`, `playstyle`, `rackets`, `racketString`, `shuttlecocks`,
  `footwear`, plus the `Reference`/`ShoeSize`/`Shoe` definitions) and all four `searchScope` pools
  (`equipment.racket.badminton`, `equipment.string.badminton`, `equipment.shuttlecock`,
  `equipment.shoe.court`) are now live and load-bearing for the first time since A9 shipped
  unseeded. Unblocks client `SPORT-2` with real content to render against, and gives the postponed
  **A14** real `searchScope` values to design against once it resumes.
- **Sport attribute schema v3 — nested groups (2026-09-06,
  `documentation/md/SPORT_ATTRIBUTE_SCHEMA_V3_DESIGN.md`; ticket A19 backend, client SPORT-7
  amended):** v2's `group` is flat and presentation-only — it can hold one level of `attributes[]`
  and no sub-group. v3 gives `SportAttributeGroup` an optional self-referential `groups` list
  (arbitrary depth, sub-groups + attributes mixed under one parent), relaxes node-key uniqueness
  from **sport-wide** to **sibling-only** (child sub-group keys and child attribute keys share one
  namespace per parent), and addresses every node by its full `/`-separated path from the schema
  root (`gear/rackets/tension`) — no bare-key shorthand. `UserSportProfile.attributes` stays a
  **flat** `Map<String, Object>`; only its keys become full paths, so `mergeAttributes` /
  `ProfileAttributeFilter.filter` / `.retainDefined` are untouched (they iterate `entrySet()` and
  never inspect key shape) — the recursive tree walk is isolated to a new `SchemaPaths` helper the
  two schema-lookup maps and (later) A17 share. `order` is **removed** from every node (group /
  definition / field + `Resolved*` twins): children are a strict ordered array in v3 and nothing in
  the backend ever sorted by it; client SPORT-7's "honor `order`" becomes "honor array position".
  `isAvailable` cascade made recursive (parent-wins, full-depth). Neither cap moves —
  `MAX_ATTRIBUTES_BYTES` (4KB) was evaluated against path-keying and the overhead is ≈36 B on the
  top-level keys of a maximal Badminton profile (measured 715 B / 4096). `V061` rewrites the one
  seeded document (Badminton, A15) into clean v3 form and rekeys any Badminton profile rows
  (`handedness → general/handedness`, etc.), idempotent, ~0 rows pre-launch. A19 introduces **no
  schema field that holds a node path** — the `#ref` reference field and its dangling-path → 400
  validation land with **A17**, which A19 must precede for exactly that reason (Delta filed on A17).
  No controller / `SecurityConfig` / `SportServiceImpl` / `UserSportProfileServiceImpl` change.
- **Session attribute schema (A17 `DONE` 2026-09-06,
  `documentation/md/SESSION_ATTRIBUTE_SCHEMA_DESIGN.md`; sport-impl backend, client CLIENT-SESSION-14
  / ADMIN-5 already filed):** a **second** admin-managed attribute schema per sport, for *sessions*
  (events) rather than user profiles — new nullable `sports.session_attributes_schema` JSONB (V062,
  mirrors V059). A session group's `attributes[]` holds a `#ref`-or-own **polymorphic node**
  (`SessionAttributeNode`, `@JsonProperty("#ref")`): a `#ref` points at a profile-schema attribute
  by full v3 path and inherits its `type`/`options`/`definitionRef` (and that definition, from the
  *profile* registry), overriding only `label`; an own node is a self-contained
  `SportAttributeDefinition` whose `definitionRef` resolves against a **session-local** `definitions`
  registry. `#ref` key in the session tree = last path segment; the full path is the resolved node's
  new additive `prefillKey` (with `prefillable`) on `ResolvedSportAttributeDefinition`, so the
  session-create form seeds it from the creator's profile. `SessionAttributeSchemaValidator` is
  strict (`#ref` resolved via A19's `SchemaPaths.availableByPath` against the live+available profile
  view, dangling/unavailable → 400; each `#ref` path globally unique; a session-local definition name
  colliding with one a `#ref` pulls in → 400); `SessionAttributeSchemaExpander` inlines `#ref`s
  (lenient-skipping stale ones — strict only at `PUT`, mirrors A9/A10) and produces the
  `#ref`-expanded `SportAttributeSchema` **SESSION-23**'s write filter consumes; the member resolver
  reuses `SportAttributeSchemaLabelResolver` unchanged plus a marker pass. Shared per-node/registry
  rules extracted from `SportAttributeSchemaValidator` into `SchemaChecks` (profile validator slimmed,
  behaviour byte-identical, spec unchanged). 3 endpoints mirror A9/A11 exactly — admin `PUT`
  `/{sportId}/session-attribute-schema` + admin raw `GET /all/{sportId}/…` + member resolved `GET
  /{sportId}/…` (`isAuthenticated()`, active-only); **no `SecurityConfig` change** (`/api/sports/**`
  is blanket-permit, `@PreAuthorize` enforces). `order` dropped from both node kinds (A19). Green:
  sport-impl (280) + `:server:test` (175, +9 IT) + full `build` + V062 on dev Postgres.
- **Attribute framework extraction (planned 2026-09-08,
  `documentation/md/ATTRIBUTE_FRAMEWORK_EXTRACTION_PLAN.md` + ADR
  `documentation/md/adr/ATTRIBUTE_FRAMEWORK_EXTRACTION_ADR.md`):** the attribute-schema framework
  (DTOs in `sport-api`, logic package-private in `sport-impl`) becomes a domain-neutral primitive
  in `com.sportconnect.common.attributes` — driven by SESSION-23 having had to clone 404 lines into
  `session-impl`. Sequenced as common **C5** (ADR + DTO tree: sealed per-type `AttributeNode`/
  `AttributeField` hierarchies replacing the flat god-DTO, flat `ResolvedAttribute*`, Jackson
  `@JsonTypeInfo` wire-byte-identical, `Cardinality` enum, `RefAttribute`) → **C6** (single-schema
  validator) → **C7** (paths + value filter, `retainDefined` generalized) → **C8** (locale resolver)
  → **C9** (base×derived pair + a real `#ref` semantics change: `#ref` = a *data-source* pointer
  requiring an explicit `key` + `SINGLE`/`LIST` `cardinality`, not a mirror) → sport **A23** (repoint
  `sport-*`/`session-*`, delete the old code + the SESSION-23 clone, rewrite the seeded Badminton
  session schema) → client **CLIENT-SESSION-17** (discriminated-union mirror + `#ref` single/
  multi-select UI). **C5–C9 `DONE` 2026-09-08** (all pure addition; 293 common tests green — the
  common half of the split is complete, sport A23 unblocked). C5: ADR + the DTO tree
  (`com.sportconnect.common.attributes`, sealed `AttributeNode`/`AttributeField`, flat
  `ResolvedAttribute*`, `AttributeJson` strict mapper). C6: single-schema `validate/`
  (`AttributeSchemaValidator` + pkg-private validators as exhaustive `switch`es over the sealed
  sets) + `value/AttributeValues.isValid`. C7: `path/AttributePaths` (flatten + full-depth
  `isAvailable` cascade), `value/AttributeValues` record cascade + dispatcher,
  `value/AttributeValueFilter` (`filter` + generalized `retainDefined` + `DEFINITION_LIST`
  iteration, never throws), `AttributeNodes` helper. C8: `resolve/AttributeSchemaResolver` —
  raw multi-locale → flat `ResolvedAttributeSchema`, exact→language→`defaultLocale` fallback.
  C9: `pair/` — `DerivedSchemaValidator` (reuses C6's own-node/definitions/leaf checks — those
  three helpers widened to `public`; D9 `#ref` contract: required explicit `key` + `cardinality`,
  globally-unique `#ref` resolving to a live base node, dangling → strict reject),
  `DerivedSchemaExpander` (lenient-drop a stale `#ref`, clone the base target's own subtype
  re-keyed, pull the base `definitions` closure, return `Map<path, RefExpansion{basePath,
  cardinality}>`; does **not** carry the base `defaultValue` — under D9 a `#ref` is a choice-list
  source, not a default), `DerivedSchemaResolver` (stamp `prefillable`/`prefillKey`/`cardinality`
  onto the resolved node). Ported both session Spock specs + D9 cardinality cases.
  **C10 `DONE` 2026-09-09** — bug fix found live via `CLIENT-SESSION-17`: C9's expander cloned the
  base target's subtype **verbatim**, so a `#ref` with `cardinality: SINGLE` off a `LIST`/
  `DEFINITION_LIST` base still validated its *value* as a list and `AttributeValueFilter` dropped
  the client's single value. Fix: `DerivedSchemaExpander.expandRefTarget` picks the arity-correct
  subtype from `cardinality` (`SINGLE` → `Enum`/`Definition`/scalar, `LIST` → `List`/
  `DefinitionList`); element type still from the base. `AttributeValueFilter`/`DerivedSchemaResolver`
  untouched. `DerivedSchemaResolverSpec`'s D9 "inherits type from base" case flipped to the C10
  contract + 13 new cases; 2 new `SessionAttributesIntegrationTest` cases proving the exact live
  bug (`SINGLE` `#ref` off a `DEFINITION_LIST` base now persists a bare record through the real
  expander→filter→JSONB round trip). Green: `:modules:common:test` 302 · sport-impl · session-impl ·
  `:server:test` 181 (0 failures). No `CLIENT-SESSION-17` code change needed — it already submits a
  bare value for `SINGLE`, and the member-facing resolved `type` now agrees (`DEFINITION_LIST` →
  `DEFINITION`).
  **C11 `DONE` 2026-09-10** — schema-driven presentation hints as **server-opaque** data (validate
  on admin write, carry the rest raw). New `AttributeLayout` `{ id, icon?, format? }` + optional
  `hidden` boolean on every `AttributeNode`/`AttributeField`/`AttributeGroup` and `Resolved*` twin;
  `AttributeFieldLayout` + `fieldLayouts` map on `RefAttribute` + `ResolvedAttributeNode` only.
  `format` carried as a **raw locale map on both sides** (not resolved server-side — client
  `SPORT-16` retrofits `ResolvedAttributeLayout.format` `string`→map). Carry-through: `AttributeJson`
  round-trip (Lombok + `@JsonIgnoreProperties(ignoreUnknown=true)` on the two value types),
  `AttributeSchemaResolver` (verbatim copy), `DerivedSchemaExpander.RefExpansion` +
  `DerivedSchemaResolver.markRefs` (a `#ref` node's own `layout`/`hidden`/`fieldLayouts` stamped
  onto the resolved node like `prefillKey`/`cardinality`; `expandRefTarget` untouched). Only gate
  (`LeafChecks.validateLayout` + `FieldValidators`, shared → both single & derived validators):
  `layout` present ⇒ non-blank `id`; a definition field may not be `hidden` **and** `isRequired`.
  `#ref` presentation data stays lenient (unvalidated). No DB migration — session schema stays
  unseeded (V062), demo examples in `common` fixtures `{comprehensive,derived}-schema.json`.
  `sport-api`/`sport-impl` unchanged (they re-expose the common types). Green:
  `:modules:common:test` 320 (+18) · targeted `:server:test` 32 (`SportAttributeSchemaIT` 21 +2,
  `SessionAttributeSchemaIT` 11 +2 — `layout`/`hidden`/`fieldLayouts` round-trip + `hidden`+required
  → 400); full `:server:test` deferred to CI (>40 min locally). Client consumers `SPORT-13`/`14`/`15`
  shipped; `SPORT-16` `TODO`.
  **Sport `A23` `DONE` 2026-09-08** — the consumer side: `sport-api`/`sport-impl`/`session-impl`
  repointed onto `common.attributes`; the 16-file `sport-api` DTO tree + 9 `sport-impl` logic
  classes + the 3-file SESSION-23 clone (and their now-duplicate specs) **deleted**; `SportService`
  keeps its 7 attribute method names with `AttributeSchema`/`ResolvedAttributeSchema` types;
  `SportServiceImpl` routes stored-JSONB (de)serialisation through the strict `AttributeJson`
  mapper; validate/expand/resolve/filter are all common static calls. D9 breaking change: the stale
  dev Badminton *session* schema needs an admin re-PUT with explicit `key`+`cardinality` on its
  `#ref` (no migration — pre-launch). Backend-only; the client mirror is **CLIENT-SESSION-17**
  (still open). Green: sport-impl 91 · session-impl 136 · `:server:test` 173 (+6 pre-existing
  RabbitMQ flakes) · `assemble` · live profile-schema round-trip against real Postgres.
- **Remove `user_sport_profiles.preferred_position` (A18 `DONE` 2026-09-07):** the fixed
  free-text column was a mistake — "position" is sport-specific (a football position, badminton
  singles/doubles, nothing for running), so it belongs in the per-sport A9 attribute schema, not a
  flat scalar. `V063` drops the column; `preferredPosition` removed from the `UserSportProfile`
  entity, `CreateUserSportProfileRequest` (+ `@Size`) and `UserSportProfileResponse`, and all 5
  `UserSportProfileServiceImpl` sites (create builder, reactivation-as-create setter, `update`
  null-check block, response builder, A20 Javadoc). H2 `schema.sql` + Spock/IT specs updated. No
  data migration (nullable free text, pre-launch). The client half — **SPORT-8** — merged before
  this (PR #223), so the `UserSportProfileResponse` shrink has no live consumer; a stale client
  still sending the field gets a harmless no-op. A20's summary carries a stale-scalar-list Delta.
  Green: sport-impl (280) + `:server:test` (175) + V063 on dev Postgres (column verified gone).
- **Client SPORT-2 (`DONE`, 2026-08-26, `client/docs/MVP/SPORT-2_SPORT_ATTRIBUTE_CONFIG.md`):**
  `SportAttributesFields` — the v2 schema-driven renderer for a user's per-sport attribute fields,
  built against A15's real Badminton content. Reworked `shared/types/sport.ts` from the v1 shape to
  the full v2 tree (5-member `SportAttributeType` union, the `definitions` registry,
  `SportAttributeField`/`SportAttributeDefinitionType`, dropped the removed `version` field) and
  added the **resolved** twins (`ResolvedSportAttributeSchema` etc., 1:1 with the `Resolved*` Java
  DTOs — plain string labels, no locale maps) that the new `useSportAttributeSchema` hook consumes
  from the member-facing `GET /api/sports/{sportId}/attribute-schema`. Two scope decisions locked in
  before building: SPORT-2 itself builds the generic `DEFINITION_LIST` add/remove-row mechanic
  (plain STRING/ENUM/LIST controls per field, including a `Reference` row as two plain text boxes —
  SPORT-6 later only swaps those for its search combobox), and a nested `DEFINITION` record renders
  **inline** as an indented sub-section, never a sub-modal (this codebase has hit the nested-dialog
  aria-hide bug three times already). `isAvailable` parent-wins at both levels, an unknown `type` is
  skipped rather than crashed on, `LIST`/`DEFINITION_LIST` are capped client-side at
  `MAX_LIST_ITEMS = 10` (the server silently drops the whole value over the cap instead of
  erroring), and a `defaultValue` is seeded as a real controlled value via a one-time `onChange` on
  mount rather than a display-only illusion a save could silently omit. Required-field hints
  (`isRequired` on definition fields) are visual only — no Save action exists in this ticket to
  gate; that's PROFILE-4's job once it hosts this component. Retyping `SportAttributeSchema` to v2
  required fixing every place that constructed one: ADMIN-2's `AttributeSchemaEditor` empty-document
  constant (`version: 1` → `defaultLocale: 'en'`), its Storybook fixture, two admin test fixtures,
  and the MSW mock handler (`e2e/mocks/handlers/sport.ts`) — which also gained a small label
  resolver so the member-facing mock endpoint now genuinely returns the resolved shape instead of
  the raw admin one, matching A13's real split. Verified: 16 new Vitest/RTL tests plus the full
  suite (950/950 passing, no regressions), `tsc -b` clean, ESLint clean, Storybook production build
  clean (proves every new story renders without a runtime error). No live browser/Storybook-dev
  walkthrough — the Claude-in-Chrome extension wasn't connected this session. **No page hosts this
  component yet** — `PROFILE-4` (filed 2026-08-26, `client/docs/PROFILE_PAGE_DESIGN.md`) is the
  follow-up that finally does, alongside making `skillLevel`/`yearsOfExperience`/`preferredPosition`
  editable for the first time.
- **Client PROFILE-0 (`DONE`, 2026-08-26, `client/docs/MVP/PROFILE-0_TYPES_AND_HOOKS_SCAFFOLD.md`):**
  `/profile` page types + data-hooks scaffold — new `features/profile/` folder
  (`useMyProfile`/`useMySportProfilesRaw`/`useMyPosts`, `profilePageStore.ts`), no UI yet. Found and
  fixed a real backend gap along the way: `UserResponse` (`GET /api/users/{userId}`) never mapped
  `city`/`country` even though `UpdateProfileRequest` already persisted them — `toUserResponse()`
  was silently dropping both since day one (fixed in `user-api`/`user-impl`, new Spock coverage);
  see `modules/user/user-impl/docs/MVP/U11_...md`'s 2026-08-26 update for why this doesn't need
  rework once U11's public-endpoint PII narrowing ships. Also found `useUserPosts(userId)`
  (PROFILE-0's original spec) doesn't match the real `PostController` — there is no
  `GET /api/posts/user/{userId}`, only self-scoped `GET /api/posts/mine` — shipped as `useMyPosts()`
  instead, matching the page's own "own profile only" scope. Relocated `useUserProfile` from
  `features/friends/hooks/` to `features/profile/` (a generic by-id public-profile lookup, not
  friends-specific); Friends keeps using it unchanged for now. Filed two follow-ups (user decision):
  backend **U14** and client **FRIEND-2**, to give Friends its own purpose-built profile contract
  instead of continuing to borrow this one. Verified: new Vitest coverage for every hook/store,
  `tsc -b` clean, ESLint clean, `:modules:user:user-impl:test` and `:server:test` both green.
- **Client PROFILE-1 (`DONE`, 2026-08-26, `client/docs/MVP/PROFILE-1_PROFILE_HEADER.md`):**
  `shared/components/ProfileHeader.tsx` — the `/profile` page's cover-banner card (name, `@username`,
  city, bio, Edit profile button). Delta from spec: prop type is `UserResponse` (what PROFILE-0
  actually shipped), not the spec's assumed `MyProfile`. Design decision at pickup (user choice):
  the mockup's cover fallback is a dark band with a diagonal stripe pattern that exists nowhere else
  in this codebase — built the plain `GroupCoverBanner`/`FriendProfilePanel`-style band instead
  (`coverUrl` overlays when set, no pattern), avoiding a new token and a first-of-its-kind decorative
  treatment. `username`/`city` each render only if non-null, with the whole handle line omitted if
  both are null (bio's existing "no placeholder" rule extended to the two fields the spec didn't
  cover). 8 Vitest/RTL tests, 5 Storybook stories, production Storybook build green. No live browser
  walkthrough (Claude-in-Chrome not connected this session).
- **Client PROFILE-2 (`DONE`, 2026-08-26, `client/docs/MVP/PROFILE-2_POSTS_TAB.md`):** Posts tab —
  composer + the caller's own posts, fully real (`features/profile/usePostsTabData.ts` +
  `components/PostsTab.tsx`, reusing `CreatePostForm`/`Feed`/`CommentSection`/`HashtagPostsModal`
  unchanged). Two real bugs found and fixed before any UI landed. **(1)** `useLikePost`/
  `useUnlikePost`/`useDeletePost`/`useCreatePost` only reach query-cache buckets tagged in
  `optimisticFeedUpdates.ts`'s `POST_FEED_TAGS`, all under the `feedKeys` prefix — PROFILE-0's
  `profileKeys.myPosts()` lived under a separate `profile` prefix, invisible to all three. Fixed by
  repointing it at `feedKeys.all` and adding `'my-posts'` to `POST_FEED_TAGS` — no changes needed
  inside the mutation hooks themselves. **(2)** `PostServiceImpl.getUserPosts()` (`/posts/mine`, the
  first-ever client consumer of that endpoint) queried with no `postType` filter at all, so it could
  return `GROUP_SYSTEM`/`SESSION_POST` rows — internal anchors `post-impl/CLAUDE.md` documents as
  never reachable via `/api/posts/**`. Fixed server-side (user decision): new
  `PostRepository.findByUserIdAndPostTypeInAndIsActiveTrue`, scoped to `USER_FEED` only —
  `GROUP_POST`/`GROUP_BROADCAST` belong to a specific group's own feed, not a personal post history
  (narrowed from an initial 3-type list, user correction same day); 2 new Spock cases. Hashtag
  click-through wired to
  `HashtagPostsModal` (not left inert) for parity with every other post surface. 8 Vitest/RTL cases
  (composer sport-tagging incl. `'all'` omission, sport-pill filtering, like/delete/comment/hashtag
  wiring); no `PostsTab.stories.tsx` (every visual state already covered by `Feed`/`CreatePostForm`'s
  own stories, matching the `HomeFeedPage`/`GroupsPage` precedent of no stories for page-shaped
  composition components). `:modules:social:post-impl:test` + `:server:test` both green.
- **Client PROFILE-3 (`DONE`, 2026-08-27, `client/docs/MVP/PROFILE-3_MEMORIES_TAB_PLACEHOLDER.md`):**
  Memories tab placeholder — `features/profile/components/MemoriesTab.tsx` renders the existing
  `ComingSoonPage` with `title="Memories"`, no mock data or backend design attempted (no plausible
  data source exists yet for "on this day" memories). Built in isolation, same as `PROFILE-1`/
  `PROFILE-2` before page integration exists — `PROFILE-6` will mount it inside the assembled
  `ProfilePage`. 1 Vitest/RTL case; no Storybook story (matches `PostsTab`'s precedent, no new
  visual state to capture).
- **Client PROFILE-5 (`DONE`, 2026-08-27, `client/docs/MVP/PROFILE-5_EDIT_PROFILE_MODAL.md`):** Edit
  Profile modal — `shared/components/EditProfileModal.tsx` + `features/profile/useUpdateMyProfile.ts`
  + `features/profile/profileEditDraft.ts` (diff-only payload, `sportFieldsDraft.ts`'s pattern).
  **Widened at pickup (user decision)** from the original 8 fields to all 14 non-sport-profile
  `UpdateProfileRequest` fields — `phoneNumber`/`dateOfBirth`/`gender`/`heightCm`/`weightKg`/
  `shoeSizeCm` live on the same row/endpoint, so a planned `/ticket` split was folded in instead.
  Verified the live `PUT /api/users/{userId}/profile` contract directly against a running backend
  (curl, throwaway registered user) and found a pre-existing, repo-wide error-shape split
  (bean-validation `@Size` failures return the generic "Validation failed" in `message` with the
  real text under `data`; manually-thrown `BadRequestException` like U7's bounds checks put the
  real text directly in `message`) — `useRegister`/`useUpdateSport`/`useLogin` share the same
  extraction and the same gap, left as a known app-wide limitation, not fixed here. Built in
  isolation (no page hosts it yet — `PROFILE-6`); `ProfileHeader`'s `onEditProfile` stays a no-op
  until then. 9 new Vitest/RTL cases, 4 Storybook stories, production Storybook build green.
- **Client PROFILE-4 (`DONE`, 2026-08-27, `client/docs/MVP/PROFILE-4_SETTINGS_TAB_SPORT_PROFILE_EDITOR.md`):**
  Settings tab — per-sport profile editor (`skillLevel`/`yearsOfExperience`/`preferredPosition` +
  `SPORT-2`'s `SportAttributesFields`, finally hosted). **Scope grew at pickup (user decision):**
  `/profile` drops the `'all'` sport pill entirely, not just for this tab — retrofitted
  `profilePageStore` (`activeSport: SportKey | 'all'` → `SportKey | null`) and `PostsTab`
  (`PROFILE-2` delta) in the same pickup rather than leaving master inconsistent. New shared
  `useProfileActiveSport()` hook resolves the page's active sport, defaulting to the caller's first
  sport profile. Switching sport silently re-seeds/discards the draft (no confirm dialog) — this
  tab is built in isolation, before `ProfilePage` (`PROFILE-6`) exists, so it can't intercept the
  `SportSwitcher` click itself; noted for `PROFILE-6` to build a page-level guard if still wanted.
  `SportSwitcher` gained `showAllPill` (default `true`, unused by any page yet). Verified the real
  `PUT /api/sports/profiles/{profileId}` contract (including attribute-merge) against a running
  backend. 16 net new/changed Vitest/RTL tests, full suite green (150 files/1000 tests).
- **Client PROFILE-6 (`DONE`, 2026-08-27, `client/docs/MVP/PROFILE-6_PROFILE_PAGE_INTEGRATION.md`):**
  `/profile` page integration — `features/profile/ProfilePage.tsx` assembles `PROFILE-1`..`5` into
  the real page (`router.tsx`'s `/profile` now renders it instead of `ComingSoonPage`), plus a new
  `ProfileTabs.tsx` vertical rail nav (direct `GroupTabs` port). `PostsTab`/`MemoriesTab`/
  `SportProfileSettingsTab` needed zero prop wiring (already self-contained); the right rail wires
  the full `CreateSessionModal`/`SessionDiscoverModal`/`SessionDetailModal` stack verbatim, same as
  every other rail-hosting page, since `UpcomingMatches`' CTAs require it. Two decisions made
  explicit at pickup: added page-level Storybook stories despite no precedent on the three prior
  page-integration tickets (user decision — new pattern, since no `msw-storybook-addon` exists here:
  `apiClient.get` reassigned to a fixture map at story-module scope); and declined to build a
  `PROFILE-4`-flagged unsaved-Settings-changes guard on sport switch, since that would be new logic
  beyond this ticket's composition/wiring scope (left as a real known gap, not designed around
  silently). **Delta (post-push, user-flagged):** added the same "zero-sport-profile gate on page
  access" `GroupsPage`/`MatchesPage` have (auto-opens `AddSportModal` once if the caller has no
  sport profiles) — `ProfilePage`'s Settings tab is unusable without one, same reasoning as those
  two pages; direct port of the existing effect + `MatchesPage.test.tsx`'s two gate tests. Full
  Vitest suite green (152 files/1008 tests), `build-storybook` green, `tsc -b`/lint clean. No
  browser extension connected this session — could not visually confirm Storybook or walk the live
  page in a browser; `PROFILE-7` will produce the first real screenshot evidence.
- **Client PROFILE-10 (`DONE`, 2026-08-27, `client/docs/MVP/PROFILE-10_PROFILE_PAGE_ENHANCEMENTS.md`):**
  `/profile` page enhancements — 6 independent items filed together from a `/ticket` session, built
  one commit per item. (1) Hide the redundant sport badge on the Posts tab. (2) Raise `shoeSizeCm`'s
  bound 35→500, backend (`UserServiceImpl`) + client (`EditProfileModal`) together, folded into this
  ticket rather than a separate backend ticket (small change, user decision). (3) Settings-tab
  unsaved-changes guard — the big piece: converted `SportProfileSettingsTab` from self-contained to
  **controlled** (`ProfilePage` now owns `useSportProfileSettingsTabData()`, mirrors
  `GroupSettingsTab`/`GroupsPage`), exactly the refactor `PROFILE-4`'s own doc comment predicted
  would eventually be needed. New shared `useUnsavedChangesGuard` (`useBlocker` + `beforeunload`,
  extracted from `GroupsPage`'s `useSettingsUnsavedGuard`) guards tab switches, `SportSwitcher` pill
  switches (the exact case `PROFILE-6` had declined), and in-app navigation away from `/profile`.
  (4) Post composer unsaved-changes guard, app-wide — `CreatePostForm` itself uses the same shared
  guard hook, so Home Feed/Groups/`/profile` all get it for free; rippled into upgrading
  `CreatePostForm`'s/`HomeFeedPage`'s/`PostsTab`'s tests (and `CreatePostForm`'s stories) to a data
  router, since `useBlocker` requires one. (5) Bio renders italic, quoted. (6) `SportSwitcher` pills
  scale ~10% on hover/selected (raised from ~5% post-close, user decision), with `motion-reduce`
  overrides. Full Vitest suite green (153 files/1029 tests, +23 net new, no regressions),
  `tsc -b`/lint clean, `build-storybook` green, `:modules:user:user-impl:test` green. No browser
  extension connected — could not visually confirm;
  `PROFILE-7` remains the first real screenshot evidence.
- **Client PROFILE-7 (`DONE`, 2026-08-27,
  `client/docs/MVP/PROFILE-7_RESPONSIVE_A11Y_VISUAL_REGRESSION.md`):** `/profile` page hardening —
  responsive check + a11y gate (`a11y.spec.ts`) + visual-regression spec (`app-profile.spec.ts`, 4
  states × 3 breakpoints) against `design-reference-profile.html`, the first real screenshot evidence
  for this page. This was also the first ticket to run `/profile` through Playwright/MSW at all,
  which surfaced and fixed a real MSW test-infra gap (`GET /api/posts/mine` didn't exist; `GET
  /api/users/:userId` returned too narrow a shape for the caller's own profile) and two real bugs: a
  nested `<main>` landmark on the Memories tab (`ComingSoonPage`'s only call site left it stranded as
  a top-level component nested inside `ProfilePage`'s own `<main>`), and a composer overflow at
  375px in `CreatePostForm` (also latent on the already-shipped Groups page, never caught there since
  no overflow assertion existed for it — fixed with the same `overflow-x-auto`/`shrink-0` idiom
  `NavTabs` established in `HF-8`, verified via a stash/pop isolation that it changes nothing in
  Home Feed's/Groups' own baselines beyond pre-existing local Windows font-rendering noise). Full
  Vitest suite green (153 files/1029 tests, no regressions), `tsc -b`/lint clean, `build-storybook`
  green, full `--project=e2e` green (73/73), `--project=visual-regression app-profile.spec.ts` stable
  (12/12). Baselines are Windows-rendered locally, pending the usual `client-ci` `update-baselines`
  dispatch swap before merge.
- **Client PROFILE-8 (`DONE`, 2026-08-27,
  `client/docs/MVP/PROFILE-8_E2E_PROFILE_JOURNEY.md`):** `/profile` page's E2E functional journey —
  header/bio, `SportSwitcher`, posting from the composer, the comment modal, Settings tab save
  (skillLevel + a `SportAttributesFields` attribute), Edit Profile save, Memories placeholder — one
  `test()`, 7 `test.step`s, `e2e/flows/profile-journey.spec.ts`. Found and fixed two more real MSW
  mutation gaps (same class `PROFILE-7` found on the GET side): `PUT /api/sports/profiles/:profileId`
  and `PUT /api/users/:userId/profile` neither existed — `PROFILE-7`'s baselines only ever exercised a
  clean load, never a save. The latter also made `friends.ts`'s `GET /api/users/:userId` own-id branch
  session-scoped (`myProfileState`, seeded from `PROFILE-7`'s `mockMyProfile`) instead of a fixed
  constant, so a save now actually changes what the next `GET` returns. Full Vitest suite green (153
  files/1029 tests, no regressions), `tsc -b`/lint clean, `build-storybook` green, the new spec stable
  3/3 on repeat, full `--project=e2e` 73/74 (the one failure, unrelated to this ticket, passed in
  isolation on re-run).
- **Client PROFILE-9 (`DONE`, 2026-08-27,
  `client/docs/MVP/PROFILE-9_QA_ACCEPTANCE_CHECKLIST.md`):** `/profile` page QA/acceptance
  checklist — the first live-browser pass against a real running backend for this page (every prior
  `PROFILE-*` ticket had noted no browser session was available). Registered two throwaway accounts
  directly against the real backend and drove the full page: header, `SportSwitcher` (no "All" pill),
  Posts tab (sport-tagged composer, like/comment, no sport badge), Memories placeholder, Settings tab
  (base fields + `SportAttributesFields` save via real `PUT`, unsaved-changes guard on both tab-switch
  and sport-pill-switch), Edit Profile modal (14 fields, shoe-size raised bound persisted through a
  real `PUT` round-trip), the zero-sport-profile auto-open gate, and the app-wide post-composer
  unsaved-changes guard. All areas pass. Found and filed one trivial follow-up rather than fixing
  inline (per the ticket's own verification-only scope): **PROFILE-11**, a duplicate React key between
  `EditProfileModal`/`AddSportModal` on `ProfilePage.tsx` (both keyed from a counter starting at `0`) —
  the same bug class `FEED-9` already fixed in `GroupsPage.tsx`. Full automated suite also re-run:
  `tsc -b`/lint clean, Vitest 153/153 files (1029/1029 tests), `build-storybook` clean, full
  `--project=e2e` 74/74 (incl. `profile-journey.spec.ts`). The full local `--project=visual-regression`
  run failed 0/87 — inspected a representative diff and confirmed it's the same pre-existing,
  machine-wide Windows-vs-Linux font-rendering skew this backlog already documents (`CLIENT-SESSION-12`,
  `PROFILE-7`'s own baseline note), not a `/profile` regression: every screen's baselines failed
  identically on this run, not just this page's.
- **Client PROFILE-11 (`DONE`, 2026-08-28,
  `client/docs/MVP/PROFILE-11_DUPLICATE_MODAL_KEY_ON_PROFILEPAGE.md`):** fixed the duplicate
  React key `PROFILE-9` found — `ProfilePage.tsx`'s `EditProfileModal`/`AddSportModal` keys
  namespaced (`` `edit-profile-${count}` ``/`` `add-sport-${count}` ``), same fix shape `FEED-9`
  already applied to `GroupsPage.tsx`. Bundled into the same PR as `PROFILE-9` (user decision) rather
  than picked up separately. Notable: a committed Vitest console-error-spy regression test was written,
  then found — by deliberately reverting the fix and re-running it in isolation — to still pass with
  the bug present, so it was removed rather than shipped as false confidence; the fix was instead
  verified via a live browser before/after console check (real backend, both modals mounted together),
  the same evidence class `FEED-9`'s original fix used. `tsc -b`/lint clean, full Vitest suite green
  (153 files, 1029 tests, no regressions).
- **SESSION-22 (`TODO`, 2026-08-20,
  `modules/session/docs/MVP/SESSION-22_FLAKY_SESSION_EVENTS_CONSUMER_RABBITMQ_IT.md`):** filed while
  verifying A7 — `SessionEventsConsumerIntegrationTest` fails intermittently with
  `AmqpIOException` connecting to its RabbitMQ Testcontainer, all 6 tests as a block, ~50% of runs
  (6 of 12), passing in isolation and on immediate retry with identical code. Initially
  **mis-attributed to A7** on the strength of one clean-tree run that passed; disproved when it
  failed again after a change that was nothing but a method rename, and passed again on re-run. The
  ticket records that cautionary detail explicitly, since the same wrong inference is easy to repeat.
- **Sport attribute schema design (2026-08-20,
  `documentation/md/SPORT_ATTRIBUTE_SCHEMA_DESIGN.md`; tickets A9 backend + ADMIN-1/ADMIN-2
  client):** A3 (`DONE`) shipped `UserSportProfile.attributes` as a schema-less JSONB map with no
  per-key validation, explicitly rejecting a `sport_attribute_definitions` table and assigning the
  key list to a static frontend config. Three gaps followed: typo'd keys persist forever, there is
  no delete-a-key path (merge semantics can overwrite a value but not drop it, because the server
  doesn't know the legitimate key set), and adding a sport needs a client deploy before it has any
  attributes. Design moves the key set server-side as a per-sport, admin-managed **tree** of
  attribute definitions (level-1 group → level-2 attributes, e.g. Badminton's `Gear` holding
  `racket`/`shuttlecock`/`shoes`). **A3's "no schema storage" call is deliberately reversed and
  recorded as such** — what changed is the requirements (runtime admin management, per-attribute
  soft delete, display grouping), not the cost estimate. Key property preserved: the schema is a
  tree but **stored profile data stays flat** — leaf keys are unique per sport, so A3's entity,
  its V025 migration, and its merge semantics are untouched. Storage is a single
  `sports.attributes_schema` JSONB document rather than a definitions table: a table needs an
  adjacency list plus assembly for the tree, row-level CRUD screens for an admin surface the user
  explicitly wants built fastest-first, and a Liquibase migration for every new config property —
  where JSONB makes "we can add more later" free, and rides the existing `SportLookupCache`
  (already caches whole `Sport` entities, already evicts on admin write) so schema lookups during
  profile-write validation cost nothing. Not literal JSON Schema — a constrained descriptor tree
  with a closed `type` set (`STRING`/`ENUM`/`LIST`), since JSON Schema carries no label/order/widget
  and would need an `x-ui` layer plus validator dependencies on both sides; the closed set is also a
  trust boundary, because admin-authored data drives client rendering. Evolution policy decided up
  front so existing rows never need migrating: deactivate rather than delete, options are additive,
  keys are immutable (rename = add new + retire old), and stale keys pass through on read while only
  writes are validated. Schema is deliberately kept out of `SportResponse` so `GET /api/sports`
  doesn't carry every sport's tree. **Rescopes client SPORT-2** rather than replacing it: SPORT-2
  was briefly closed as superseded and reinstated the same day (user decision) at #3, because A9 and
  ADMIN-2 store and admin-edit the schema but neither renders it to a normal user on their own sport
  profile — that is SPORT-2's job. It now renders A9's fetched schema instead of the static config it
  originally proposed; that rescope was mandatory, since its original spec was keyed on
  football/basketball/tennis (deactivated by A6) and assumed the closed `SportKey` union SPORT-3
  replaced with a live-derived `string`, so it could not have been built as written. ADMIN-2 and
  SPORT-2 are siblings over the same schema: admin edits it, SPORT-2 renders it. Also filed
  ADMIN-1, the app's **first admin surface** (`/admin` route + role guard + shell): the guard is
  nearly free because `ProtectedRoute` already has a built-but-unused `requiredRole` prop, and roles
  are stored unprefixed (`ADMIN`) with `JwtAuthenticationFilter` adding `ROLE_` server-side.
- **Client SPORT-5 — re-read the sport catalogue on "Add sport", and say so when there is nothing
  to add (2026-08-23,
  `client/docs/MVP/SPORT-5_REFRESH_THE_SPORT_CATALOG_ON_ADD_SPORT_AND_SPEAK_UP_WHEN_THERE_IS_NOTHING_TO_ADD.md`):**
  a sport activated mid-session was invisible until something happened to refetch — the catalogue
  query is `staleTime: 0` and so refetches on mount and on window focus, but nothing refetched at
  *click* time, so a mounted, focused session kept serving whatever it last saw. The pill now
  re-reads `GET /sports` and only then decides what to open. **Reverses HF-2's `aria-disabled` pill:**
  holding every catalogue sport used to swallow the click entirely, explaining itself only through a
  hover `title` — invisible on touch and to keyboard users. It now opens `NoSportsToAddDialog`.
  Three corrections found at pickup and recorded rather than designed around: (1) `maxSports` is the
  **catalogue size**, not 3, so "at the cap" and "every sport held" were always the *same* state —
  which dissolved two of the ticket's own open questions; (2) `AddSportFields`' pre-existing "you
  already have every sport" message was unreachable in the normal path and *wrong* where it was
  reachable (only when the catalogue failed to load), which is why the new dialog splits on
  **availability**, not cap-vs-exhausted — a failed re-read falls back to the cached list and never
  claims completeness; (3) the backend's real 3-profile cap (`UserSportProfileServiceImpl`) is still
  unsurfaced client-side and would only bind if the catalogue grew past 3 — noted, unfiled. The
  nested zero-profile gates in `CreateSessionModal`/`SessionDiscoverModal` have no pill to intercept,
  so they re-read on modal open instead.
- **Client CLIENT-MODAL-1 — stale mutation error survives modal close/reopen (2026-08-23,
  `client/docs/MVP/CLIENT-MODAL-1_STALE_MUTATION_ERROR_ON_MODAL_REOPEN.md`):** a failed submit's
  error stayed on screen the next time a dialog opened. `AddSportModal`'s doc comment said it
  "resets on every open via a changing `key` prop" — and it did, but a remount only clears state the
  *child* owns; `isError` is a **prop** off the parent's mutation and survived untouched. **Widened
  at filing** to audit the class, and the audit found a clean discriminator worth reusing:
  **mutation-derived errors leak, query-derived ones do not** (a query refetches on reopen, so its
  error reflects live state). Of ten candidate dialogs, **8 leaked and 2 were cleared**
  (`HashtagPostsModal`, `CommentSection` — both purely query-backed). Fixed per-owner with
  `mutation.reset()` on close, preserving SPORT-1's presentational-modal + parent-owned-mutation
  split; three hooks that own both mutation and close handler took the reset internally, fixing
  every consuming page at once. Two findings beyond the ticket's framing: the add-sport error also
  feeds **nested** zero-profile gates inside `CreateSessionModal`/`SessionDiscoverModal` (`FriendsPage`
  renders no standalone `AddSportModal` at all), and `SessionDetailModal` reopens for a *different*
  session, so a failed join on session A was rendering its error against session B — wrong-entity
  attribution, not just staleness. All 8 fixes carry a regression test, each verified to fail with
  its fix reverted; `GroupsPage`'s two inline-JSX resets are covered by Playwright because no RTL
  test in this repo has ever rendered that page.
- **Client ADMIN-4 — logout from the admin area (2026-08-21,
  `client/docs/MVP/ADMIN-4_LOG_OUT_FROM_THE_ADMIN_AREA.md`):** `ADMIN-1` put `/admin` outside
  `AppShell` on purpose (no TopBar, no NavTabs), and TopBar's dropdown was the app's only logout
  control — so the admin area shipped with **no session exit at all**, an admin had to edit the URL
  bar to get out. Adds a Log out button to `AdminLayout`'s header, reusing `AUTH-4`'s existing
  `useLogout()` untouched (no new endpoint, no contract change). **Widened at filing** to include the
  unsaved-changes guard the admin forms never had: both `SportFieldsForm` and `AttributeSchemaEditor`
  already tracked `isDirty` internally but reported it nowhere, so any navigation silently discarded
  edits. Dirty state now travels child-route → parent via `<Outlet context>` (props cannot flow
  upward across an `<Outlet />`), and the confirm dialog is **Discard-only** — unlike GRP-2's, two
  independent forms with separate endpoints can be dirty at once here, so a single "Save" would have
  to fire both mutations and resolve partial failure. Key correction the ticket records: GRP-2's
  `useBlocker` is the *wrong* half of that precedent to copy, because logout POSTs first and only
  navigates in `onSettled` — a blocker would fire after the session was already cleared. Guards
  logout only; general `/admin` navigation still discards silently (pre-existing, still unfiled,
  along with a "back to app" link).
- **Current app version + slash-command version fallback (2026-08-20, `CLAUDE.md` § Current App
  Version, rules in `documentation/md/BACKLOG_STRUCTURE_CONVENTION.md` § Version resolution):**
  `/workon`, `/ticket` and `/list` were the only three commands taking a `<version>` argument, and
  every invocation had to repeat it even though all 12 backlogs are on `MVP` (only client, auth,
  group, post and chat have a second, `V1` file). Declared a single current app version in
  `CLAUDE.md` — chosen over a `.claude/settings.json` env var because CLAUDE.md is already in
  context every session (so the fallback resolves with zero extra file reads), is git-versioned and
  human-visible, and cannot drift per-machine the way a `settings.local.json` copy would. Made the
  rule a **ladder**, not a flat default: explicit argument wins → else the declared version *if that
  backlog file exists for the resolved scope* → else the scope's only `BACKLOG_<VERSION>.md` → else
  ask. The existence check on rung 2 is the point of the design: an unconditional fallback is
  correct only while every scope carries the declared version, and breaks the moment modules start
  finishing a version at different times (flip the declaration to `V1` and `/workon sport`, which
  has only an MVP backlog, aims at a file that does not exist). A resolved-not-typed version must be
  announced with its path before the command acts on it. `/list` is a documented exception and keeps
  its "report every version found" default — it is a read-only survey, and applying the ladder would
  narrow `/list client` from MVP + V1 down to MVP, dropping real rows from the one command whose job
  is showing what is open.
- **SESSION-16 (`DONE`, 2026-08-18,
  `modules/session/docs/MVP/SESSION-16_FIX_JOINSESSION_DEMOTING_AN_ALREADY_JOINED_CALLER_BACK.md`):**
  fixed the pre-existing bug SESSION-15 had documented but deliberately not fixed — an already-
  `JOINED` caller re-invoking `joinSession` on a non-`autoApprove` session was silently demoted back
  to `REQUESTED`. `joinSession` now returns immediately as a true no-op (no save, no outbox event)
  once `previousStatus == JOINED` is resolved, before the autoApprove ternary runs. Let the now-dead
  outer `previousStatus != JOINED` guard around the outbox-firing block (added defensively by
  SESSION-15 to suppress a spurious notification from this exact bug) be removed, since the early
  return now guarantees that precondition. Two Spock tests (`autoApprove` true/false) assert
  `0 * save` + `0 * outbox`, replacing the old single test that had only asserted the outbox side
  and accepted the demote-then-save as expected. No migration/DTO/controller changes; no new IT test
  (not an authorization-boundary change).
- **SESSION-18 (`DONE`, 2026-08-18,
  `modules/session/docs/MVP/SESSION-18_NOTIFY_JOINED_PARTICIPANTS_WHEN_A_SESSION_TRANSITIONS_TO.md`):**
  new `session.status.started` outbox event, fired by `SessionGenerationService.startOngoingSessions`
  (the scheduled job, not a request) when it flips a session `SCHEDULED`→`ONGOING`; notifies every
  `JOINED` participant, no client change. Resolved the ticket's 3 previously-open design questions:
  (1) **no-actor shape** — `SessionStatusStartedEvent` carries no `actorId` field at all (the first
  session event DTO without one), the consumer passes a literal `null` through the already-nullable
  `ParsedSessionEvent.actorId`; `NotificationServiceImpl.recordEvent` got a small guard skipping the
  `actorIds` list mutation on a null actor (still bumps `actorCount`) — confirmed and fixed the real
  NPE this would otherwise hit in `UuidListConverter` (`.map(UUID::toString)` over a list containing
  a null entry); `SessionEventProcessor`'s existing recipient filter needed no change, already
  null-safe. (2) the `recordEvent` fix shipped **as part of this ticket**, not a separate one — small
  and single-caller. (3) **extracted `SessionOutboxWriter`**, a new shared `session.service`
  component both `SessionServiceImpl` and `SessionGenerationService` inject, replacing
  `SessionServiceImpl`'s own private `recordOutboxEvent`/`buildOutboxEvent` pair (SESSION-15) —
  flagged and user-approved up front given the blast radius: ~11 existing `SessionServiceImplSpec`
  outbox tests converted from asserting on serialized-JSON payloads via a real `ObjectMapper` to
  asserting directly on the mocked writer's typed payload argument (a net simplification, not just a
  mechanical rename). No migration (reused the existing `session_outbox_events` table and
  `session.*.*` queue binding), no controller/client change. **Follow-up (same day, user asked "do
  we have enough IT?"):** identified that every Spock test for the null-actor fix mocks
  `NotificationRepository`, so none of them actually exercise the real `UuidListConverter` path
  that was the source of the NPE risk. Added a new real-RabbitMQ-testcontainer IT test to
  `SessionEventsConsumerIntegrationTest` — publishes a real `session.status.started` message,
  asserts a real `Notification` row persists with empty `actorIds`/`actorCount == 1` via a genuine
  Hibernate/DB round trip, closing both that gap and the new routing key's lack of real
  exchange/queue/binding coverage. Surfaced (not newly caused) that this sandbox's Testcontainers
  needs `DOCKER_HOST=npipe:////./pipe/docker_engine` set to find Docker — a pre-existing, already-
  documented `server/README.md` Troubleshooting entry, not a new gap.
- **SESSION-19 (`DONE`, 2026-08-19,
  `modules/session/docs/MVP/SESSION-19_NOTIFY_JOINED_PARTICIPANTS_ON_LEAVE.md`):** new
  `session.participant.left` outbox event, fired from `SessionServiceImpl.leaveSession` only on a
  genuine `JOINED`→`LEFT` transition — `previousStatus` is read before the in-place status flip,
  since afterward there's no way to tell which of the three allowed source states the leave came
  from. The `INVITED`→`LEFT` (declining an invite) and `REQUESTED`→`LEFT` (cancelling a request)
  outcomes the same method serves deliberately notify nobody. Recipients: other currently-`JOINED`
  participants, via the existing shared `getParticipantIdsByStatuses`; actor-exclusion was already
  free in `SessionEventProcessor`. Consumer half (`SessionEventsConsumer`) mandatory, not optional —
  its switch drop-and-logs unknown routing keys, so a producer-only change would have written outbox
  rows that silently never became notifications. **Status gate settled at pickup:** the ticket left
  it implicit; explored as possibly `SCHEDULED`-only, then confirmed by the user as
  `(SCHEDULED, ONGOING)` — exactly the shared method's existing behavior, so the event reuses it
  unchanged with **no new gate, no migration, no index change**. Two related questions were raised
  and answered along the way: (1) widening `idx_sessions_scheduled_status_only` to
  `IN (SCHEDULED, ONGOING)` was considered and **rejected** — the notification gate is an in-memory
  check after a `findById` PK lookup and never touches that index; the index's sole query
  (`findSessionsToStart`) is hardcoded to `SCHEDULED` and could never match `ONGOING` rows; and the
  `(SCHEDULED, ONGOING)` case is already served by the unscoped `idx_sessions_status_scheduled_start`
  that V052 deliberately kept alongside. (2) `SESSION-20` is genuinely independent under its
  confirmed scope (remove the gate for the **comment event only**), though its ticket was updated —
  the shared method now has **four** fan-out callers, not the three its text names. **Client gap
  found, filed not fixed:** `getNotificationText` has no case for this type, so it renders the
  generic fallback — and checking that switch revealed `session.status.started` (SESSION-18) has had
  the same gap since it shipped. Both filed together as **CLIENT-NOTIF-3**, honoring this ticket's
  own "no client/UI change" scope. **IT added after the fact (user asked "was IT included?" — it
  wasn't):** the approved plan said none was needed since this ticket changes no authorization
  check, but that read CLAUDE.md too literally — both Spock specs mock their collaborators, so
  nothing proved the real RabbitMQ→gate→DB path for the new routing key. Added
  `sessionParticipantLeftEvent_...notifiesRemainingJoinedParticipantsButNotTheLeaver` to
  `SessionEventsConsumerIntegrationTest` (leaver seeded as a `LEFT` row, the real post-leave state;
  asserts the remaining `JOINED` participant is notified and the leaver isn't). SESSION-18 needed
  nothing — its own `status.started` IT already covers its path. Verification: both module suites
  plus the mandatory `:server:test`, all green (`SessionServiceImplSpec` 85,
  `SessionEventsConsumerSpec` 10, `SessionEventsConsumerIntegrationTest` 4). One `:server:test` run
  failed broadly on `NoClassDefFoundError: Could not initialize class SharedRedisContainer` across
  ITs untouched by this change — attributed at the time to "container contention from three
  back-to-back container-heavy suites". **That explanation was wrong** — SESSION-20 root-caused it
  as intermittent Testcontainers *Docker discovery* failure, amplified by the containers' `static`
  initializers, and fixed it by restarting Rancher Desktop. See `server/README.md`'s Troubleshooting
  section. Not a code regression either way.
- **SESSION-20 (`DONE`, 2026-08-19,
  `modules/session/docs/MVP/SESSION-20_COMMENT_NOTIFICATION_STATUS_GATE_BUG.md`):** bug fix —
  `SessionServiceImpl.getParticipantIdsByStatuses` hardcoded a `(SCHEDULED, ONGOING)` session-status
  gate internally, so a comment on a `COMPLETED` session (post-game recap, which `SessionGate`
  explicitly permits) wrote its outbox row correctly and then fanned out to **zero** recipients.
  Fixed by making the session-status filter an explicit third parameter, with each of the four
  fan-out callers declaring its own set in `SessionEventsConsumer`: `session.comment.created` gets
  `ANY_SESSION_STATUS`, while `participant.joined`/`participant.left`/`status.started` keep
  `(SCHEDULED, ONGOING)` byte-for-byte. **Two alternatives rejected:** a separate
  `getCommentRecipientIds` (two near-identical methods on the cross-domain `-api` contract plus a
  branch in the processor) and removing the gate outright (explicitly out of scope — changes the
  other three events). **No 2-arg overload was kept** — an implicit default is precisely the trap
  the bug came from. `ANY_SESSION_STATUS` is built from `SessionStatus.values()` so a future fifth
  status is included by default, rather than being silently excluded the way `COMPLETED` was.
  **`CANCELLED` resolved at pickup:** it notifies too — the confirmed rule is now "if you can
  comment on it, your comment notifies". **The regression test was verified to actually regress:**
  the old gate was temporarily reinstated and the class re-run, failing exactly the two new
  parameterized cases and passing the other four — necessary because every Spock spec on this path
  mocks the collaborator that was broken (`SessionEventProcessorSpec` mocks `SessionService`,
  `SessionEventsConsumerSpec` mocks the processor), which is how the bug survived three tickets'
  worth of test-writing. Verification: both module suites plus the mandatory `:server:test`, all
  green (`SessionServiceImplSpec` 89, `SessionEventsConsumerSpec` 10,
  `SessionEventsConsumerIntegrationTest` 6). Hit the same intermittent Testcontainers failure
  SESSION-19 did, and **root-caused it this time — SESSION-19's "container contention" explanation
  was wrong.** Testcontainers was intermittently failing Docker *discovery* before any container
  existed; because each container starts from a `static` initializer, the throwing `<clinit>`
  poisons the class for the rest of the JVM, so dozens of unrelated ITs then fail with
  `NoClassDefFoundError` and the single real error is buried. Retrying is provably useless
  (`FAIL_FAST_ALWAYS` latches it), and neither unpinning `docker.client.strategy` nor raising
  `client.ping.timeout` helped. **Restarting Rancher Desktop fixed it** (daemon had 12+ days
  uptime): ~1-in-3 failure rate → 6 consecutive clean runs. A lazy-container-startup code change
  was built and deliberately dropped — it made the failure legible but couldn't prevent it, and the
  cause was environmental. Full write-up in `server/README.md`'s Troubleshooting section; no infra
  ticket filed, since it's a dev-environment issue rather than a repo one.
  **`NOTIFICATION_USE_CASES.md` updated:** NOTIF-1 marked `BUILT` with the correction recorded,
  NOTIF-3 logged retroactively (SESSION-19's write-up referenced that number but no entry existed),
  and **NOTIF-4** filed as a new `CANDIDATE` — fan-out currently notifies participants whose account
  is deactivated, since nothing filters recipients by `isActive`; cross-cutting across every
  trigger, and related to user-impl's U12.
- **SESSION-25 (`DONE`, 2026-09-15,
  `modules/session/docs/MVP/SESSION-25_DISCOVER_SEARCH_AND_FILTER.md`):** server-side search +
  filter on `GET /api/sessions/discover` — 8 new AND-combined optional query params (`title`
  substring, `locationId` exact, `minOpenSlots`, `feeType`+`maxFeeAmountVnd`, `date`,
  `startTimeFilter`+`startTime` compared as a pair, `status`), a new default status list
  (`PREPARING`/`SCHEDULED`/`ONGOING` — supersedes SESSION-4's original `SCHEDULED`-only default;
  intentional, user-confirmed, `ONGOING` discoverable again), a `scheduledStart >= now()` default
  lower bound (skipped when `date`/`startTimeFilter` already narrows it), and a new non-negotiable
  3-level sort (`scheduledStart ASC` → remaining open slots `ASC` → `createdAt ASC`, caller's own
  `Pageable` sort stripped). `findDiscoverSessions` returns `(Session, openSlots)` pairs — a
  correlated-subquery scalar that must be a SELECT-list result variable to be legal in `ORDER BY`
  per JPQL grammar, discarded by the caller since `mapToResponses` independently recomputes
  `participantCount`.
  **Two real bugs found, neither catchable by mocked Spock tests or the H2 `:server:test` suite.**
  (1) Every `(:param IS NULL OR ...)` optional-filter clause needed the `IS NULL` side cast too —
  Postgres's extended query protocol can't infer a bare placeholder's type from `IS NULL` alone,
  regardless of the same named parameter being fully typed elsewhere in the query; caught live via
  `:server:bootRun` against real Postgres, failing with `"could not determine data type of
  parameter $N"`. (2) After the user pushed on "do we have enough IT?" and a new permanent IT test
  (`SessionDiscoverIntegrationTest`, 27 cases) was added, a **systemic timezone bug** surfaced: this
  app's `hibernate.jdbc.time_zone: UTC` shifts stored timestamps on write but only reapplies that
  shift on plain attribute reads — any `CAST`/`EXTRACT` applied directly to `scheduledStart` reads
  the raw, wrong value (confirmed: an `18:00`-local session's `EXTRACT(HOUR FROM ...)` returned
  `11`; an early-morning session's `CAST(... AS date)` returned the previous calendar day). Original
  design (splitting `scheduledStart` into separate columns, benchmarked and rejected in favor of
  `CAST`, filed as follow-up **SESSION-30**) turned out to have picked between two *correctness
  bugs*, not a performance tradeoff — **SESSION-30 is now superseded**. Fixed `date` via a half-open
  `[dayStart, dayEnd)` range (no cast, matching SESSION-27's existing pattern) and `startTime` via
  `EXTRACT` + a JVM-offset `MOD` correction in `SessionServiceImpl`, after three earlier
  time-typed/string-typed comparison attempts each failed differently (wrong rows, a
  `"cannot cast bytea to time"` error, then silently-wrong rows again even via plain text
  comparison — isolated to Hibernate's translation via a raw psql `PREPARE`/`EXECUTE` proving the
  same comparison is correct outside Hibernate/JDBC). Full mechanism in `SessionRepository
  .findDiscoverSessions`'s Javadoc. The **same timezone bug was found already shipped** in
  SESSION-27's `findHistoryDateCounts` — not fixed here (different ticket), filed as **SESSION-31**.
  Green: `session-impl` (expanded `discoverSessions` Spock coverage) + `SessionDiscoverIntegrationTest`
  (27 IT cases, real H2 round trip, including dedicated regression cases for both bugs) +
  `:server:test` (full suite) + repeated live end-to-end verification against real dev Postgres as
  each bug was found and fixed, including the exact previously-wrong boundary values. No migration.
- **SESSION-31 (`SUPERSEDED`, 2026-09-16,
  `modules/session/docs/MVP/SESSION-31_HISTORY_DATE_COUNTS_TIMEZONE_BUG.md`):** a JVM-offset
  correction fix for `findHistoryDateCounts` (the native query behind
  `GET /api/sessions/history?dateCount`) was implemented and fully verified — every
  `CAST(s.scheduled_start AS date)` shifted by `CAST(:zoneOffsetSeconds AS INTEGER) * INTERVAL '1'
  SECOND` before truncation, `GROUP BY` switched to the `sessionDate` output alias to work around H2
  not recognizing two separately-numbered bind placeholders for the same named parameter as the same
  GROUP BY expression, verified against both H2 and real dev Postgres (`:server:test` 232/232) —
  then **deliberately reverted before merge**. A follow-up discussion right after it landed asked why
  the correction uses the *server's* JVM zone at all, surfacing that `scheduledStart` carries no
  timezone information anywhere on the wire; rather than ship a fix that would need redoing once
  that deeper question was resolved, the point-fix was dropped in favor of a root-cause redesign
  (below). SESSION-31's own bug diagnosis stays fully accurate — only the fix approach changed.
- **SESSION-32 (`DONE`, 2026-09-16,
  `modules/session/docs/MVP/SESSION-32_LOCATION_TIMEZONE_DESIGN.md`):** the deeper-question
  discussion above, captured as a design doc and then split into concrete tickets rather than left
  open-ended. New cross-cutting doc `documentation/md/LOCATION_TIMEZONE_DESIGN.md`: give `Location`
  a real IANA timezone, store `Session.scheduledStart` as a true instant (`TIMESTAMPTZ`) instead of a
  naive `LocalDateTime`, and use two different zones for two different purposes — the **location's**
  zone for canonical date bucketing (so a shared event has one agreed date) and the **caller's own**
  zone for time-of-day search filters (so `/discover`'s `startTime` means the caller's own clock). A
  location-less (`PREPARING`/standalone) session falls back to the creator's own browser zone
  (`Intl.DateTimeFormat()`, confirmed permission-free) at creation time, captured in a new
  `originZoneId` column. Includes a worked cross-zone example (04:00 at a UTC+7 location ≡ 05:00 for
  a UTC+8 caller, same real instant), a `TIMESTAMP`-vs-`TIMESTAMPTZ` example verified live against
  real Postgres, and the `AT TIME ZONE` query mechanics that replace every hand-derived
  `zoneOffsetSeconds`/`EXTRACT`+`MOD` correction. Split into 5 tickets: **LOC-4** (location timezone
  field), **SESSION-33** (`scheduledStart` → true instant + `originZoneId` fallback), **SESSION-34**
  (rewrites `findHistoryDateCounts`, supersedes SESSION-31), **SESSION-35** (rewrites `/discover`'s
  `date`/`startTime`, partially supersedes SESSION-25's correction), **CLIENT-SESSION-24** (client
  submits offset-aware `scheduledStart` + browser zone). Several sub-decisions remain genuinely open
  and are flagged on their owning ticket rather than guessed at (location-vs-creator-zone precedence
  once a `PREPARING` session's location is attached later, migration/backfill for existing zone-less
  data, big-bang vs. incremental rollout).
- **LOC-4 (`DONE`, 2026-09-16, `modules/location/docs/MVP/LOC-4_LOCATION_TIMEZONE.md`):** first
  implementation ticket off SESSION-32's design — `Location` gains a real, nullable IANA `timezone`
  (`V068`), auto-derived from `latitude`/`longitude` via `net.iakovlev:timeshape` (an offline
  point-in-polygon lookup against the bundled timezone-boundary dataset, no network call, no API
  key). `latitude`/`longitude` stay optional exactly as before (an earlier draft considered making
  them required; rejected). Best-effort by design: no coordinates, or coordinates matching no
  timezone polygon, both leave `timezone` null — never rejected, never defaulted. Verified
  empirically (not assumed) that the bundled dataset gives full global coverage including oceans and
  poles via nautical `Etc/GMT±N` zones and Antarctica claims, so a genuinely empty result in practice
  only surfaces for physically invalid coordinates — corrected the ticket's original
  "ocean/Antarctica → null" framing once tested against the real library. **Real production incident
  during Phase 5:** `TimeZoneEngine.initialize()`'s memory cost caused `OutOfMemoryError: Java heap
  space` across `:server:test`'s many Spring contexts when wired as a normal eager singleton bean —
  `@Lazy` didn't help (target class is `final`, blocking CGLIB proxying; moving `@Lazy` to the
  non-final wrapping component still didn't defer in practice for reasons not fully isolated), so
  `LocationTimeZoneResolver` now self-manages a double-checked-locking lazy field instead of relying
  on Spring/CGLIB laziness at all. Also had to bump `commons-lang3` to 3.18.0+ in both
  `location-impl` and `server`'s build files — Spring Boot's BOM default (and `server`'s own
  pre-existing explicit 3.14.0 pin) conflicted with `timeshape`'s `commons-compress` transitive
  dependency needing a newer method. Verified live end-to-end against real dev Postgres: a real
  `POST /api/locations` call with real Ho Chi Minh City coordinates correctly returned
  `"timezone":"Asia/Ho_Chi_Minh"`. No client change (additive, nullable, no current consumer). Green:
  location-impl (34 tests) + `:server:test` (231, only the 6 pre-existing SESSION-22 RabbitMQ-flake
  failures, confirmed unrelated via isolated re-run).
- **SESSION-33 (`DONE`, 2026-09-17,
  `modules/session/docs/MVP/SESSION-33_SCHEDULEDSTART_TRUE_INSTANT.md`):** second implementation
  ticket off SESSION-32's design — `Session.scheduledStart`/`scheduledEndAt` become `Instant`/
  `TIMESTAMPTZ` (`V069`) instead of a naive `LocalDateTime`; new nullable `originZoneId`, captured
  only for a session created with no `locationId` yet. Two user decisions resolve SESSION-32's open
  precedence question: `originZoneId` **stays pinned forever** once captured — a location attached
  later via `updateSession` never overrides it for `/history?dateCount`'s calendar-date bucketing
  (SESSION-34's future `COALESCE(origin_zone_id, location.timezone)`) — and this only ever affects
  that server-side bucketing, never how a session's own time displays to any viewer (always the raw
  UTC instant, rendered client-side identically either way). `CreateSessionRequest`/
  `UpdateSessionRequest.scheduledStart` becoming offset-aware is an **intentional, non-additive
  contract break** — today's client (bare, offset-less strings) will 400 on session create/update
  until **CLIENT-SESSION-24** ships. Real necessary addition found during implementation, not in the
  original ticket text: `SessionGenerationService` gained a `LocationService` dependency (batch
  `getLocationsByIds`, no N+1) to resolve an auto-generated recurring session's zone from its
  always-present recurrence location, falling back to the JVM's zone only when that location's own
  timezone is null. `/discover`'s `startTimeFilter` correction (SESSION-25) is now reverse-engineering
  a write-side bug this migration removes — re-verified live rather than left as an unverified
  assumption (all 27 `SessionDiscoverIntegrationTest` cases still green), but it works only because
  pgjdbc's session `TimeZone` happens to match the JVM's zone on this deployment, not structurally —
  SESSION-35's job to fix properly. Green: session-impl (162 tests) + `:server:test` (231 tests, 0
  failures).
- **SESSION-34 (`DONE`, 2026-09-17/18,
  `modules/session/docs/MVP/SESSION-34_HISTORY_DATE_COUNTS_AT_TIME_ZONE.md`):** third implementation
  ticket off SESSION-32's design, and the actual fix SESSION-31 was chasing — `findHistoryDateCounts`
  rewritten to bucket by an explicit `AT TIME ZONE` conversion, retiring the reverted
  `zoneOffsetSeconds` point-fix entirely. **Scope changed mid-implementation** (see the ticket file's
  own "Scope change" section): the original design (location/origin-zone bucketing, per SESSION-32's
  design doc) was built, tested, and verified against real Postgres, then replaced before this ticket
  closed — a real objection surfaced that a *personal* history view reads oddest when a date is
  pinned to somewhere the viewer no longer is (a session played in one timezone, viewed later from a
  very different one, can even bucket onto a date that's still "tomorrow" from the viewer's own
  current moment). Final design: buckets by a new optional `viewerZoneId` query param (the caller's
  own current zone), falling back to a fixed `"UTC"` when omitted (every caller today, until
  **CLIENT-SESSION-24** ships — its scope extended to send this). This made `Session.originZoneId`
  (SESSION-33) pointless — it had exactly one consumer, this query's original design — so it was
  **fully removed** (new migration `V070`, since `V069` had already merged; `Session.originZoneId`,
  `CreateSessionRequest.originZoneId`, and the capture logic in `createSession` all removed;
  SESSION-33's own ticket file carries a Delta note). The removal also eliminated the native SQL
  `LEFT JOIN locations` the original design needed — `session-impl` no longer touches `location-impl`'s
  tables at all for this query, resolving a cross-domain concern raised mid-review. **Two real
  H2-vs-Postgres divergences found and fixed along the way, not guessed:** (1) H2 2.2.224's
  `CAST(timestamptz AT TIME ZONE zone AS date)` silently re-normalizes through the JDBC session's own
  default zone instead of preserving the shifted wall-clock fields real Postgres does — fixed via
  `TO_CHAR(x AT TIME ZONE zone, 'YYYY-MM-DD')` instead of a direct `CAST`; (2) `GROUP BY` on that same
  repeated expression failed only through Hibernate's native-query path with `Column "..." must be in
  the GROUP BY list`, despite matching the `SELECT` list exactly (not reproducible via a hand-written
  JDBC `PreparedStatement` sending identical SQL — root cause not fully isolated) — fixed with
  `GROUP BY 1` (ordinal), sidestepping expression-equivalence checking entirely. Both verified
  correct on H2 and a real-Postgres reproduction. Documented in `session-impl/CLAUDE.md`'s gotchas
  (two new bullets). Reviewed the other 5 `scheduled_start`-touching queries; none needed `AT TIME
  ZONE` treatment. No client change — wire contract additive/backward-compatible. Also filed
  **SESSION-36** (a pre-existing, unrelated test flake found while re-running the suite — see below).
  **"Do we have enough IT?" asked directly after this ticket was first called done — found two real
  gaps, same as SESSION-25's own precedent:** (1) `V069`/`V070` had never actually been run against
  real Postgres at all (only temp-table *reproductions* of the query shape) — `scheduled_start` was
  still `timestamp without time zone` on the real dev container; fixed by actually booting the app
  against it (Liquibase applied both cleanly) and doing a real HTTP round trip through the running
  app end-to-end; (2) four real scenarios had no IT coverage — merging two different-UTC-date
  sessions into one bucket under a shared zone (the only test proving `GROUP BY 1` actually
  re-aggregates), `before` combined with `viewerZoneId`, a real DST transition boundary, and
  `dateCount` including a group-linked session. All 4 added. Green: session-impl (165 tests, 1
  unrelated flake) + `:server:test` (239 tests, 0 failures on a clean run; 9 failures on one run all
  traced to the already-documented SESSION-22 RabbitMQ flake, confirmed via isolated re-run).
- **SESSION-35 (`DONE`, 2026-09-18,
  `modules/session/docs/MVP/SESSION-35_DISCOVER_CALLER_ZONE_FILTERS.md`):** fourth implementation
  ticket off SESSION-32's design — `discoverSessions`' `date`/`startTime` filters now evaluate
  against a caller-supplied `viewerZoneId` (same optional/`ZoneId.of(...)`-validated/`"UTC"`-
  fallback param SESSION-34 already established for `/history?dateCount`) instead of the JVM's own
  zone, via a single shared `SessionServiceImpl.resolveZone` helper. `date`'s day-boundary fix
  needed no query change at all — it's a plain `Instant` range built service-side — but `startTime`
  kept its pre-existing `EXTRACT`+offset-shift correction (now sourced from the caller's zone), not
  a real per-row `AT TIME ZONE` conversion: HQL has no such operator, and the Postgres
  function-call passthrough (`function('timezone', :zone, s.scheduledStart)`) that compiles cleanly
  fails at execution against H2 (`Function "timezone" not found` — new gotcha documented in
  `session-impl/CLAUDE.md`). Leaves an accepted, documented residual gap: a DST-observing
  `viewerZoneId` is only correct when the candidate session's date falls in the same DST season as
  the request. **Scope grew mid-implementation** (user call, 2026-09-18): `getUpcomingSessions`'
  `date` and `getSessionHistory`'s `date` shared the exact same JVM-zone day-boundary bug (already
  flagged as an unnamed placeholder in both their own Javadocs) — fixed both in this same ticket
  with the identical one-line pattern rather than filing separate tickets, since it was already
  touching this bug class. `/upcoming` gains `viewerZoneId` for the first time; `/history?date`
  widens to accept it (previously only valid alongside `dateCount`). **Open question resolved:**
  `/discover` reuses `viewerZoneId`'s exact name/shape rather than diverging — one zone param
  across every zone-aware listing endpoint. **Consumer census run for the scope-added endpoints:**
  no live client code calls `/upcoming` or `/history?date` today — the only references are
  still-`TODO` **CLIENT-SESSION-23** (builds those calls) and **CLIENT-SESSION-24** (already
  scoped to send `viewerZoneId` to `/discover`/`/history?dateCount`) — so nothing broke, but
  **CLIENT-SESSION-24's scope was updated** (not just noted) to also cover `/upcoming?date` and
  `/history?date` once CLIENT-SESSION-23 wires those calls up.

  **Scope grew a second time, same day:** `/discover`'s `date` param made **required** (was
  optional since SESSION-25), per direct user instruction given after the above shipped.
  **Consumer census run before implementing** (mandatory per API Change Discipline) found a real,
  live, already-shipped consumer this time — `client/src/features/session/hooks
  /useDiscoverSessions.ts` (CLIENT-SESSION-6's Discover panel + rail-triggered modal) calls
  `/discover` with no `date` at all, a general "browse every upcoming session" view. Flagged to the
  user before proceeding; **user chose to proceed anyway and fix the client too.** A second,
  non-obvious consequence was also surfaced and confirmed before implementing: `startTimeFilter`
  previously worked *without* `date` ("any day, just this time-of-day"), which a required `date`
  eliminates entirely (the two are ANDed), not just multi-day Discover browsing. Implemented:
  controller `date` now plain-required (`MissingServletRequestParameterException` → existing 400
  handling); the now-dead `viewerZoneId`-without-`date`/`startTimeFilter` 400 removed; service's
  `now()`-default `lowerBound` (for the now-impossible "neither date nor startTimeFilter" case)
  always `null`, repository param/query left in place (harmless always-taken `IS NULL` branch, not
  worth the churn of removing a parameter from an otherwise-untouched query). Client:
  `useDiscoverSessions` now always sends the browser's today (`date-fns` `format`, same pattern
  `groupSessionsByDate` uses); `sessionKeys.discover` gained a date segment. **Follow-up ticket
  filed** (not just noted): **CLIENT-SESSION-25** (`client/docs/BACKLOG_MVP.md`, `TODO`) — a real
  date picker to undo the "today only" narrowing; **CLIENT-SESSION-6**'s own file got a Delta note
  recording the regression. Tests: `SessionServiceImplSpec` call sites needing a real `date` now
  fixed, one test (viewerZoneId-without-date/startTimeFilter) removed as no-longer-reachable;
  `SessionDiscoverIntegrationTest` rewritten across the board (every request needs `date`; two
  now-impossible-scenario tests removed; the "startTimeFilter regardless of date" test rewritten to
  same-date fixtures; new `date_isRequiredRejectsBeingOmitted`). **"Do we have enough IT?" asked
  directly after — found two real gaps, same as SESSION-25/27/34's own precedent:** no test proved
  `startTimeFilter` actually stopped matching "any day" (every rewritten test only used same-date
  fixtures, so it'd pass even if the new `date` AND were silently broken) — added
  `startTimeFilter_excludesAMatchingTimeOfDayOnADifferentDateThanTheRequiredDate`; and `date`'s own
  exclusion behavior was never directly proven even before this ticket (`dateFilter_*` tests only
  ever saved the one expected match, no distractor on another day) — added
  `dateFilter_excludesASessionOnADifferentDate`. Both added and green. Green: `session-impl`
  (173 tests) + `SessionDiscoverIntegrationTest` (30 tests, up from 28) +
  `SessionListingIntegrationTest` (existing, unaffected), both against real Postgres via
  Testcontainers + client `tsc -b` clean + targeted Vitest (47 tests across
  `useAddSportProfile`/`MatchesPage`/`useMatchesPageData`/`HomeFeedPage`/`FriendsPage`) +
  `matches-journey.spec.ts` E2E (3 tests). A full `:server:test` run could not complete this
  session — Docker Desktop/Hyper-V became unreachable on the dev machine mid-session (`failed to
  connect to the backend: timed out dialing Hyper-V socket`), confirmed via `docker ps` failing
  outright, not a code issue; the two classes this ticket actually touches were verified green both
  in isolation and together before that outage.
- **SESSION-36 (`DONE`, 2026-09-19,
  `modules/session/docs/MVP/SESSION-36_FLAKY_COMPUTENEXTOCCURRENCE_TIME_OF_DAY_TESTS.md`):**
  `SessionGenerationServiceSpec`'s `computeNextOccurrence` tests derived expectations from
  `LocalTime.now()`/`LocalDate.now()` at test-run time instead of a fixed clock — two different tests
  in the same group were observed failing at different points across a midnight boundary during
  SESSION-34's own repeated test runs, confirmed unrelated to that ticket's changes via `git diff`.
  **Fixed test-only, no production change** — a `Clock`-injection design (new `ClockConfig` bean +
  `Clock` field on `SessionGenerationService`) was drafted and walked through in discussion, then
  rejected once traced through: the actual bug is entirely in how the tests *construct* their
  fixtures (`LocalTime.now() ± N hours` wraps around midnight — e.g. `00:30 - 1h = 23:30`, a
  *later*-looking same-day clock face that silently inverts the intended before/after comparison),
  not in `computeNextOccurrence`'s own logic, which is only ever called with a real, fixed
  recurrence time in production. A `LocalDateTime`-based correction was also considered and traced
  through concretely (rolls the date back correctly, but the corrected date has to be discarded
  again since the method only accepts a bare `LocalTime`; worse, deriving the test's `dayOfWeek`
  from that same shifted reference silently drifts onto a different weekday in exactly the edge
  window, making the test pass while quietly testing the wrong branch instead of flaking). Final
  fix: replace the arithmetic with fixed boundary constants — `LocalTime.MIDNIGHT` (never after any
  real `now()` for the whole day) and `LocalTime.MAX` (never before any real `now()` for the whole
  day) — deterministic for 100% of real run times, zero production impact. Green:
  `session-impl` (full module suite) + `:server:test` (confirmed via a fresh `UP-TO-DATE` result
  that the prior full green run, 248 tests, still stands — this change touches only `session-impl`'s
  test sources, which `:server:test`'s inputs don't depend on).
- **SESSION-37 (`DONE`, 2026-09-21,
  `modules/session/docs/MVP/SESSION-37_DISCOVER_OPEN_ENDED_DATE_FLOOR.md`):** scope went through
  several redesigns (documented in the ticket's own history) before landing on a final,
  user-decided shape backed by a real performance investigation (new ADR
  `documentation/md/adr/DISCOVER_SCHEDULED_START_FILTER_ADR.md` — real `EXPLAIN ANALYZE` evidence
  across ~10 query variants, a `startTimeFilter`-per-row-function-cost finding, and a resolved index
  design). **Final scope, built:** new `Session.isPublic` column (`V071`, standalone → `true`,
  group → `false`, replaces `groupId IS NULL` as Discover's predicate — not exposed on
  `SessionResponse`, user decision); redesigned partial index (`idx_sessions_sport_id_standalone`'s
  predicate becomes `is_public = true`, same columns — a second index the user proposed was checked
  against real `SessionGenerationJob` consumers and dropped as unnecessary); `/discover` reverts to
  a **single required** `date` (not the intermediate `List<LocalDate>` design) with a smart
  today/future floor (a past date silently clamps to today's `now()` floor), `startTimeFilter`/
  `startTime` independently optional (`startTime` alone defaults `AFTER_OR_EQUAL`; unpaired
  `startTimeFilter` silently ignored), page size default `20`→`10`; `status` drops `ONGOING` from
  the default (an explicit `ONGOING` is stripped, not a 400 — falls back to the default only if
  stripping empties the list). **The "browse many days" job that motivated this ticket's earlier
  redesigns moved to a new, separate ticket — SESSION-39** (`SessionCount`, a `List<LocalDate>`
  count-only endpoint, capped at 8 dates/400 over, sharing `/discover`'s filter set as a live query
  specifically to avoid a caching design's caller-specific-filtering problem the ADR had gotten
  stuck on). Also produced **SESSION-40** (`getSession` has no visibility gate at all — found while
  scoping this ticket, unrelated to its actual scope, filed separately), a delta note on client
  **CLIENT-SESSION-25** (SESSION-39's counts could enhance its date picker, not required for it),
  and a new client follow-up **CLIENT-SESSION-26** (Discover's page-size drop from 20→10 exposed
  that the Discover grid has no "load more" pagination UI at all — consumer census finding at
  pickup, filed rather than left unbuilt). Fixed 5 other IT fixture files that build `Session`
  directly, bypassing `createSession`, and so needed an explicit `.isPublic(...)` for the new
  `NOT NULL` column — found only by a full `:server:test` run, not any mocked unit test. Green:
  `session-impl` (full Spock suite) + `:server:test` (full suite, 0 failures) + live verification
  of `V071` against real dev Postgres (migration applied cleanly, `is_public` confirmed `NOT NULL`,
  index predicate confirmed via `pg_indexes`, and `EXPLAIN` with `enable_seqscan = off` confirmed
  the planner can actually use the swapped index for discover's query shape).
- **SESSION-38 (`DONE`, 2026-09-21,
  `modules/session/docs/MVP/SESSION-38_EVENT_DRIVEN_GROUP_SESSION_GENERATION.md`):** replaced the
  hourly full-group-scan sweep (`SessionGenerationJob.generateUpcomingSessions`, removed entirely)
  with three direct triggers sharing one extracted `SessionGenerationService.generateForConfigs`:
  a `GROUP_RECURRING` session completing (`closePastSessions`, batched per page, no `group-api` call
  for a standalone-only batch), `updateGroupRecurrence` saving a complete rule, and — **scope added
  at pickup, user decision** — `updateGroupSettings` turning `autoGenerateSessions` on while a
  complete rule already exists (closes a real gap: that toggle lives in a separate method from the
  recurrence editor). New `group-api` batch method `getGroupRecurrenceConfigsByGroupIds`; new
  `session-api` method `generateNextOccurrenceForGroup`; `group-impl` depends on `session-api` for
  the first time, forming a real (Spring bean, not Gradle) cycle with `session-impl`'s existing
  `group-api` dependency, fixed with `@Lazy` on `GroupServiceImpl`'s new field — same precedent as
  its existing `postService` field. Cancellation-triggered generation explicitly deferred (no
  gap beyond what already existed); a failed generation attempt is isolated (logged, doesn't fail
  the caller) but has no retry backstop now that the sweep is gone — filed as **SESSION-41**, per
  user request. **Two real, pre-existing production bugs found and fixed** by this ticket's own IT
  coverage — the first non-mocked exercise of this code path against a real transactional DB: (1)
  auto-generated sessions never created their required companion `SESSION_POST`, so every real
  insert here has silently failed with a NOT NULL violation since V051 (SESSION-10) shipped, masked
  as a "benign race" by an overly-broad catch block; (2) a caught exception inside a Spring
  participating transaction still marks it rollback-only — the original try/catch-only
  failure-isolation design didn't actually work, fixed with
  `@Transactional(propagation = REQUIRES_NEW)` on `generateForConfigs`. Also fixed 3 unrelated
  pre-existing test-timing flakes in `SessionDiscoverIntegrationTest` (`now().plusHours/minusHours`
  crossing midnight; `LocalTime.MAX` not round-tripping reliably through H2's nanosecond precision).
  New `GroupSessionGenerationIntegrationTest` (real `@SpringBootTest`) proves the `@Lazy` wiring
  starts cleanly and the full chain actually creates a session. **Follow-up IT pass (2026-09-22,**
  **user request — "all features should be covered by IT," now also in CLAUDE.md's Testing**
  **section):** closed 4 more real gaps — `updateGroupSettings`'s own happy path, calling
  `updateGroupRecurrence` twice creating only one session, `closePastSessions` batching two
  *different* groups in one page, and a new `GroupSessionGenerationFailureIsolationIntegrationTest`
  (one `@MockBean` collaborator to force a real failure, everything else real) — which immediately
  found a **third, deeper instance of bug (2)**: `generateNextOccurrenceForGroup` was itself
  `@Transactional`, re-poisoning the caller's transaction one level above where `REQUIRES_NEW`
  already stopped it once. Fixed by dropping that annotation (both its calls already manage their
  own transactions). Green: `session-impl` + `group-impl` (full Spock suites) + `:server:test`
  (full suite, 262 tests, 0 failures).
- **SESSION-40 (`DONE`, 2026-09-22,
  `modules/session/docs/MVP/SESSION-40_GETSESSION_MISSING_VISIBILITY_GATE.md`):**
  `GET /api/sessions/{sessionId}` was ungated entirely — any authenticated user could read any
  session's full details, including a private group's, since `callerId` was only ever used to
  resolve `callerParticipation`, never to gate access. New `SessionDetailGate implements
  ResourceGate<Session>`, deliberately kept separate from `SessionGate` (which gates comments/likes
  with a different, purely relationship-based rule): visible if `isPublic`, or (standalone) the
  caller holds a `JOINED`/`REQUESTED`/`INVITED` participant row, or (group-linked) the caller is a
  group member — availability-gated first on the parent group still being active, same rule
  `SessionGate.isAvailable` uses. Today every standalone session has `isPublic=true` and every
  group-linked session has `isPublic=false` (set at creation from `groupId == null`), so the formula
  currently collapses to "standalone stays fully open" (no regression) and "group-linked requires
  membership" (the actual fix) — both the `isPublic` branch and the standalone participant-status
  clause are forward-compatible pieces that only start mattering once a private standalone session
  or a public group-linked session can actually exist. **Scope change at pickup (user decision):
  `getGroupSessions` brought into scope** (originally explicitly out of scope) and tightened to
  **member-only regardless of the group's own public/private flag** — closes a real gap the original
  ticket text didn't call out: a *public* group's sessions were listable by any authenticated user,
  not just members. Widened from `GroupService.getGroup(groupId, currentUserId)` (private-only gate)
  to `GroupService.isGroupMember`, thrown as `BadRequestException` uniformly for a
  non-member/non-existent/inactive group (same convention `joinSession`'s own membership check
  already uses in this class — deliberately not distinguishing "doesn't exist" from "exists but you
  can't see it", unlike `getGroup`). Consumer census: no client flow depended on non-member access to
  either endpoint — Discover's standalone `isPublic=true` flow stays fully open, and
  `useGroupSessionsForGroups` (the only real caller of the group-sessions hook) only ever queries
  groups the caller already belongs to. Green: `session-impl` full Spock suite (new
  `SessionDetailGateSpec`, 11 cases, mirroring `SessionGateSpec`'s style; `SessionServiceImplSpec`'s
  existing `getSession`/`getGroupSessions` cases updated for the new gate delegation) + new
  `SessionAccessGateIntegrationTest` (13 real `MockMvc`+H2 cases covering the full matrix across both
  endpoints) + full `:server:test` (0 failures).
- **SESSION-39 (`DONE`, 2026-09-22,
  `modules/session/docs/MVP/SESSION-39_SESSION_COUNT_ENDPOINT.md`):** new
  `GET /api/sessions/discover/counts` — per-date counts of `discoverSessions`-shaped results across
  a date list (capped at 8, 400 over) or the default today+7-days window, no pagination, every date
  backfilled to `count=0` when the query's `GROUP BY` omits it. Shares `/discover`'s entire filter
  set except `date`/pagination — a live query, never a cache, so counts stay accurate against what
  `/discover` would actually show on drill-down. **Scope change at pickup (user decision):**
  `locationId` becomes a **multi-value, OR-combined** filter (`List<Long>`, repeated param), unlike
  `/discover`'s single-value exact match; `sportId` stays single-value. New native
  `SessionRepository.findDiscoverDateCounts` — the ADR's benchmarked "Query C" shape (`AT TIME
  ZONE`+`TO_CHAR`+ordinal `GROUP BY 1`, same as `findHistoryDateCounts`) combined with
  `discoverSessions`' own `MOD`-based `startTimeFilter` mechanism, kept deliberately over an
  unverified direct `AT TIME ZONE` extraction (user call: "duplicate with ADR query C first").
  Re-verified the ADR's flagged open question — Query C's plan against the new
  `idx_sessions_sport_id_standalone` (SESSION-37) — against real dev Postgres, seeded with 1,000
  synthetic rows in a rolled-back transaction (same methodology as the ADR's own §0c): `sport_id =
  <single value>` uses the index directly (0.92ms); `sport_id IN (<3 values>)` falls back to a
  different index with a post-filter (1.97ms) — both fast, confirms the ADR's finding transfers
  cleanly. Extracted two helpers shared with `discoverSessions` (`resolveEffectiveSportIds`,
  `resolveStartTimeFilter`) as a refactor, no behavior change to that method. No explicit `isActive`
  check added — matches `/discover`'s own existing precedent (U12 gap), user decision at pickup.
  Client follow-up already tracked via `CLIENT-SESSION-25`'s own Delta (updated with the shipped
  contract) rather than a new ticket. Green: `session-impl` (9 new Spock cases) + new
  `SessionDiscoverDateCountsIntegrationTest` (10 IT cases, real `MockMvc`+H2) + `:server:test`
  (full suite, 1m48s, 0 failures). **Post-completion addendum, same session (user-directed):**
  `/discover`'s own `locationId` widened to the same multi-value/OR-combined shape (was diverging
  from `/discover/counts`'s — no other backend caller, client doesn't send `locationId` today,
  compatible as-is); `isPublicFilter_excludesAGroupLinkedSession` (here and in the pre-existing
  `SessionDiscoverIntegrationTest`) renamed and strengthened with a public group-linked fixture,
  proving the gate is genuinely `is_public`, not `group_id IS NULL` — future-proofs against
  `Session.isPublic`'s own documented "a group session becoming independently public is a real
  future feature" note. Green: full Spock suite + both discover IT classes (47 tests) +
  `:server:test`.
- **SESSION-42 (`DONE`, 2026-09-22,
  `modules/session/docs/MVP/SESSION-42_DISCOVER_PARTICIPANT_EXCLUSION_AND_REQUESTED_ENDPOINT.md`):**
  `/discover`/`/discover/counts`'s caller-exclusion widened from `JOINED`-only to also exclude
  `REQUESTED`/`INVITED` — a session the caller already asked to join or was invited to no longer
  surfaces as newly discoverable. Required a genuinely new repository param
  (`excludedParticipantStatuses`), not a widened existing one: `findDiscoverSessions`'s
  `:joinedStatus` param also feeds the `openSlots`/`minOpenSlots` capacity subqueries, which must
  stay `JOINED`-only or capacity would be undercounted. New `GET /api/sessions/requested` — "my
  pending requests," standalone or group-linked, `REQUESTED`-only, needed **zero new repository
  code** (`findUpcomingSessions` was already generic over `participantStatuses`, reused with
  `List.of(REQUESTED)`). **Scope correction at pickup:** status filter widened from the originally
  filed `PREPARING/SCHEDULED` to `PREPARING/SCHEDULED/ONGOING` (matching `/upcoming`) after
  verifying no code path clears a `REQUESTED` row when a session starts — a stale `REQUESTED` row
  surviving into `CANCELLED`/`COMPLETED` is a documented, accepted known gap, not fixed here.
  Client `e2e/mocks/handlers/sessions.ts`'s `/discover` MSW handler widened inline in the same
  change to keep matching the real contract. Green: `session-impl` full Spock suite (23 existing
  `discoverSessions`/`getSessionDiscoverDateCounts` call-arg assertions updated, 2 new
  `getRequestedSessions` tests) + `SessionDiscoverIntegrationTest`/
  `SessionDiscoverDateCountsIntegrationTest`/`SessionListingIntegrationTest` (new REQUESTED/INVITED
  exclusion + `/requested` coverage, 89 tests combined) + full `:server:test` (0 failures) + client
  `tsc -b` clean + `matches-journey.spec.ts` e2e re-verified against the widened mock.
- **SESSION-43 (`DONE`, 2026-09-24,
  `modules/session/docs/MVP/SESSION-43_UPCOMING_AND_HISTORY_SPORTID_FILTER.md`):** `sportId` on
  `GET /sessions/upcoming` (**optional** — the all-sports `UpcomingMatches` rail needs one
  unfiltered call) and `GET /sessions/history` (**required**, both the `date=` list and the
  `dateCount=` counts shape, so counts/`hasMore`/`before` agree with the lists; `sessions.sport_id`
  is `NOT NULL`, so no optional-param guard there). Plain equality, deliberately **no**
  active-`UserSportProfile` gate like `/discover`'s — these are scoped by the caller's own
  participant row. Filed and built as the backend blocker for client CLIENT-SESSION-23's
  sport-scoped Upcoming/History sections. `/history` going required is a deliberate breaking
  change (no client caller existed). Green: `SessionServiceImplSpec` (169, 6 new), 
  `SessionListingIntegrationTest` (48; all 28 existing `/history` requests updated to send
  `sportId`, 9 new sport-filter cases) + full `:server:test` (0 failures) + live check against
  real dev Postgres (the `/upcoming` optional cast is H2-untestable) — recorded in the ticket.
- **SESSION-29 (`TODO`, documentation only, 2026-09-15,
  `modules/session/docs/MVP/SESSION-29_OLD_HISTORY_STORAGE_RETENTION_CONCERN.md`):** old
  `CANCELLED`/`COMPLETED` session storage raised as a concern alongside SESSION-28 — a naive
  "exclude sessions older than a month from the index" doesn't work (Postgres partial-index
  predicates must be `IMMUTABLE`, so a moving `now() - interval` cutoff is rejected outright, and
  wouldn't self-update even if allowed). Documented the three real options (a rolling
  scheduled-rebuild partial index; table partitioning by date, the only one that bounds real table
  storage too; an actual retention/archival policy, which directly caps how far back SESSION-27's
  `/history?dateCount`+`before` cursor can page — a product decision, not a performance one) without
  picking one — no real usage/storage data yet since `/upcoming`/`/history` just shipped. User asked
  to document and revisit later rather than scope now.
- **SESSION-28 (`DONE`, 2026-09-15,
  `modules/session/docs/MVP/SESSION-28_SESSION_PARTICIPANTS_USER_STATUS_INDEX.md`):** index
  cleanup found while reviewing every `sessions`/`session_participants` index right after SESSION-27
  shipped, in two parts. **Part 1** — `V066__drop_redundant_session_indexes.sql` drops
  `idx_sessions_group_id`/`idx_session_participants_session_id`, both fully redundant with the
  `unique_group_session_start (group_id, scheduled_start)`/`unique_session_user (session_id,
  user_id)` composite unique indexes already leading with the same column since `V031`/`V032`
  (SESSION-1) — Postgres's leftmost-prefix rule gives identical single-column lookup coverage from
  the composite index alone. `idx_sessions_created_by`/`idx_sessions_location_id` reviewed too
  (the former's only query consumer was SESSION-27's own removed `/mine`; the latter has no query
  consumer found by grep) but **kept, not dropped** per explicit user decision — neither was
  confirmed unused against real `pg_stat_user_indexes`, only a static code grep. **Part 2** —
  `V067__add_session_participants_user_id_joined_partial_index.sql` adds a partial index,
  `session_participants(user_id) WHERE status = 'JOINED'` (user picked this over a full
  `(user_id, status)` composite): traced all 7 repository methods/5 service methods/5 endpoints
  that filter this table by `(user_id, status)` before building — 5 are `JOINED`-only
  (`discoverSessions`, `getJoinedSessions` ×2, `getSessionHistory`, `getSessionHistoryDates`, all
  now served directly by the new index with no residual filter) and 2 need `IN (JOINED, INVITED)`
  (`getUpcomingSessions`/`ByDate`, which correctly keep falling back to the existing plain
  `user_id` index — confirmed via `EXPLAIN`, since a partial index structurally can't serve rows
  outside its predicate). Both parts verified against the real dev Postgres: `:server:bootRun`
  applied each changeset, `\d`/`EXPLAIN` confirmed the exact plan each query gets.
  `:modules:session:session-impl:test` + `:server:test` green throughout (no Java changed — both
  parts are pure schema/index changes). A related but distinct question (archiving/deleting old
  `CANCELLED`/`COMPLETED` sessions for storage — partial indexes can't express a moving date
  cutoff) was raised in the same discussion and filed separately as **SESSION-29**
  (documentation-only, no direction decided).
- **SESSION-27 (`DONE`, 2026-09-15,
  `modules/session/docs/MVP/SESSION-27_REFACTOR_SESSION_LISTING_UPCOMING_AND_HISTORY.md`):**
  replaces `GET /sessions/mine` (removed — standalone-only, creator-scoped, no guaranteed sort,
  silently dropped anything past an unrequested page 0) with two participant-scoped endpoints
  covering standalone **and** group-linked sessions alike: `GET /upcoming` (`JOINED`/`INVITED`,
  status `PREPARING`/`SCHEDULED`/`ONGOING`, sorted `scheduledStart ASC` with a
  `PREPARING`→`SCHEDULED`→`ONGOING` tiebreak for same-`scheduledStart` rows — added as a scope
  change at pickup, enforced in the DB query and non-overridable by the caller's own `Pageable`
  sort) and `GET /history` (`date`: `JOINED`-only, `CANCELLED`/`COMPLETED`, `scheduledStart DESC`;
  `dateCount`: the last N **distinct history dates** with per-date counts, `before` cursor for
  paging further back — this module's second native query, after `notification-impl`'s
  `ProcessedMessageRepository.insertIfAbsent`, since a date-cast `GROUP BY`/`LIMIT` has no portable
  JPQL form). No migration. Green: `session-impl` (11 new Spock) + new
  `SessionListingIntegrationTest` (19 IT cases, real H2 round trip — covers what mocked specs
  can't: the tiebreak and the native query's grouping/paging; grew from 10 to 19 across two rounds
  of self-review against the ticket's own Tests checklist — first surfaced missing coverage for
  standalone+group-linked mixing, real multi-page pagination, the `dateCount` boundary, and
  empty-result-not-error; second found every ordered assertion held either `scheduledStart` or
  status constant across rows, so none actually proved `scheduledStart` dominates the status
  tiebreak rather than the reverse — added a case with both varying) + `:server:test` (195, all
  passed on the run after the first addition; an earlier run saw 189/6, the 6 being the
  pre-existing documented **SESSION-22** RabbitMQ flake, confirmed by isolated re-run, not a
  regression). Client wiring deferred to already-filed **CLIENT-SESSION-23** (hard-blocked on this
  ticket).
- **SESSION-24 (`DONE`, 2026-09-14,
  `modules/session/docs/MVP/SESSION-24_ADD_PREPARING_SESSION_STATUS.md`):** new `PREPARING` session
  status — `locationId`/`feeType` are now optional on `CreateSessionRequest`; missing either starts
  the session `PREPARING` instead of `SCHEDULED` (`V065` drops `NOT NULL` on both `sessions
  .location_id` and `.fee_type`). `updateSession` gains a `PREPARING`-only gate on those two fields
  (immutable once genuinely `SCHEDULED`) plus the completion flip back to `SCHEDULED`; a new
  `SessionGenerationJob.cancelUnpreparedSessions` (15-min cadence) auto-cancels a `PREPARING`
  session once `scheduledStart` passes uncompleted. New `session.details.updated` notification —
  fans out to JOINED participants on every successful `updateSession` call regardless of which
  field changed; `notification-impl`'s `ACTIVE_SESSION_STATUSES` gained `PREPARING` alongside
  `SCHEDULED`/`ONGOING`. **Routing-key naming caught before wiring:** the originally-planned
  `session.updated` is 2 segments, but `SessionEventsRabbitConfig`'s queue binds a strict
  `session.*.*` (3-segment) topic pattern — that key would have silently never matched, so it's
  `session.details.updated` instead. Client companions filed: **CLIENT-SESSION-21** (warning +
  completion UI) and **CLIENT-SESSION-22** (search/filter wiring, for the sibling **SESSION-25**).
  **NOTIF-7** logged (should the auto-cancellation itself notify anyone? — open). Green:
  `:modules:session:session-impl:test` (148), `:modules:notification:notification-impl:test`,
  `V065` applied + verified against dev Postgres. `:server:test` not run to completion (~55min, no
  output, on this Windows/Testcontainers box) — deferred to `server-ci` on push, consistent with the
  precedent in `documentation/sessions/103_log.md`.
- **SESSION-23 (`DONE`, 2026-09-07,
  `modules/session/docs/MVP/SESSION-23_SESSION_ATTRIBUTES.md`):** per-session structured attributes
  — `V064` adds nullable `sessions.attributes JSONB`; `attributes` (a path-keyed `Map<String,Object>`)
  on `CreateSessionRequest` / `UpdateSessionRequest` / `SessionResponse`. On write it's filtered
  against the sport's session attribute schema via `SportService.getSessionAttributeSchemaRaw`
  (A17's `#ref`-expanded raw doc) with **replace semantics** — unknown / wrong-typed / switched-off
  entries dropped silently, the surviving map stored wholesale (no merge, so no A10-style
  "can't-delete-a-key" gap); a filtered map over 4KB serialized → 400. `updateSession` only touches
  the schema when `attributes` is non-null, so a plain title/time edit on a session whose sport was
  later deactivated still works; supplying `attributes` for an inactive sport 404s by design.
  **Reuse-vs-clone decided at pickup:** `ProfileAttributeFilter` / `SchemaPaths` /
  `SportAttributeValues` are package-private in `sport-impl` and unreachable from `session-impl`, and
  the ticket's "reuse" and "near-clone" lines conflicted — resolved by **cloning** the
  value-validation logic into `session-impl` (`SessionAttributeFilter` + `SessionAttributeValues` +
  a trimmed `SessionSchemaPaths`), consistent with the `SessionGate`/`PostGate` "same shape, no
  shared logic" precedent, and filing the de-dup as **sport `A23`** + **common `C5`** (paired:
  `C5` = ADR on the shared home, `A23` = the sport/session repoint that deletes the clone).
  `schema.sql` gained a `locations` table — the first session IT to return a `SessionResponse`,
  whose mapper does a real `LocationService.getLocationsByIds`. Client consumers CLIENT-SESSION-14/15/16
  already filed. Green: `:modules:session:session-impl:test`, `:server:test --rerun-tasks` (179, incl.
  `SessionAttributesIntegrationTest`), `V064` applied against dev Postgres.
- **SESSION-21 (`DONE`, 2026-08-19,
  `modules/session/docs/MVP/SESSION-21_SYSTEM_COMMENTS_IN_SESSION_THREAD.md`):** system comments in
  a session's discussion thread — server-written entries at the three moments that already emit
  outbox events (participant joined, participant left, session started), surfacing through
  SESSION-10's existing `SESSION_POST` comment-read path with no new API. **The ticket's one
  deliberately-unresolved question — a system comment has no author, but `Comment.user_id` is NOT
  NULL — was answered by precedent, not re-derived:** B9 had already solved the identical problem
  for `GROUP_SYSTEM` posts, and its shipped design settled almost everything (real user in the NOT
  NULL column + a type discriminator, *not* a nullable column, a sentinel UUID, or a separate
  table; additive CHECK migration; server-templated content with the name baked in; edit/delete
  blocked unconditionally "not even for the nominal author"; a CLAUDE.md rule so future trigger
  points don't miss it). Applied here as: author = `session.getCreatedBy()` (simpler than B9's
  `resolveGroupOwnerId` — `Session` already carries it), new `CommentType.USER`/`SESSION_SYSTEM` on
  `CommentResponse.commentType` (`V057`, `DEFAULT 'USER'` backfill, no truncation). B9's spoofing
  guard has **no analogue** — `CreateCommentRequest` has no type field, so there's nothing to spoof.
  Two things B9 didn't decide went to the user: one `SESSION_SYSTEM` value rather than one per event
  (faithful to `GROUP_SYSTEM`, content carries the specifics), and likes/replies **blocked** — the
  one place the ticket's expectation and B9 disagreed (a `GROUP_SYSTEM` post stays likeable),
  resolved in the ticket's favour. No dedupe on repeat join/leave; one entry per genuine transition,
  matching the outbox events' existing guards exactly (SESSION-16's already-`JOINED` early return,
  SESSION-19's `JOINED`-only leave). **Must-not-double-notify verified, not assumed:** the three
  paths never touch `session.comment.created`, asserted by `0 * ...record("session.comment.created")`
  in every new spec plus a positive test that a *real* user comment still emits it.
  `startOngoingSessions` writes its 200-per-pass batch through one `createSystemSessionComments`
  call (one validation query, one `saveAll`) rather than a call per session. The Redis
  comment-count increment is kept deliberately — that key's DB fallback counts system rows, so
  skipping it would make the cached count disagree with the uncached one. Two points the plan didn't
  cover, settled while implementing: `requireRequestedParticipant` now takes the resolved `Session`
  rather than an id (the first cut double-fetched, relying on Hibernate L1 cache — the mocked test
  flagged the extra `findById`), and two pre-existing specs were updated because the reply guard
  genuinely replaced `existsById` with `findById`. **Test-harness landmine found and documented:** `BaseIT.authenticateAs` only takes
  effect before a test method's *first* MockMvc request — a mid-test identity switch silently keeps
  the previous principal, which made an early version of the ordering IT pass for the wrong reason;
  now noted on `BaseIT.authenticateAs` itself. Verification: `:modules:social:post-impl:test` (152),
  `:modules:session:session-impl:test` (128), `:server:test` (100, incl. the new
  `SessionSystemCommentIntegrationTest`) all green, plus `V057` confirmed applied against the real
  dev Postgres. Client rendering stays out of scope, unfiled — `commentType` is the field it will
  branch on.
- **GRP-10 (`DONE`, 2026-08-18, `client/docs/MVP/GRP-10_GROUP_PAGE_VISUAL_REGRESSION.md`):** new
  `client/e2e/visual/app-groups.spec.ts` — closes the visual-regression gap GRP-1 flagged and never
  followed up on. 6 states × 3 breakpoints = 18 baselines (discovery, owner-posts with the Broadcast
  toggle on, member-posts, members-tab, settings-tab, chat-tab), full-page, same shape as
  `app-home-feed.spec.ts`. **Delta found at pickup:** the ticket's own "out of scope" note claiming
  `GroupChatTab` is still a local-state mock was stale — it's wired to the real chat service
  (CHAT-8) — so the `chat-tab` baseline seeds a message sent live through the real composer instead
  of a static mock render. **Real flakiness found and fixed, not local-Windows noise** (reproduced
  3x before the fix, 0x in 3 runs after): screenshotting before this page's several independent
  queries (settings, group info, members, approval queue, hashtags, broadcasts) all resolved raced
  `toHaveScreenshot`'s stability check — fixed with a `waitForContentSettled` helper that waits out
  every shared `Skeleton`/"Loading…" placeholder first. `client/docs/E2E_OVERVIEW.md` updated (§3 +
  new §6 entry). Full `pnpm exec vitest run` (878/878, 129 files) and `eslint .` both green — this
  ticket adds no unit-tested code, so that just confirms nothing else broke. **Remaining step for
  whoever merges this PR:** the 18 committed baselines are Windows-rendered (verified stable
  locally, 3/3 runs) — same "chicken and egg" HF-10b/SPORT-4 both hit, since triggering a GitHub
  Actions `workflow_dispatch` isn't possible from this environment. Needs the `client-ci` workflow's
  `update-baselines` dispatch → download `visual-baselines` artifact → replace
  `client/e2e/visual/__screenshots__/groups-*.png` → commit, before CI's real Linux runs of this
  spec will pass clean.
- **CLIENT-SESSION-12 (`DONE`, 2026-08-18,
  `client/docs/MVP/CLIENT-SESSION-12_SESSION_MODALS_VISUAL_REGRESSION.md`):** dialog-scoped visual
  regression for `SessionDetailModal` (7 states) and `CreateSessionModal` (3 states), two spec
  files matching `app-post-modal.spec.ts`'s shape, 30 baselines. Two real Phase 2 findings reshaped
  the plan: `SessionDetailModal`'s Cancel session button was removed entirely (CLIENT-SESSION-10),
  so there's no live path to a `CANCELLED` session anymore; and this mock backend has no second
  live identity (every joinable session has `autoApprove: true`, mockUser is never anyone else's
  invitee), so mockUser's own `INVITED`/`REQUESTED` states aren't reachable live either. Added 3
  new MSW fixtures (`mockInvitedSession`, `mockRequestedSession`, `mockCancelledSession`) as pure
  seed data to close both gaps — same "pre-seed the other side" precedent as
  `mockSessionJoinRequest` — confirmed with the user first since it was a real scope expansion
  beyond state selection. Fixed two real bugs found via `tsc -b`/live blinking-caret flakiness:
  `page.evaluate(() => document...)` doesn't typecheck under `e2e/**`'s DOM-less `lib`, fixed by
  matching the existing `document.fonts.ready` string-argument convention; a focused text input's
  blinking caret was a genuine pre-screenshot flakiness source, fixed by blurring
  `document.activeElement` first. **Cross-ticket ripple found by actually running the full `e2e`
  project, not just the new specs:** the 2 new group-linked fixtures also count as "upcoming"
  wherever `useUpcomingMatches` renders (Home Feed/Groups/Friends rails) — correct real behavior,
  but broke `home-feed-journey.spec.ts`'s hardcoded rail counts and made GRP-10's already-merged
  `groups-*.png` baselines stale. Fixed both (test counts + comment, regenerated all 18 GRP-10
  baselines) — user-approved before proceeding, given it touched an already-shipped ticket's
  output. **Same ripple bit a second time, more subtly**, in `friends-journey.spec.ts` (which also
  renders the shared rail): its `page.getByRole('button', { name: 'Accept' })` (non-exact) became
  ambiguous against the new session card's `"Tuesday drop-in — Accept"` button. Initially looked
  pre-existing (failed consistently, unrelated-looking locator/fixture text) — a network-trace
  check (zero `PUT` requests logged) plus an isolated A/B repro proved it was this ticket's own
  ripple, not pre-existing; fixed with `exact: true`, verified stable 3/3 runs, grepped every other
  spec for the same unscoped pattern (none found). Full verification: `tsc -b`/`eslint .` clean,
  `vitest run` 878/878, and — new for this ticket — a full `playwright test --project=e2e` run
  (51 specs): **51/51 passed** after both ripple fixes. `E2E_OVERVIEW.md` updated throughout.
  **Remaining step (same as GRP-10):** both this ticket's 30 new baselines and GRP-10's 18
  regenerated ones are Windows-rendered locally; need the `client-ci` `update-baselines` dispatch
  swap before CI's Linux runs pass clean.
- **CLIENT-NOTIF-2 (`DONE`, 2026-08-18,
  `client/docs/MVP/CLIENT-NOTIF-2_NOTIFICATION_BELL_VISUAL_REGRESSION.md`):** dialog-scoped visual
  regression for the `NotificationBell` popover (`empty`/`populated`/`with-load-more`, 9 baselines),
  matching `app-post-modal.spec.ts`'s shape — confirmed Radix's `Popover.Content` also renders
  `role="dialog"`, so the ticket's open "Popover vs Dialog" crop question resolved to "same harness,
  unchanged." Curated down from `NotificationBell`'s 6 Storybook states (user decision): `loading`/
  `error` stayed out, already covered by Storybook. New mock-server plumbing, all mirroring existing
  exact patterns: `notificationsEmpty` override, `seedNotificationsState` + an 11-item
  `paginatedNotificationsFixture.ts` for the load-more state. **One real Phase 5 finding:** the first
  `with-load-more` baseline didn't actually show the "Load more" button — it sits below the fold in
  the row list's own internal scroll container (`max-h-96 overflow-y-auto`), so `toBeVisible()`
  passed without the button ever entering the crop; fixed with `scrollIntoViewIfNeeded()` before the
  screenshot. Verification: `tsc -b`/`eslint .` clean, `vitest run` 878/878, new spec's own 9/9
  passed (visually reviewed all three states), full `playwright test --project=e2e` 51/51 passed
  (includes `notification-bell.spec.ts`'s own functional journey against the modified handlers — the
  strongest signal the new override/seed plumbing didn't regress anything). `E2E_OVERVIEW.md`
  updated. **Remaining step (same as every prior visual-regression ticket):** the 9 baselines are
  Windows-rendered locally; need the `client-ci` `update-baselines` dispatch swap before CI's Linux
  runs pass clean.
- **CLIENT-NOTIF-3 (`DONE`, 2026-08-19,
  `client/docs/MVP/CLIENT-NOTIF-3_NOTIFICATION_TEXT_FOR_MISSING_SESSION_TYPES.md`):**
  `getNotificationText` handled 6 of the 8 session routing keys the backend actually emits, so
  `session.status.started` (shipped by SESSION-18) and `session.participant.left` (SESSION-19) both
  rendered the generic "You have a new notification" fallback — a degraded-display bug, live since
  each event launched. Two new cases: `[actor, ' left ', entity]` mirroring
  `session.participant.joined`, and `[entity, ' has started']` which deliberately does **not** use
  `actorSegment` (SESSION-18 passes `actorId = null`, so `actorSegment` would render the
  bold-suppressed `'Someone'` and read as if a person started the session). **Gap enumerated rather
  than assumed at pickup:** every emitted routing key was grepped against every client case —
  exactly 2 missing, and the `group.*`/`user.profile_updated` keys that also turn up are chat-service
  sync events on a separate Redis Stream pipeline, not notification gaps. **Scope widened by the user
  at pickup** beyond the ticket's own out-of-scope list: the MSW default fixture gained both types
  (seeded `isRead: true` deliberately, so the unread count stays 2 and `notification-bell.spec.ts`'s
  badge/mark-all-read assertions kept testing what they were written to test), the fallback branch
  gained a dev-only `console.warn` naming the unmapped type (silent degradation is exactly how this
  hid twice), and `NotificationRow` gained `SessionStarted` + `UnknownType` stories. **One
  forward-looking test fix:** the fallback test asserted on `'post.comment.created'`, which
  `post-impl` B7 is queued to make a *real* routing key — swapped for `'not.a.real.routing.key'` so
  the test keeps meaning "genuinely unknown" rather than silently becoming
  "known-but-unimplemented." Verification: `vitest run` 884/884, `tsc -b`/`eslint .` clean,
  `playwright --project=e2e` 51/51 with `notification-bell.spec.ts` **unmodified**. **Baselines
  regenerated and committed the same day:** the bell list grows 3 rows → 5, so
  `notification-bell-populated-{375,768,1280}.png` were refreshed via the `client-ci`
  `update-baselines` dispatch (they were confirmed *not* regenerable locally — all 75 visual specs
  fail on this Windows host, verified by stashing every change and reproducing byte-identical diffs
  on a pristine tree, i.e. the documented Windows-vs-Linux font-rendering noise floor). SHA-256
  comparison of the artifact against the committed set showed **exactly the 3 predicted files
  changed and the other 72 byte-identical** — which incidentally confirms the committed baselines
  already matched CI, so the "still Windows-rendered, pending a dispatch" caveats on CLIENT-NOTIF-2,
  GRP-10 and CLIENT-SESSION-12 were stale rather than outstanding. Follow-up **CLIENT-NOTIF-4** filed
  for the recurrence risk: B7/B21/U13 will add 11 more notification types between them, each able to
  repeat this gap.
- **CLIENT-SESSION-13 (`DONE`, 2026-08-19,
  `client/docs/MVP/CLIENT-SESSION-13_SYSTEM_COMMENTS_IN_SESSION_THREAD.md`):** backend SESSION-21
  writes system entries into a session's discussion thread (participant joined/left, session
  started), authored by `session.getCreatedBy()` and marked `commentType = SESSION_SYSTEM` — but the
  client dropped the field, so those entries rendered as ordinary comments and a "Priya Shah joined
  the session" record was indistinguishable from Priya Shah having typed it. Fixed with an early
  return in the **shared** `CommentItem` (user decision at filing, over a session-local component)
  rendering a centered, avatar-less, muted row with no like/reply/delete — suppressing those is
  correctness, not styling, since SESSION-21 rejects all three server-side, so rendering them would
  offer the caller something the API refuses. **An estimate in the ticket was corrected before
  building:** it predicted adding a required `commentType` would ripple into ~27 files; measured via
  `tsc`, the real cost was 17 errors across 16 files, **all tests/stories/MSW fixtures and zero app
  source** (production code only spreads a `Comment`, never builds one), which made "required" cheap
  rather than costly. Also added a test for the nominal-author case specifically — the creator
  viewing their own session would otherwise pass `isOwnComment` and be offered a Delete the API
  rejects. Verification: `vitest` 891/891, `tsc -b`/`eslint` clean, `playwright --project=e2e`
  51/51; the rendered system row was confirmed by inspecting Playwright's `-actual.png` from a
  deliberately-failing visual run rather than by touching baselines. **A 9-failure e2e run was
  investigated rather than waved through** — all `a11y.spec.ts` `page.goto` timeouts caused by CPU
  contention with a concurrent `vitest` run (`retries: 0` locally), clean 51/51 on re-run.
  **Baselines regenerated and committed 2026-08-20** via the `client-ci` `update-baselines`
  dispatch (the thread gained a row; not producible on a Windows host) — SHA-256 comparison showed
  exactly the 3 predicted `session-detail-discussion-*` files changed, other 72 byte-identical.
  Two post-merge styling refinements landed on the same branch first (user feedback after seeing it
  running): content and timestamp on one italic line, then a `content - timestamp` dash separator —
  so the committed crops read *"Priya Shah joined the session - just now"*, which is also how the
  visual check confirmed the dispatch ran on the branch head rather than the original feature commit.

- **ADMIN-2 (`DONE`, 2026-08-21,
  `client/docs/MVP/ADMIN-2_SPORT_ADMIN_MASTER_DETAIL_PAGE.md`):** the first admin section with real
  behavior — a master-detail screen at `/admin/sports` for **updating existing sports**: a table of
  every sport (via the admin-only `GET /api/sports/all`, inactive ones included) beside a side panel
  editing both the sport's own fields (`PUT /api/sports/{id}`) and its A9 attribute schema as raw
  JSON (`PUT .../attribute-schema`). **Rescoped at pickup, by user decision**, from the filed
  "attribute schema editor only" — which explicitly excluded sport fields — because that scope had a
  dead end: the picker was specced to list inactive sports so an admin could configure one *before*
  activating it, but with no UI over `PUT /api/sports/{id}` nothing could then activate it, and the
  sport-catalog CRUD half was unfiled anywhere. `isActive` is a plain field on that same endpoint, so
  one form fixes both. **Two Save buttons, not one:** fields and schema are separate endpoints, and a
  combined save would fire two requests that cannot succeed or fail together — a schema rejection
  after a committed field write would leave a partial save with no rollback available. **Three
  backend constraints found by reading `SportServiceImpl` and then confirmed against a live
  server**, not inferred: (1) `getAttributeSchema` resolves through the active-only cache and **404s
  for an inactive sport** while `replaceAttributeSchema` uses `findById` and **accepts one** — so the
  panel gates on the catalogue's own `isActive` and never fires the doomed `GET`, because treating
  the 404 as "no schema yet" would prefill an empty document over a real stored schema and the next
  Save would destroy it; (2) `updateSport` is null-means-skip, so `description`/`category`/`iconUrl`
  cannot be cleared to `null` (the form sends only changed fields); (3) a duplicate-name rename
  returns **500, not 400** — no `existsByName` guard and no `DataIntegrityViolationException` handler.
  All three reproduced live, along with A9's verbatim validator messages and `data: null` for a
  schema-less sport (which is why the empty prefill is `{version:1,groups:[]}`, never `{}`).
  **Gaps (1) and (3) were then fixed in this same branch** as backend ticket **A11** (user decision
  mid-ticket, rather than deferring them) — so the screen's inactive-sport special case was deleted
  again before shipping, and an inactive sport now edits like any other. Gap (2) stands: expressing
  "unset a field" is a design decision, not a missing guard.
  Verification: `tsc -b` clean, lint 0 errors, Vitest **907/907**, Playwright e2e **57/57**.
  **Pre-existing e2e breakage found and cleared:** the entire suite was failing at login — confirmed
  by stashing this ticket's changes and reproducing — caused by a stale Vite process on port 5174
  that `reuseExistingServer` adopted without `VITE_API_PROXY_TARGET`, proxying `/api` to a dead
  :8080. **Outstanding:** no manual browser walk (Chrome extension not connected) and Storybook not
  visually reviewed, so the side-panel layout at 375px is unseen; creating/deleting sports still has
  no UI (out of scope by user decision). **SPORT-2 must not redeclare** the schema types — they now
  live in `src/shared/types/sport.ts` — and, since this editor treats the document as opaque JSON,
  the client-visible-enum obligation on `SportAttributeType` is in practice SPORT-2's alone. Note
  SPORT-2 reads the **member-facing** schema endpoint, which A11 deliberately left active-only, so it
  must decide what a member holding a profile for a since-deactivated sport should see — today that
  read 404s.
- **ADMIN-1 (`DONE`, 2026-08-21,
  `client/docs/MVP/ADMIN-1_ADMIN_AREA_ROUTE_AND_GUARD.md`):** the app's first admin surface — a
  `/admin` route guarded by `ProtectedRoute requiredRole="ADMIN"`, rendering a plain `AdminLayout`
  shell (heading, empty nav slot, `<Outlet />`) with an `AdminIndex` empty state until ADMIN-2 lands.
  **No new guard component:** `ProtectedRoute` already implemented `requiredRole` exactly as needed
  and its own comment noted "no route uses requiredRole yet" — this is that first use, and not a line
  of it changed. `requiredRole="ADMIN"` not `"ROLE_ADMIN"`: the backend stores roles unprefixed and
  `JwtAuthenticationFilter` adds the prefix server-side only. `/admin` sits **outside** `AppShell`
  (admin is not member-facing chrome, so no TopBar/NavTabs) but **inside** `RootLayout`, because that
  is where `useSessionBootstrap` runs — outside it, an admin hard-refreshing on `/admin` would be
  bounced to `/login` before the refresh-cookie check resolved. Two pickup decisions, both as filed:
  a non-admin keeps the **silent redirect to `/`** (a 403 page would be a `ProtectedRoute`-level
  change serving every future role-gated route, not something `/admin` invents), and the index renders
  an explicit empty state rather than a bare outlet. Deliberately **not linked** from anywhere.
  **Test scope expanded beyond the ticket, on the user's call:** the ticket listed only RTL +
  Storybook, but the e2e suite had **zero authorization coverage** — every spec logs in as `mockUser`
  with `roles: ['USER']` and no route had ever used `requiredRole`, so that branch had never executed
  in a browser. The same blind spot as the backend's 500-instead-of-403 bug found the day before.
  Added `e2e/flows/admin-route-guard.spec.ts` (2 cases, both roles), which required a second MSW
  account **and a second refresh-token string**: `/api/auth/refresh` returned a fixed `mockUser`, and
  since `page.goto('/admin')` is a full app mount the bootstrap refresh runs on arrival — with one
  shared token the admin would have been re-identified as a plain USER and redirected, failing for a
  reason unrelated to the guard. The handler now resolves the account from the cookie. Existing specs
  are byte-for-byte unaffected. **Divergence during implementation:** the RTL tests initially failed
  all 6 cases with `No QueryClient set` — rendering the real `routes` includes `RootLayout`, which
  calls `useSessionBootstrap()` on mount; fixed by matching `App.test.tsx`'s existing `renderApp`
  pattern. That is the cost of testing through the real `routes` export rather than a hand-built tree,
  and it is the right trade: a local tree proves `ProtectedRoute` works in isolation while saying
  nothing about whether `/admin` is actually nested under it. Verification: `tsc -b` clean, lint 0
  errors, Vitest **897/897**, Playwright e2e **53/53** (including the 4 `msw-setup` cases that
  exercise the changed login/refresh handler). Backend contract confirmed by reading the source:
  `UserResponse.roles` is a `Set<String>` mapped from `role.getName()`, so the wire shape is
  `["USER","ADMIN"]` — the one link MSW cannot prove. **Outstanding:** the manual browser walk was not
  done (Chrome extension not connected, port 8080 held by an unrelated server) — one manual pass is
  worth doing before merge. Also updated `client/docs/E2E_OVERVIEW.md` �3/�5/�6 for the new spec and
  fixture. **ADMIN-2 and SPORT-2 are now fully unblocked** (A9 merged 2026-08-20; ADMIN-1 shipped the
  shell).
- **CLIENT-NOTIF-4 (`DONE`, 2026-08-20,
  `client/docs/MVP/CLIENT-NOTIF-4_NOTIFICATION_TYPE_COVERAGE_GUARD.md`):** closes the gap that
  produced CLIENT-NOTIF-3 — a backend routing key shipping with no client text case, silently
  absorbed by `getNotificationText`'s fallback. The ticket deliberately left three approaches open;
  **chosen at pickup: the type guard + the process checklist, rejecting the contract guard.** Two
  codebase findings drove it. First, `Notification.type` was a bare `string` while the client
  hand-mirrors ~15 other backend enums as union types (a convention `client/CLAUDE.md` endorses) —
  so a backend-exposed contract would have been a novel mechanism for one concern while fifteen
  siblings stayed hand-mirrored; typing this one properly was both consistent and cheaper. Second,
  **neither guard alone catches the real failure**: the type guard makes it a compile error to add a
  union member without a case, but in both incidents nobody touched the client at all, so only the
  process checklist covers "backend shipped, client untouched." Built: an 8-member `NotificationType`
  union sourced from `SessionEventsConsumer`'s switch, a `const unhandled: never` exhaustiveness
  assertion in the `default:` branch (which now names the missing type in the build error), the
  runtime fallback deliberately retained for version skew, and a client-visible-enum check added to
  `.claude/commands/ticket.md` and `workon.md`. **Checklist scope widened at pickup (user decision)**
  from notification routing keys to any client-visible backend enum — CLIENT-SESSION-13 was the same
  bug arriving via `commentType`, so the narrower wording would have caught 2 of 3 recent incidents
  instead of 3. **The guard was proven to fire rather than assumed**: temporarily adding
  `post.like.created` to the union failed the build with `Type '"post.like.created"' is not
  assignable to type 'never'`, then reverted. Ripple measured, not estimated — 4 errors across 2
  files, all deliberate out-of-union literals. Verification: `tsc -b`/`eslint` clean, `vitest`
  891/891, e2e `notification-bell` 2/2 (an earlier 2-failure run was CPU contention with a concurrent
  `vitest` run, confirmed by re-running clean). No baselines move — nothing rendered changed.
- **CLIENT-NOTIF-5 (`DONE`, 2026-08-29,
  `client/docs/MVP/CLIENT-NOTIF-5_NOTIFICATION_TEXT_FOR_FRIEND_REQUEST_TYPES.md`):** the client half
  of U13 — `getNotificationText` cases for the two `user.friend_request.*` routing keys, which had
  been rendering the generic "You have a new notification" fallback since U13 shipped its producer +
  consumer. `NotificationType` gains the two members (CLIENT-NOTIF-4's `never` guard then forced the
  cases — verified red-then-green); text is `[**actor**, ' wants to be your friend']` /
  `[**actor**, ' is now your friend']` (warmer wording, user choice) — no entity segment, since a
  `USER` entity has no title. **These are the one notification type that navigates**: clicking one
  routes to `/friends` (`useNotificationBellData`'s new `onViewFriendRequests(personId)` callback,
  `AppShell` wires it to `navigate('/friends', { state: { focusPersonId } })`) rather than opening a
  shell-level modal like the session types. **Scope expanded mid-session (user request):** the
  Friends page then **pre-selects that person** (`useFriendsPageData(focusPersonId?)` — seeds the
  selection; the pending requester resolves to the Accept/Decline panel, an accepter to their
  friend profile), or, if the id resolves to nobody in the friend/request lists (request cancelled,
  account deactivated), shows a `FriendRequestUnavailableDialog` (shadcn `Dialog` — no toast system
  in this client). `focusUnavailable` is **purely derived** from the `focusPersonId` prop + live
  lists — two earlier tries (stored flag + effect, then ref + derived) each hit a distinct
  React-Compiler lint error and were reworked, not suppressed. MSW: `defaultNotificationsState`
  gains ids 6/7 (`entityType: 'USER'`, `isRead: true`; id 6's actor is Hana Kim, who has a real
  pending incoming request so the pre-select path resolves); new
  `seed-unavailable-friend-request-notification` mockServer action for the vanished-requester case.
  **Also added a "Cancel request" button** (second user request, same session) — `PENDING_SENT` in
  `FriendProfilePanel` was a lone disabled "Waiting for response"; now it's a status label + a
  Cancel button wired to a new `useCancelFriendRequest` hook (`DELETE
  /api/users/friends/requests/{id}`, endpoint already existed) via `useFriendsPageData.cancelRequest`
  (which also had to start carrying the real `requestId` for `PENDING_SENT`, not just
  `PENDING_RECEIVED`). Needed so the unavailable-dialog path is testable end to end (sender cancels
  → recipient's notification goes stale). Verification: `pnpm build` clean, `eslint` 0 errors,
  `vitest` 1042/1042, `pnpm e2e` 76/76 incl. new/changed `notification-bell.spec.ts` (pre-select →
  Accept/Decline visible; vanished requester → dialog) and `friends-journey.spec.ts` (now 7 steps,
  +cancel). Visual baselines **regenerated and committed** (2026-08-29, via the new `/updatebaseline`
  command): `client-ci` `update-baselines` dispatch → SHA-256 confirmed exactly the 3
  `notification-bell-populated-*` files changed (fixture grew 5→7 rows + id 6's actor name), the
  other 84 byte-identical.
- **FRIEND-2 (`DONE`, 2026-08-29,
  `client/docs/MVP/FRIEND-2_DEDICATED_FRIEND_PROFILE_HOOK.md`):** feature-folder cleanup — the
  Friends directory-search profile popup was borrowing `features/profile/useUserProfile` (relocated
  there at PROFILE-0). Backend U14 (the ticket's original blocker) resolved to no change: U11 had
  already narrowed `GET /api/users/{userId}` to `UserInfoResponse` (`id, fullName, username,
  avatarUrl, coverUrl, bio`, `hasRole('USER')`-gated). Shipped: new Friends-owned `useUserInfo()`
  at the `features/friends/` root (not `hooks/`, per locked scope), typed 1:1 with a new `UserInfo`
  interface incl. `username: string | null`; `useFriendsPageData` switched to it;
  `features/profile/useUserProfile` **deleted** (zero importers — `useMyProfile` on
  `GET /api/users/me` already owns the own-profile case); stale `UserResponse` doc comments in
  `features/profile/types.ts` + `features/friends/types.ts` corrected; MSW `GET /api/users/:userId`
  handler now returns `username` too. No logic change — same URL, query key (`friendKeys.profile`),
  and `enabled` gating. Verification: `tsc -b` clean, `eslint` 0 errors, `vitest` 1044/1044 incl.
  new `useUserInfo.test.tsx`, `pnpm e2e` `friends-journey` 1/1 + `notification-bell` 4/4. No
  baselined surface touched — no baseline change.
  **Scope change (same session, user decision — folded in rather than filed as FRIEND-3):** added
  the unfriend control the Friends feature never had (`FriendProfilePanel`'s `FRIENDS` state
  rendered no action bar — a FRIEND-1 gap). Now a compact `Friend ▾` button (`size="sm"` + `h-7`,
  ~80% of default height) → `DropdownMenu` (`Unfriend` only for now; this instance restyled to
  `w-42` ≈70% width / tighter padding — the shared primitive untouched) → `UnfriendConfirmDialog`
  → the pre-existing `DELETE /api/users/friends/{friendId}` (U1 `removeFriend`). Dialog copy +
  chrome iterated with the user: chrome-light (no header bar / close X; `sr-only` `DialogTitle` for
  the a11y name), single reconsider-style prompt **"Do you really want to unfriend {name}?"** (verb
  kept as `unfriend` to match the button/menu, no trailing reassurance — user decision), buttons
  ordered **Unfriend** (danger) **then Cancel**, `onOpenAutoFocus` prevented so no button is
  focused on open (Radix's DOM-first default would land on the destructive button), and forced
  viewport-centered via a new `DialogContent centered` prop (default off — every other modal
  unchanged) since the Friends page's `ModalAnchorProvider` would otherwise pin it below the pill
  row. CLIENT-NOTIF-5's `FriendRequestUnavailableDialog` was opted into the same `centered` prop in
  this pass (user request). New `useUnfriend` hook (blunt-invalidates `friendKeys.all`);
  `useFriendsPageData.unfriend` clears the selection on success like decline/cancel and exposes
  `resetUnfriend` so the dialog's mutation error can't survive a reopen (`CLIENT-MODAL-1`). New MSW
  `DELETE /api/users/friends/:friendId` handler; `friends-journey.spec.ts` gains step 8 (Friend →
  Unfriend → confirm → friend leaves the list). **Second small scope-add (user request):** on the
  receiver's page, accepting an incoming request now **keeps the requester selected** (panel
  re-resolves them to `FRIENDS`) instead of dropping the selection; decline still clears it
  (unchanged). Root cause was the selection auto-clear effect racing the post-accept refetch — fixed
  by widening its `hasSelectionSourcesSettled` gate from `isLoading` to `isFetching`, so a
  background refetch also defers the verdict until every list has settled. `friends-journey` step 7
  now guards this. **Third bug (notification path only):** accepting a request opened via its
  notification and then unfriending — while the router state still carried the requester's
  `focusPersonId` — was re-raising the "Friend request unavailable" dialog. Fix: the hook exposes
  `focusResolved` (focus person turned up in a friend/request list) and `FriendsPage` strips the
  router `focusPersonId` state the moment that's true, so the one-shot intent is actually consumed
  on first resolution; the genuine "gone on arrival" and "re-sent request reappears" cases still
  work. (A render-phase ref latch in the hook was tried first and reverted — it tripped the
  `react-hooks` lint, the same wall CLIENT-NOTIF-5 documented.) `notification-bell.spec.ts`'s
  pre-select test now Accepts + Unfriends and asserts the dialog stays hidden; a `FriendsPage`
  component test covers the same flow. **Fourth bug (`accepted`-type notification):** a stale
  "X is now your friend" notification (X unfriended since) was still opening the "unavailable"
  dialog — worse, only when the user was *already sitting on* `/friends` (fresh-mount vs.
  same-route-nav settle timing). The dialog only makes sense for a `created` notification (a pending
  request that's gone), so the notification type now rides as `location.state.focusReason`
  (`created | accepted`, set in `useNotificationBellData` → `AppShell`) and `useFriendsPageData`
  suppresses `focusUnavailable` entirely for `accepted`. New `seed-stale-accepted-friend-notification`
  MSW action + e2e guard. **Fifth enhancement (user-requested):** withdrawing your own outgoing
  request (`PENDING_SENT` "Cancel request") now **keeps the person selected**, re-resolved to `NONE`
  ("Send a friend request"), instead of dropping to the empty placeholder — `cancelRequest`
  `onSuccess` records `keepSelectedAfterCancelIdRef` (a mount-scoped `useRef`, not `useState`: RQ's
  `useSyncExternalStore`-driven refetch can run the auto-clear effect before an `onSuccess` setState
  flushes; the ref is written before `onSettled` even refetches) and the auto-clear effect skips a
  selection matching it; decline/unfriend still clear. `friends-journey` step 5 updated. Verification (final): `tsc -b` clean, `eslint` 0 errors,
  `vitest` **156 files, all pass**, `pnpm e2e friends-journey` 1/1 + `notification-bell` 5/5. No
  `visual/` spec covers `FriendProfilePanel` (no `app-friends.spec.ts`) — no baseline change.
- **A16 (`DONE`, 2026-09-02, `modules/sport/sport-impl/docs/MVP/A16_NUMBER_AND_BOOLEAN_ATTRIBUTE_TYPES.md`):**
  `NUMBER` and `BOOLEAN` added to `SportAttributeType` — the first real schema (Badminton, A15) has
  genuinely numeric fields (string tension, shoe-size value) that were being stored as free text.
  `NUMBER` validity is `instanceof Number` (any integer or decimal — Jackson's box type varies by
  literal; a numeric *string* and a `boolean` both fail it), `BOOLEAN` is `instanceof Boolean`
  (`0`/`1`/`"true"` rejected). **Scope addition at pickup (user decision):** optional inclusive
  `min`/`max` on a `NUMBER` node — legal only on `NUMBER`, `min ≤ max`, `defaultValue` checked in
  range; carried through to the `Resolved*` DTOs so the client input can constrain. Both types are
  legal as definition fields including inner-position (primitives-only rule extended). The strict
  admin-`PUT` / lenient-profile-write split is unchanged: an out-of-range number is dropped silently
  on a profile write, rejected with 400 as a `defaultValue`. No migration (JSONB document, enum is
  Java-only), no cross-domain or auth change. New Spock coverage in `SportAttributeSchemaValidatorSpec`,
  `ProfileAttributeFilterSpec`, `SportAttributeSchemaLabelResolverSpec`; new round-trip + `min>max`
  cases in `SportAttributeSchemaIntegrationTest`. `:modules:sport:sport-impl:test` and `:server:test`
  green. **Client half filed as `SPORT-9`** (the two form controls in `SportAttributesFields`) —
  not landed here since this was `/workon sport`; the shipped SPORT-2 renderer degrades a
  `NUMBER`/`BOOLEAN` field via its `default: return null` until SPORT-9 ships.
- **A10 (`DONE`, 2026-09-03, `modules/sport/sport-impl/docs/MVP/A10_NO_DELETE_PATH_FOR_A_STORED_PROFILE_ATTRIBUTE.md`):**
  a stored profile attribute can finally be removed — two paths, both on `updateProfile` only.
  **Part 1:** an explicit `null` in the request's `attributes` map deletes that key (`""` still
  stores an empty string — `ProfileAttributeFilter`'s "null = invalid, drop" becomes "null =
  delete marker", honoured against the raw request map since `filter()` has already dropped null
  entries). **Part 2 / "2b":** every `updateProfile` — even one carrying no `attributes` — now
  re-filters the *entire* stored map through the live schema via the new
  `ProfileAttributeFilter.retainDefined`: a key with no physically-present definition is pruned, an
  `isAvailable:false` attribute's/group's value is kept **verbatim** (soft delete freezes, never
  destroys — the one place `filter()` couldn't be reused, so a new `definedAttributesByKey`
  traversal), and a live key's value is re-run through the existing `filterValue` so an undeclared
  nested `DEFINITION` field is stripped and a record failing its current definition is dropped
  whole. That whole-record case (a schema *tightening* — optional→required, type narrow, `NUMBER`
  bounds — retroactively invalidating stored data on the next unrelated save) is an accepted gap
  that client **SPORT-6**'s strict required-field validation closes. New private
  `UserSportProfileServiceImpl.mergeAttributes(stored, requested, schema)` helper (A20 will reuse
  it). No migration/entity/repo/`-api`/controller/security change. `createProfile` untouched — both
  its paths already set `attributes` purely from `filter(request)`. Keeping attributes across a
  reactivation is a deliberate **A7 revision filed as A20** (`isResume` mode). Client "remove
  field" affordance filed alongside as `SPORT-*`/`PROFILE-*`. New: 11 `ProfileAttributeFilterSpec`
  cases, 5 `UserSportProfileServiceImplSpec` cases, new `SportProfileAttributeWriteIntegrationTest`
  (JSON `null` through `@RequestBody` → delete, verified against the real JSON column). Green:
  `:modules:sport:sport-impl:test`, full `:server:test`.
- **A22 (`DONE`, 2026-09-03, `modules/sport/sport-impl/docs/MVP/A22_CALLER_SCOPED_SPORT_PROFILE_READS.md`):**
  caller-scoped sport-profile reads — dropped the redundant `{userId}` path param from both remaining
  reads. `GET /api/sports/profiles/user/{userId}` → `GET /api/sports/profiles` (the caller's own list,
  `?includeInactive=true` kept); `GET /api/sports/profiles/user/{userId}/sport/{sportId}` →
  `GET /api/sports/profiles/sport/{sportId}` (the caller's own profile for that sport, `404` if none).
  Owner comes from the JWT principal, so there is **no ownership `403`** — this supersedes A20's
  owner-only list gate and closes the `getUserProfileForSport` public-read gap A21 left as a
  follow-up. `SecurityConfig` GET matchers: removed `/api/sports/profiles/user/*`, added
  `/api/sports/profiles` (exact — needed or `/api/sports/**` permitAll makes the list public) and
  `/api/sports/profiles/sport/*` → anonymous `401` at the filter chain. The three service methods
  (`getUserProfiles(UUID)`, `getUserProfiles(UUID, boolean)`, `getUserProfileForSport(UUID, Long)`)
  are untouched — only the controller's source of `userId` moves path → principal; no DTO/migration
  change. **Consumer census:** no backend HTTP consumer of either removed path; the client's
  `useSportProfilesForUser` hook family + MSW handler + ~20 test stubs + genuine other-user display
  in `useFriendsPageData` were covered by two client follow-ups A20 had *named but never actually
  filed* — filed now as client **SPORT-10** (`isResume` add-sport flow) and **SPORT-11** (repoint
  self read; drop/placeholder other-user sport display), SPORT-11 blocked on A22 merging. Also filed
  `common` **C4** — the Phase 5 smoke test showed an unmapped path returns **500 not 404** (`GlobalExceptionHandler`
  has no `NoResourceFoundException` case), pre-existing and now reachable via the two removed routes.
  8 new/reworked IT cases in `SportProfileResumeAndVisibilityIntegrationTest`. Green:
  `:modules:sport:sport-impl:test`, `:modules:auth:auth-impl:test`, full `:server:test`, live smoke
  against dev Postgres.
- **A21 (`DONE`, 2026-09-03, `modules/sport/sport-impl/docs/MVP/A21_OWNER_ONLY_GET_PROFILE_BY_ID.md`):**
  owner-only gate on `GET /api/sports/profiles/{profileId}` — the follow-up A20 deferred (A20 gated
  the *list* endpoint, explicitly left this one public). `SportController.getProfileById` gains
  `@PreAuthorize("hasRole('USER')")` + a fetch-then-authorize check
  (`UUID.fromString(principal).equals(response.getUserId())` → `ForbiddenException`); `404` for a
  missing / soft-deleted / dead-sport profile is still resolved first, so a non-owner can't probe
  which ids exist. `SecurityConfig`'s A20 GET matcher widened from `/api/sports/profiles/user/*` to
  also cover `/api/sports/profiles/*` (each single `*` = one segment, so the still-public
  `GET /profiles/user/{userId}/sport/{sportId}` is untouched) → anonymous `401` at the filter chain.
  **First use of the new CLAUDE.md § API Change Discipline consumer census:** grep of all backend
  modules + `client/src` + MSW handlers + `*.test.tsx` found no consumer of this GET beyond two
  integration tests, both already owner-authenticated — both stayed green. No service/DTO/migration
  change. `getUserProfileForSport` is the identical remaining public read gap, left as a follow-up.
  4 new IT cases in `SportProfileResumeAndVisibilityIntegrationTest`. Green:
  `:modules:sport:sport-impl:test`, `:modules:auth:auth-impl:test`, `:server:test`.
- **A20 (`DONE`, 2026-09-03, `modules/sport/sport-impl/docs/MVP/A20_ISRESUME_REACTIVATION_MODE.md`):**
  `isResume` mode on sport-profile reactivation — revises A7's "re-adding a deleted profile behaves
  like a fresh create". New `Boolean isResume` on `CreateUserSportProfileRequest`; when `true`,
  `createProfile` forks to a new private `resumeProfile()` that **purely reactivates** the caller's
  soft-deleted row — stored scalar columns (`skillLevel`/`bio`/`preferredPosition`/
  `yearsOfExperience`) kept verbatim, stored `attributes` run through A10's
  `ProfileAttributeFilter.retainDefined` prune **only** (no request merge, no `null`-delete), the
  rest of the request body ignored. `400` if there is no soft-deleted row, or the row is currently
  active (reuses A7's "already has a profile" message). **Scope grew at pickup (user-directed),
  twice:** (a) `isResume` went from a null-check merge to pure reactivation, and a no-op resume is
  now a `400` not a silent fresh create; (b) `GET /api/sports/profiles/user/{userId}` gained
  `?includeInactive=true` (backed by a new `getUserProfiles(UUID, boolean)` overload — the single-arg
  stays active-only so `SessionServiceImpl.discoverSessions` / `GroupServiceImpl.getGroupIdsBySportProfiles`
  are untouched) and became **owner-only**: a `SecurityConfig` matcher
  (`GET /api/sports/profiles/user/*` → `authenticated()`, ahead of the `/api/sports/**` permit) so
  anonymous → `401`, plus `@PreAuthorize` + a controller `principal == {userId}` check so an
  authenticated non-owner → `403`. `skillLevel`'s `@NotNull` became an `@AssertTrue` cross-field
  getter (required unless `isResume`). No migration/entity/repo change (`findByUserId` already
  existed). **Client breakage acknowledged:** `useSportProfilesForUser` calls that list route for
  arbitrary users (ProfilePage/FriendsPage/search chips) and will now `401`/`403` — 2 client tickets
  filed alongside (resume/fresh confirm UI; adapt other-user display). New: 7
  `UserSportProfileServiceImplSpec` cases, new `SportProfileResumeAndVisibilityIntegrationTest`
  (7 cases). Green: `:modules:sport:sport-impl:test`, `:modules:auth:auth-impl:test`, full
  `:server:test`, full `./gradlew build`.
- **Client CLIENT-SESSION-22 (`DONE`, 2026-09-22,
  `client/docs/MVP/CLIENT-SESSION-22_DISCOVER_SEARCH_FILTER_UI.md`):** wired Discover's previously-
  inert Date/Time/Location pills to the real backend contract (SESSION-25/37/39). **Scope widened at
  pickup** (absorbing **CLIENT-SESSION-25** and **CLIENT-SESSION-26**, both marked `SUPERSEDED`):
  the Date pill is a multi-select (reuses `SessionStartTimePicker`'s Today/Tomorrow/next-5-days +
  calendar pattern, capped at 8 to match `/discover/counts`), rendering results as collapsible
  per-date sections (`DiscoverDateSection`), each with its own lazy `/discover` fetch + independent
  `useInfiniteQuery` load-more; the earliest checked date is sent to `/discover`, all checked dates
  to `/discover/counts`. New `useDiscoverFilters` (replaces `useDiscoverSessions`/
  `filterDiscoverSessions`) shared by `useMatchesPageData`/`useDiscoverModalData`; `useDiscoverDateSections`
  calls `useInfiniteQuery` a fixed, literal 8 times (no `useInfiniteQueries` in the installed
  TanStack Query 5.101) rather than in a loop, keeping every call Rules-of-Hooks-compliant. The
  Location pill combines favorites (`useFavoriteLocations`) and a typeahead search
  (`useLocationSearch`) — reverses the ticket's own original "no location-search UI" framing since
  both hooks already existed; disabled when the sport pill is "all" (both endpoints are sport-scoped).
  `viewerZoneId` sent on every call (SESSION-33/34/35 shipped since filing), absorbing that slice of
  **CLIENT-SESSION-24**'s scope (delta noted on its own file). Server-side `title` (debounced via
  the existing `useDebouncedValue`) replaces the old client-side substring filter. Uses real Radix
  `Popover` for every pill despite being nested inside `SessionDiscoverModal`'s own Dialog —
  confirmed safe via `CreateSessionModal`'s `LocationFavoritesDropdown` precedent (`Popover` defaults
  non-modal; only `DropdownMenu` needed `modal={false}`) — ⚠️ **this conclusion turned out
  incomplete, see Delta 2 below**: it was right that `Popover`'s own modal focus-trap doesn't
  conflict, but missed a separate `Dialog`-side pointer-events lock that made every pill unclickable
  live. tsc/eslint clean; Vitest 1373/1373 green
  (7 new test files); `e2e` 81 passed / 2 failed (2 pre-existing `friends-journey`/
  `feed-groups-journey` parallel-load flakes, reproduced identically on stashed clean master); no
  baselined visual-regression surface exists for the Matches page's Discover panel, so
  `visual-regression` wasn't run.
  **Delta (2026-09-22, same day, post-ship):** user requested 4 more changes on the same branch —
  `DiscoverDatePicker`'s checklist rows now show Tomorrow's own date (`Tomorrow (dd/MM)`, new
  `formatDiscoverDateOptionLabel`); `SessionDiscoverModal` (rail's "Join a match") simplified to
  today-only — title "Discover today session", no `/discover/counts`, no date sections/pill, flat
  list + `loadMore()` (new `useDiscoverModalFilters`/`useDiscoverTodaySessions`, `DiscoverSearchBox`/
  `DiscoverResultsList` extracted and shared with the full-page panel); `DiscoverTimeFilter` trigger
  label changed to `"Start before/after {time}"`, popover redesigned to a horizontal
  `[Before][Hour][Minute][After]` row with Before/After as an on/off toggle and 24h-validated,
  `now()`-prefilled number inputs; new "Discover more" footer link navigating `/matches`. Along the
  way, fixed a self-inflicted cascading test failure in `DiscoverTimeFilter.test.tsx` (`userEvent` +
  `vi.useFakeTimers()` hangs — this codebase's existing convention is `fireEvent` under fake timers,
  per `FriendChatPanelView.test.tsx`'s precedent). Full suite re-verified: Vitest 187/187 files,
  1383/1383 tests green; tsc/eslint clean; `e2e` 82 passed / 1 failed (the same pre-existing
  `feed-groups-journey` flake, re-confirmed against clean master — the earlier-seen second failure
  was parallel-worker contention on `matches-journey`, not a real regression).
  **Delta 2 (2026-09-22, same day):** user reported `DiscoverTimeFilter`'s Before/After buttons
  "can't be selected" — real, confirmed bug, not a misunderstanding. Root cause: a *modal* `Dialog`
  sets `pointer-events: none` on `<body>` while open and restores `auto` only on its own Content
  node; `Popover`'s portaled content is a *sibling* of that Content under `<body>`, not a
  descendant, so it inherited `none` — visually on top, every click passed through to whatever
  Dialog content sat underneath instead (a `SessionCard` title). Fixed at the shared primitive
  (`shared/ui/popover.tsx`: `pointer-events-auto` on `PopoverContent`), covering every `Popover`
  usage, not just this one. New real-browser e2e regression test (jsdom can't reproduce this class
  of bug at all) in `home-feed-journey.spec.ts`, plus new `sessionsEmpty` MSW override
  infrastructure (`SessionDiscoverModal` had zero prior e2e coverage — nothing ever opened it).
  Verified the fix and the test both ways (revert → test fails with the real symptom; restore →
  green). Two related, deferred findings from the same investigation filed as real backlog tickets
  rather than left as prose: **CLIENT-SESSION-27** (Escape closes the whole modal, not just the
  popover) and **CLIENT-SESSION-28** (the Location filter's search input can't be typed into in
  this modal — a Dialog focus-trap issue, same root cause family, different Radix subsystem).
- **Client CLIENT-SESSION-21 (`DONE`, 2026-09-14,
  `client/docs/MVP/CLIENT-SESSION-21_PREPARING_SESSION_WARNING_AND_COMPLETION.md`):** the client
  half of backend SESSION-24's new `PREPARING` session status. `CreateSessionModal`'s Location and
  Fee both lose their required-ness (Fee's state now starts `undefined`, no more default `FREE`),
  with a new amber informational banner explaining the session will be created `PREPARING` if
  either is left blank. New `SessionPreparingCompletion` in `SessionDetailModal` (creator/owner-
  admin only, PREPARING sessions only) completes whichever field is still missing, reusing
  `CreateSessionModal`'s own `LocationPicker`/`FeeTypeFields` (the latter extracted into its own
  file) via the previously-unconsumed `useUpdateSession` hook — the first "edit session" UI this
  codebase has. Also fixed the real button-visibility gate the ticket's own scope named wrong
  (`shared/lib/sessionParticipation.ts`'s `getParticipationAction`, not `SessionDetailModal`'s
  `canJoinOrLeave`) — all three PREPARING-aware call sites (that one, `canJoinOrLeave` for the
  approval queue, `groupSessionsByDate.ts`'s `ACTIVE_STATUSES`) now include it. `Session.location`/
  `.feeType` become nullable; 4 read sites null-guarded. `session.details.updated` added to
  `NotificationType`. **Delta (same day, user feedback):** the Preparing banner moved from the
  scrollable form body into the footer, left of "Create session", so it stays visible regardless
  of scroll position; each fee checkbox (and the amount input) also gained un-select — clicking an
  already-checked one, or clearing the amount to empty, goes back to "no fee picked" rather than
  staying stuck once chosen (the now-unreachable "Amount is required." validation branch was
  removed rather than left dead). tsc/eslint clean; Vitest 181 files / 1333 green; e2e 83 passed
  (`matches-journey` gains a create-without-location/fee → complete → Scheduled step).
  Visual-regression baselines regenerated via `/updatebaseline` (2026-09-15): 9
  `app-create-session-modal` files changed as predicted (SHA-256 verified against the committed
  set); the other 102 came back byte-identical, confirming the local Windows noise floor was pure
  noise. `app-session-detail-modal`'s baselines turned out correctly untouched — none of its 7
  states render a `PREPARING` session with `canManage`, so the completion UI never appears in any
  of them; the ticket's own doc was corrected, and `CLIENT-SESSION-23` gets a note to add that
  visual coverage.
- **Client CLIENT-SESSION-19 (`DONE`, 2026-09-11,
  `client/docs/MVP/CLIENT-SESSION-19_ADD_MODAL_FOR_PROFILE_DEFINITION_LIST.md`):** `DefinitionListField`'s
  "Add" (profile Settings tab, per-sport `DEFINITION_LIST` attributes) now opens the same shared
  add-modal `CLIENT-SESSION-17`'s `#ref` "Other…" affordance uses, instead of appending a blank row
  directly — replaces the inline behavior entirely (user decision). New `AddDefinitionRecordModal`
  (`shared/components/attributeFields/`), extracted from `RefField`'s previously-inline record-base
  modal so both callers share one implementation; `RefField`'s own behavior/tests unchanged. Writes
  still flow through the existing profile `PUT` `attributes` merge — no new backend contract.
  Vitest 180 files / 1309 green; e2e 83 passed (one `friends-journey` parallel-load flake, 1/1
  isolated). 5 visual baselines regenerated via `/updatebaseline` (2026-09-12):
  `profile-settings-{375,768,1280}.png` (new field + bundled `grid-2` Skill level/Years-of-
  experience tweak) and `profile-settings-inactive-{768,1280}.png` (the `grid-2` tweak alone,
  found only at `update-baselines` time — it applies regardless of active/inactive state); all
  other 106 baselines byte-identical.
- **Client SPORT-16 (`DONE`, 2026-09-10, `client/docs/MVP/SPORT-16_CLIENT_SIDE_LAYOUT_RESOLUTION.md`,
  impl `..._IMPL.md`):** consumes `common` C11's **raw** presentation fields client-side (C11 narrowed
  to "validate the shape on an admin write, carry the rest raw"). Three steps: **(1) `layout.format`
  locale-map resolution** — `ResolvedAttributeLayout.format` `string`→`Record<string,string>`
  (reverses a SPORT-13 assumption); new `resolveFormatMap` (`map['en-US'] ?? map['en']`, else
  unformatted — the resolved schema drops `defaultLocale` so `'en'` is the fallback) resolved inside
  `normalizeLayout`, so `NumberField`/`StringField`/`attributeValues` are untouched; 13 `format:'…'`
  fixtures → `{ en:'…' }`. **(2) `#ref` `fieldLayouts` merge** — new `refFieldLayouts.ts`
  `applyRefFieldLayouts(defsMap, node)` returns a new `definitionsByName` with the `#ref`'s
  definition entry's fields' `layout`/`hidden` overridden (whole-object replace; `{hidden}`-only
  keeps own layout; unknown keys ignored; no mutation) — applied in `RefField` + `SessionAttributesSummary`
  with **zero renderer signature changes**. **(3) `#ref`→base `layout` inheritance** (C11's open
  decision resolved **client-side**) — new `findAttributeByPath`; `SportAttributesFields` +
  `SessionAttributesSummary` gain an optional `refBaseSchema` prop, `#ref` layout =
  `node.layout ?? findAttributeByPath(refBaseSchema, prefillKey)?.layout`; `RefField` gains a
  `layout?` prop (defaults to `node.layout`). Data: `useSportAttributeSchema` wired into
  `useCreateSessionModalData` + `useSessionDetailModalData` (its `['sportAttributeSchema', sportId]`
  query cache is the "load-once / check-then-fetch" layer — no Zustand/sessionStorage), threaded via
  `useMatchesPageData`/`useDiscoverModalData` + 6 modal render sites. `tsc`/`eslint` clean; Vitest
  **179 files / 1301 passed** (+2 files, +25). **E2E:** `pnpm e2e` 82 pass / 1 fail
  (`friends-journey` — passes 1/1 isolated; `ws proxy ECONNABORTED` parallel-load flake, no
  friends/chat code touched). **Visual-regression:** no baselined surface touched (no MSW seed sets
  `layout`/`format`/`fieldLayouts`) — a failing run is the Windows noise floor, no `update-baselines`.
- **Client SPORT-15 (`DONE`, 2026-09-10, `client/docs/MVP/SPORT-15_READ_ONLY_LAYOUT_PARITY_AND_REF.md`,
  impl `..._IMPL.md`):** 3 of 3 — the attribute-layout split's **read-only parity** plus a new
  `hidden` flag. `SessionAttributesSummary` / `attributeValues` now honour `layout` in the read
  view: `format` on scalar values (via SPORT-13's `formatAttributeValue`); `LIST` display
  `chips`(default)/`comma`/`bullets` (SPORT-14 editable ids silently → `chips`); `DEFINITION` record
  `grid-2` (`inline` ≡ `stacked` here — the read `<dl>` is already label-left); `group`
  `grid-2`/`grid-3`/`flat`/`inline` (new `GridPairs` helper); `DEFINITION_LIST` `table` /
  `accordion` (collapsible, reuses `Collapsible`); `layout.icon` on headings/terms via
  `renderHeadingLabel`. **`#ref` composition** — `RefField` (edit) resolves `node.layout.id` against
  the composed set (`SINGLE` → `dropdown`/`radio`/`segmented`, `LIST` →
  `checkboxes`/`chips`/`multiselect`/`ordered`) keeping the choice/Other wiring shared; the `#ref`
  read branch composes automatically. **`hidden`** (schema flag, backend half `common` C11,
  scope-expanded same day): a `hidden` attribute/record-field/group renders no editor input and no
  read row, but its stored value round-trips untouched; mutually exclusive with `required` (C11
  validator; client `hidden` wins) — filtered next to the existing `isAvailable` checks in
  `SportAttributesFields` / `DefinitionFields` / `SessionAttributesSummary` / `renderRecord`.
  `hidden?` added to 5 raw + 3 resolved commons in `shared/types/sport.ts`. Every default branch =
  pre-SPORT-15 markup; no MSW seed sets `layout`/`hidden`. New: `RefField.test.tsx` (12) +
  `RefField.stories.tsx`, `SessionAttributesSummary` SPORT-15/`hidden` test + story blocks. `tsc`/
  `eslint` clean; Vitest **177 files / 1276 passed**. **E2E:** `pnpm e2e` 72 pass; 11 documented
  parallel-load flakes (`a11y` ×8, `feed-groups-journey` "reappear" ×3), 43/43 isolated incl.
  `matches-journey`. **Visual-regression:** no baselined surface touched; stash-and-rerun shows an
  identical 33-fail Windows noise floor on clean `master` — no `update-baselines` dispatch.
- **Client SPORT-14 (`DONE`, 2026-09-09, `client/docs/MVP/SPORT-14_CONTAINER_ELEMENT_LAYOUTS.md`,
  impl `..._IMPL.md`):** 2 of the 3-ticket attribute-layout split — the **container elements** now
  honour SPORT-13's `layout` object. `group`: `section` (default) / `grid-2` / `grid-3` / `inline`
  (label-left, CSS-only — arms untouched) / `flat`, all keeping the collapsible wrapper.
  `DEFINITION`: `stacked` / `inline` / `grid-2`. `DEFINITION_LIST`: `cards` / `table` (scalar
  fields only — a `LIST`/`DEFINITION` field degrades to `cards` + warn) / `accordion`. `LIST`
  container: `checkboxes` (default — the design doc's "`chips` is current" label was stale) /
  `chips` / `multiselect` (native `<select multiple>`) / `ordered` (reorder the stored array).
  `layout.icon` on `group`/`DEFINITION`/`DEFINITION_LIST` headings via a new `headingIcons.tsx`
  registry (Tabler names + local `IconShuttlecock`/`IconRacket`, placeholder art `TODO`); unknown
  name → no icon + warn; decorative (`aria-hidden`). Every default branch reproduces its
  pre-SPORT-14 DOM verbatim (`renderHeadingLabel` returns a bare string with no icon); reuses
  `normalizeLayout`/`pickLayoutId`/`devWarn`. No `sport.ts` migration, no backend change (`common`
  C11), no MSW seed sets `layout`. New: `ListField`/`DefinitionFields`/`DefinitionListField`/
  `headingIcons` `.test.tsx` + `.stories.tsx`, a `SportAttributesFields` SPORT-14 test block +
  layout stories; `RecordField` exported for the `table` cell render. `tsc`/`eslint` clean; Vitest
  **176 files / 1248 passed** (+4 files / +35 cases). **E2E:** `pnpm e2e` 75 passed; 8 `a11y.spec.ts`
  failures under concurrent load (`[WebServer] ECONNABORTED`) — same Windows suite-parallelism flake
  as SPORT-13, `a11y.spec.ts` 31/31 isolated. **Visual-regression:** no baselined surface touched
  (default DOM verbatim, no seed sets `layout`); stash-and-rerun shows every diff byte-identical to
  clean `master`, so it's the documented Windows noise floor — no `update-baselines` dispatch.
  SPORT-15 (read-only parity + `#ref` composition) is 3 of 3.
- **Client SPORT-13 (`DONE`, 2026-09-09, `client/docs/MVP/SPORT-13_SCHEMA_DRIVEN_ATTRIBUTE_LAYOUT.md`,
  impl `..._IMPL.md`):** 1 of a 3-ticket split (SPORT-14 container layouts, SPORT-15 read-only
  parity + `#ref`) that picks up the schema-driven `widget`/`display` scope SPORT-7 deferred.
  Adds an optional `layout` **object** (`{ id, icon?, format? }` — `format` localizable like
  `label`, so a locale map raw / resolved string in the `Resolved*` twins) to the attribute-schema
  node types, threaded through `AttributeControlBaseProps` into the four scalar arms. `StringField`
  gains `textarea`/`readonly-text`; `NumberField` `stepper`/`slider`/`readonly-text` (slider →
  input + warn without bounds); `BooleanField` `checkbox`/`segmented` (default stays `switch`);
  `EnumField` `radio`/`segmented` (→ dropdown + warn past 5 options). **Scope addition (user):**
  an `ENUM` selection is also **clearable** — an `×` on the `dropdown` when set, and
  click-selected-to-deselect on `radio`/`segmented` (opt-in `allowDeselect` on the primitives);
  no baselined surface renders an editable `EnumField` so nothing shifts. Each arm's `default:`
  reproduces its pre-SPORT-13 DOM verbatim; absent/malformed/unknown `layout` → default +
  deduped dev `console.warn` (`shared/lib/devWarn.ts`). New `formatAttributeValue()` (closed
  NUMBER/STRING pattern grammar via `Intl.NumberFormat`, display-only), `normalizeLayout`/
  `pickLayoutId` guards, and three native token-styled primitives (`radio-group`,
  `segmented-control`, `slider` — no new Radix deps, matching the `Select`/`Switch` precedent) +
  a `border-hairline-l` utility. No backend change (that's `common` C11); no MSW seed sets
  `layout`, so every existing surface renders byte-identically. New: `formatAttributeValue` +
  4 arm `.test.tsx` + 4 arm `.stories.tsx` + a `ScalarLayouts` composite story; `tsc`/`eslint`
  clean; Vitest **172 files / 1213 passed**. **E2E:** `pnpm e2e` 75 passed; 8 `a11y.spec.ts`
  home-feed/groups failures under concurrent load (`[WebServer] ECONNABORTED`) — a
  suite-parallelism flake, `a11y.spec.ts` 31/31 green re-run isolated. **Visual-regression:** no
  baselined surface changes (default DOM verbatim, no seed sets `layout`); the Windows noise-floor
  diff reproduces at the same magnitude on stashed `master`, so no `update-baselines` dispatch.
- **Client CLIENT-SESSION-17 (`DONE`, 2026-09-08, `client/docs/MVP/CLIENT-SESSION-17_REF_ATTRIBUTE_SINGLE_MULTI_SELECT.md`):**
  two folded concerns. **Part A** — migrated `shared/types/sport.ts`'s resolved attribute god-type
  to a **discriminated union on `type`** (7 arms + a `ResolvedRefAttribute` arm narrowed by a new
  `isRefAttribute` guard, since a `#ref` node carries an inherited base `type` and can't be
  discriminated by it) and split every attribute surface into **one component per arm** under
  `shared/components/attributeFields/` (`StringField`…`DefinitionListField`, `RecordField`
  dispatcher), dispatched with `assertNever` exhaustiveness + a runtime unknown-type guard.
  Rendered output byte-identical (full Vitest + the pre-existing 624-line
  `SportAttributesFields.test.tsx` prove it). ADMIN-2/5 editors are a JSON textarea, not a per-type
  surface — untouched (ticket SC-2). **Part B** — a `#ref` session attribute (`prefillable`,
  A23/C9) now renders as a single-select dropdown (`cardinality: SINGLE`, all bases) / multi-select
  checkbox list (`LIST`) whose choices are the creator's own profile value(s) at `prefillKey`
  (`deriveRefChoices`), not a one-shot pre-fill — CLIENT-SESSION-15's `buildSessionAttributePrefill`
  value-seeding is deleted. Read side (`SessionAttributesSummary` in `SessionDetailModal`) maps a
  `#ref` node onto an `effectiveRenderType` by `cardinality` (a `LIST` `#ref` stores an array, a
  `SINGLE` a single instance — the inherited scalar `type` doesn't describe the shape).
  Each control ends in an **"Other…"** affordance opening a nested `Dialog` for a value not on the
  profile (free-text; the suggested-results typeahead is follow-up **CLIENT-SESSION-18**, blocked
  on backend A14; reusing the modal to add to the profile's own `DEFINITION_LIST` is
  **CLIENT-SESSION-19** — both filed at pickup). Draft values accumulate per node in
  `useCreateSessionModalData` (`refDraftOptions`), session-local, never written to the profile.
  New optional `refChoiceSource`/`refDraftOptions`/`onAddRefDraftOption` props on
  `SportAttributesFields`, threaded through `CreateSessionModal` + all 5 render sites; the profile
  Settings tab passes none. New tests: `refChoices.test.tsx`, `sessionAttributePaths.test.ts`,
  `sport.test.ts`, `assertNever.test.ts`, an 8-case `#ref` block in `SportAttributesFields.test.tsx`,
  `Ref*` stories. Also **fixed a latent CLIENT-SESSION-16 bug**: `useMatchesPageData` spreads
  `...createSessionModalData` then `...sessionDetailData`, both of which now expose
  `sessionAttributeSchema` — the later spread shadowed the create-form one with the detail one
  (null unless a detail modal is open), so `CreateSessionModal`'s "Session detail" section never
  rendered on `/matches`; bound both explicitly (`detailSessionAttributeSchema` for the detail
  modal). `tsc -b` + `eslint` clean; full Vitest **167 files / 1169 green**.
  **E2E:** `e2e` project (run alone) 82 passed, 1 pre-existing parallel-load flake
  (`friends-journey:13`, green isolated). New standalone `matches-journey.spec.ts` `#ref` test —
  renders the controls **and asserts the intercepted `POST /api/sessions` `attributes` payload**
  (`{ 'match/racketModel': [...], 'match/format': 'Doubles' }`) — plus step 9 now asserts the
  read-only `#ref` summary (`mockDiscoverableSession` gained `attributes`). MSW: Badminton session
  schema gains two `#ref` nodes with `cardinality`, profile fixture stocks `gear/racketModels`, new
  `mockBadmintonLocation` (search filters by sportId). **Visual regression:** 3 **new** baselines
  `create-session-session-detail-ref-*` + 3 **changed** `session-detail-not-joined-*` (the
  `not-joined` state now frames the read-only `#ref` summary) — regenerated via `/updatebaseline`
  (2026-09-09), SHA-256 confirmed exactly those 6; every other baseline byte-identical (Part A
  changed no markup).
- **Client CLIENT-SESSION-16 (`DONE`, 2026-09-08, `client/docs/MVP/CLIENT-SESSION-16_SESSION_ATTRIBUTES_READ_ONLY_IN_DETAIL_MODAL.md`):**
  read-only view of a session's stored `attributes` in `SessionDetailModal`. New self-contained
  `SessionAttributesSummary` (`{ schema, values }`, presentational) walks the resolved session
  attribute schema (A17) in array order and emits a term/value `<dl>` — `STRING`/`NUMBER` plain,
  `BOOLEAN` → Yes/No, `ENUM` → the option's label (never the raw value), `LIST` → chips,
  `DEFINITION`/`DEFINITION_LIST` → nested `<dl>`; skips empty values, `isAvailable:false`
  nodes/subtrees, and unknown types; returns `null` when nothing survives so the modal mounts it
  unconditionally. Chosen over a `readOnly` flag on the ~400-line editable `SportAttributesFields`
  (confirmed at pickup). `useSessionDetailModalData` gains
  `useSessionAttributeSchema(sessionQuery.data?.sportId)` (disabled until a session id resolves, so
  no extra request on a plain page); the value threads through `useMatchesPageData` /
  `useDiscoverModalData` / `AppShell` to a new optional `sessionAttributeSchema` prop on
  `SessionDetailModal`, rendered after the fee line when both schema and `session.attributes` are
  present. 6 modal call sites each get one prop line. No new types, no store change. 12 new Vitest
  cases (`SessionAttributesSummary.test.tsx` ×9 + `SessionDetailModal.test.tsx` ×3),
  `SessionAttributesSummary.stories.tsx` (AllTypes / Partial / Empty). `tsc -b` + `eslint` clean;
  full Vitest suite 1156 green.
  **E2E:** `matches-journey` green; one `feed-groups-journey.spec.ts:473` failure is a pre-existing
  parallel-load flake (passes in isolation; never opens a session detail modal). No `e2e/flows/`
  spec changed. **Visual regression:** no baselined surface touched — no `e2e` session fixture sets
  `attributes` and `mockSession` (Pickleball) has no session schema, so the summary never renders;
  stash-and-rerun of `app-session-detail-modal.spec.ts` produced the same ~3.8k–4.8k-px noise-floor
  diffs with the change stashed as applied.
- **Client ADMIN-5 (`DONE`, 2026-09-07, `client/docs/MVP/ADMIN-5_SESSION_ATTRIBUTE_SCHEMA_EDITOR.md`):**
  the admin authoring surface for A17's session attribute schema. `AttributeSchemaEditor` made
  generic (`<T extends object>`) and mounted a second time in `AdminSportsPage` for the raw session
  document — admin `GET /api/sports/all/{id}/session-attribute-schema` + `PUT` via new siblings
  `useSessionAttributeSchemaAdmin` / `useReplaceSessionAttributeSchema`, new
  `adminKeys.sessionAttributeSchema` key, new `SessionAttributeSchema`/`SessionAttributeGroup`/
  `SessionAttributeNode` types in `shared/types/sport.ts` (1:1 with the A17 DTOs, polymorphic
  `#ref`-or-own node), 2 new MSW handlers. **Scope grew (user decision, at the Phase 1 gate):**
  (1) all three detail-panel sections (Sport fields / Profile attributes / Session attributes) are
  now collapsible via a shared `CollapsibleSection` — `CollapsibleContent forceMount` +
  `data-[state=closed]:hidden` is load-bearing: Radix's default unmount-on-collapse would tear down
  an editor's draft and fire its `onDirtyChange(false)`, silently discarding an edit and clearing
  the `/admin` unsaved-changes guard; (2) a read-only pretty-printed pop-up viewer
  (`SchemaViewerDialog`, no new dependency) on both schema editors, raw-text fallback when the
  document does not parse. `AttributeSchemaEditor` dropped its own `<h3>` (title now the section
  trigger); "Attributes" section renamed "Profile attributes". Guard now
  `areFieldsDirty || isSchemaDirty || isSessionSchemaDirty`. 10 new Vitest cases across
  `AdminSportsPage.test.tsx` / `AdminLayout.test.tsx`, `CollapsibleSection.stories.tsx` +
  `AttributeSchemaEditor` `SessionSchema` story. `tsc -b`/`eslint` clean; full suite **1143 green**
  (1 pre-existing unrelated flake in `features/chat/useChatConversation.test.tsx`, passes in
  isolation). **Visual regression:** no `/admin` baseline exists — no baseline change expected; a
  failing `visual-regression` run is the Windows noise floor. No `e2e/flows/` spec changed; the 2
  new MSW handlers keep `admin-sports`/`admin-route-guard` green.
- **Client CLIENT-SESSION-15 (`DONE`, 2026-09-07, `client/docs/MVP/CLIENT-SESSION-15_SESSION_ATTRIBUTES_IN_CREATE_MODAL.md`):**
  session attributes in `CreateSessionModal`. The (placeholder) "Session detail" collapsible now
  renders the sport's *session* attribute schema (A17) via the existing `SportAttributesFields`,
  or is hidden entirely when the sport has none. The query hooks stay out of the presentational
  modal — `useCreateSessionModalData` (the existing query boundary) owns
  `useSessionAttributeSchema(createFormSportId)` + `useRawMySportProfiles()` + the attributes draft
  and passes 3 props down (forwarded by all 5 host pages). New `sessionAttributePrefill.ts`:
  `buildSessionAttributePrefill` seeds every `prefillable` (`#ref`) node from
  `profile.attributes[prefillKey]` (a full `/`-path post-SPORT-7 — direct read) at the session
  node's own path, but only when the stored value passes a per-kind shape check (guards against
  profile/session schema drift); `defaultValue` seeding is left to `SportAttributesFields`. Pre-fill
  is a render-phase state adjustment (not an effect); `submitCreate` folds the draft — trimmed to
  the current schema's paths — into the create payload as `attributes` (omitted when empty).
  **Scope change (user decision):** a Sport change now resets the *whole* modal — a render-phase
  field reset (`seededFrom` pattern) in `CreateSessionModal` plus `useCreateSessionModalData`
  clearing the chosen location + attributes draft; no `key` change, no host-page wiring change.
  New MSW `GET /api/sports/:id/session-attribute-schema` handler + Badminton seed (one `#ref` node,
  one `defaultValue` node; Pickleball none). Real backend confirmed accepting + server-filtering
  `POST /api/sessions` `attributes`. `tsc -b`/`eslint` clean; full suite **163 files / 1134 green**.
  **Visual regression:** no baselined surface touched — the "Session detail" section sits below the
  fixed-height dialog fold in `app-create-session-modal.spec.ts`; two `update-baselines` dispatches
  confirmed all 108 baselines byte-identical (an earlier "6 change" prediction was wrong).
- **Client CLIENT-SESSION-14 (`DONE`, 2026-09-07, `client/docs/MVP/CLIENT-SESSION-14_SESSION_ATTRIBUTE_SCHEMA_HOOK.md`):**
  scaffolding for the session-attribute client work (CLIENT-SESSION-15/16), no UI. New
  `shared/hooks/useSessionAttributeSchema(sportId)` — a 1:1 sibling of `useSportAttributeSchema`
  (same `{ data, isLoading, isError }` shape, same disabled-query guard) hitting A17's
  (`modules/sport/sport-impl`) member endpoint `GET /api/sports/{sportId}/session-attribute-schema`,
  query key `['sessionAttributeSchema', sportId]`; `data: null` (not error) when the sport offers
  no session schema. `Session.attributes?: Record<string, unknown> | null` added to
  `shared/types/session.ts` (mirrors `SessionResponse.attributes` from SESSION-23, `modules/session`).
  **Scope change at pickup (user decision):** also added optional `prefillable?`/`prefillKey?` to
  `ResolvedSportAttributeDefinition` in `shared/types/sport.ts` — the two fields A17 added to the
  backend DTO for `#ref` nodes — done here as type scaffolding so CLIENT-SESSION-15 touches no
  shared type. All three additions are optional, so every existing consumer is compatible as-is. 5
  new Vitest cases, no components/stories/MSW/E2E. `tsc -b` + `eslint` clean, full Vitest suite
  1110 green. No baselined surface touched — `visual-regression` unaffected.
- **Client SPORT-7 (`DONE`, 2026-09-07, `client/docs/MVP/SPORT-7_ATTRIBUTE_FIELDS_ORDER_AND_LAYOUT.md`):**
  client half of backend **A19** (schema v3). `SportAttributesFields` reworked: (1) groups/attributes
  render in **array order** — `order?` removed from all six `shared/types/sport.ts` schema
  interfaces; (2) **nested groups** — `SportAttributeGroup`/`ResolvedSportAttributeGroup` gain a
  self-referential `groups?`, rendered by a recursive `GroupSection` (each a `Collapsible`,
  `defaultOpen`, heading wraps the trigger for the WAI-ARIA accordion pattern; depth ≥ 1 indented
  with a left border); `isAvailable` parent-wins at every depth; (3) a group's own primitive fields
  flow in a `grid-cols-1 sm:grid-cols-2` grid, DEFINITION/DEFINITION_LIST `sm:col-span-2`; (4)
  **path-keyed I/O** — `values`/`onChange` key by each attribute's full `/`-separated path from the
  schema root (`gear/rackets/tension`), built while walking the tree; `defaultValue` seeding
  recurses. `UserSportProfileResponse.attributes` map shape unchanged, only the key convention.
  MSW `resolveAttributeSchema` recursion + `order` drop; the mock Badminton schema gains a real
  nested `gear/rackets` sub-group. Picked up ahead of CLIENT-SESSION-15 (queue reorder, user
  decision). `tsc -b`/`eslint` clean; Vitest green (`SportAttributesFields` 29 cases). **Visual
  regression:** `profile-settings-{375,768,1280}.png` regenerated via the `client-ci`
  `update-baselines` dispatch (grid + collapsible chevrons + the nested `Rackets` sub-group);
  SHA-256 confirmed exactly those 3 changed, the other 105 byte-identical (incl.
  `app-sport-reactivate`'s 21, which screenshot the no-schema Pickleball tab or non-mounting
  dialogs).
- **Client SPORT-9 (`DONE`, 2026-09-04, `client/docs/MVP/SPORT-9_NUMBER_AND_BOOLEAN_ATTRIBUTE_CONTROLS.md`):**
  client half of backend A16 — `NUMBER`/`BOOLEAN` render cases added to `SportAttributesFields`'
  two `switch (type)` blocks (top-level `AttributeField` and nested-record `DefinitionField`,
  covering inner-position for free). `SportAttributeType` extended to a 7-member union; optional
  `min`/`max` mirrored onto the raw and resolved definition/field types. `NUMBER` →
  `<input type="number" step="any">`, `min`/`max` mirrored as input attrs, value bound as
  `number | undefined` via `valueAsNumber` (never `NaN`/`''`). `BOOLEAN` → reuses the existing
  `Switch` primitive (SPORT-10) rather than a second checkbox pattern. MSW's `resolveField`/
  `resolveAttributeSchema` (`e2e/mocks/handlers/sport.ts`) thread `min`/`max` through for
  correctness, even though no fixture uses them yet. 5 new Vitest cases + 4 new Storybook stories
  (existing `DEFINITION`-hosting stories gained both types as definition fields for free via the
  shared `referenceDefinition` fixture). No sport's live schema declares either type yet, so no
  visible production change and no baselined surface touched — `visual-regression` unaffected.
  `tsc -b`/`eslint` clean, Vitest green. **Also fixes a pre-existing Settings-tab bug found while
  testing** (folded in, see the ticket's Delta): after Save the form stayed dirty forever whenever
  the server normalised the value (empty attribute stripped, out-of-range `NUMBER` dropped) —
  `useSportProfileSettingsTabData.save()` now re-baselines the draft from the mutation's returned
  row, so `isDirty` / the Save button / the unsaved-changes guard clear correctly.
- **Client SPORT-12 (`DONE`, 2026-09-04, `client/docs/MVP/SPORT-12_DEACTIVATE_REACTIVATE_UI_VISUAL_REGRESSION.md`):**
  new `visual-regression` coverage for SPORT-10's deactivate/reactivate chrome, which shipped with
  none — one new `e2e/visual/app-sport-reactivate.spec.ts` (cross-page surface, own file, same
  precedent as `app-session-detail-modal.spec.ts`), 7 states × 3 breakpoints = 21 new baselines: the
  Settings-tab inactive/read-only state, `SportProfileStatusConfirmDialog` (deactivate/reactivate),
  `ReactivateSportNudgeDialog` (sport-pill/group), and the muted `SportSwitcher` pill (plain/as
  active filter). Every trigger flow reuses selectors already proven by SPORT-10's own e2e
  functional specs. No product code changed. **Visual regression:** all 21 are new baselines
  (nothing existing changes) — **regenerated via the `client-ci` `update-baselines` dispatch**
  (its first lean regen-only run) and applied; SHA-256 confirms exactly those 21 are new, the
  other 87 byte-identical.
- **Client SPORT-8 (`DONE`, 2026-09-04, `client/docs/MVP/SPORT-8_REMOVE_PREFERRED_POSITION_FROM_PROFILE_EDITOR.md`):**
  client half of backend **A18** — removed the fixed `preferredPosition` free-text field from the
  `/profile` Settings-tab per-sport profile editor. `preferredPosition` is gone from
  `UserSportProfileResponse` (`shared/types/sport.ts`), `SportProfileEditDraft`,
  `toSportProfileEditDraft`, `buildSportProfileUpdatePayload`, `isSportProfileDraftDirty`,
  `useSportProfileSettingsTabData` (`setPreferredPosition`), `SportProfileSettingsTab` (the
  `<Input>` + prop), `ProfilePage`'s wire, and the MSW `sport.ts` handlers + `fixtures.ts`.
  `AddSportFields`/`AddSportModal` never collected it — no change there. ~16 test/story files:
  fixture-literal removals, plus the `SportProfileSettingsTab` / `useSportProfileSettingsTabData` /
  `ProfilePage` (PROFILE-10 guard) behavioural cases re-pointed onto **Years of experience** so
  draft/payload/dirty/unsaved-guard coverage is unchanged. Position is sport-specific and belongs
  in the per-sport A9 attribute schema, not a flat column. Client-first is the mandated order
  (backend still returns the key harmlessly until A18 drops the column). `tsc -b` / Vitest green.
  **Visual regression:** the 3 `profile-settings-*` baselines (`app-profile.spec.ts`) changed
  (Settings tab loses one field row) — **regenerated via the `client-ci` `update-baselines`
  dispatch** and applied; SHA-256 confirms exactly those 3 changed, the other 84 byte-identical.
- **Client SPORT-11 (`DONE`, 2026-09-04, `client/docs/MVP/SPORT-11_CALLER_SCOPED_SPORT_PROFILE_READS.md`):**
  the client half of backend A20's owner-only gate + A22's path change. The caller's own
  sport-profile read (`useRawSportProfilesForUser(userId)` → renamed `useRawMySportProfiles()`)
  now calls A22's caller-scoped `GET /api/sports/profiles` — no id in the URL, single cache key
  `['sportProfiles','me']` (was per-user); `useSportProfilesForUser` (the map-for-any-user hook)
  deleted, its mapping folded into `useSportProfiles` and a shared `sportProfileForId` helper.
  `FriendProfilePanel`'s sport-pill row is rewired onto `UserInfoResponse.activeSportIds` (U15) —
  `useFriendsPageData` no longer fires any `/sports/profiles/...` request for another user, and
  `useUserInfo` now runs for every selection (known friends included, since a friend-list row
  carries no `activeSportIds`) purely to feed the pills; core fields still come from the
  friend-list row. `activeSportIds` absent → `[]` (belt-and-braces; both A22 and U15 are merged).
  MSW `sport.ts`/`friends.ts` handlers + ~14 `*.test.tsx` URL stubs updated; 4 new
  `useFriendsPageData` cases + new `sportProfileFromId.test.ts`. `tsc -b` / `eslint` clean, Vitest
  green. No baselined surface touched — no visual-regression baseline change.
- **Client SPORT-10 (`DONE`, 2026-09-04, `client/docs/MVP/SPORT-10_ADD_SPORT_RESUME_REACTIVATION_FLOW.md`):**
  the client half of backend A20's `isResume` reactivation. New `useResumableSports()` hook reads
  `GET /api/sports/profiles?includeInactive=true` (its own key `['sportProfiles','me','all']`,
  `staleTime: 0` so it reloads on navigation) → the sports with a soft-deleted profile and no
  active one, plus their previous skill/YoE. `AddSportFields` gained a **reactivate** variant:
  when the selected sport is resumable it shows the prior skill level + YoE **read-only**
  (A20 ignores the request body on resume, so an editable field would lie), swaps the button to
  **Reactivate** (`POST { sportId, isResume: true }`) and adds **Cancel**. Wired into every
  add-sport surface (Home Feed / Groups ×2 / Matches / Profile `AddSportModal` + the inline
  `AddSportFields` gate in `CreateSessionModal` / `SessionDiscoverModal`). **Scope grew several
  times at pickup (user decision):** (1) keep the form visible with read-only pre-filled fields
  rather than a text-only confirmation; (2) the Profile-page `SportSwitcher` renders the caller's
  deactivated sports as muted pills after the active ones; (3) clicking a muted pill opens the
  **Settings tab** for that sport — where a new first control, an **Active/Inactive sliding
  switch** (new `shared/ui/switch.tsx` primitive), toggles it: *"Stop playing {Sport} for a
  while?"* → `DELETE /api/sports/profiles/{id}` (new `useDeactivateSportProfile` hook), or
  *"Welcome back to {Sport}!"* → `POST {sportId, isResume:true}`, both behind a confirm dialog
  (`SportProfileStatusConfirmDialog`). While Inactive every field + Save below is read-only via a
  native `<fieldset disabled>`. `useSportProfileSettingsTabData` now reads the `?includeInactive`
  list (new `sportKeyOverride` param) and `useUpdateSportProfile` patches both cache keys.
  `AddSportProfileSubmission` widened to a `{...} | { sportId, isResume: true }` union.
  **(4) §2e — muted pills on _every_ `SportSwitcher`, not just Profile:** on Home Feed / Groups /
  Matches, clicking a deactivated pill raises `ReactivateSportNudgeDialog` ("This sport profile is
  down. Do you want to bring it up?" — **Later** / **Yes**); **Yes** reactivates, **Later** lets
  the selection through and silences the nudge for that sport for the session
  (`inactiveSportNudgeStore`, a non-persisted Zustand store). A muted pill can now be the active
  filter (`aria-pressed`). The Groups page also nudges when a group linked to a deactivated sport
  is opened ("This is a {sportName} group, but your {sportName} profile is down…", once per group
  per session). Shared `useInactiveSportPillSelect` hook. Profile keeps the Settings-tab toggle,
  no nudge. MSW `sport.ts` handles `?includeInactive` + `isResume` + a new soft-delete `DELETE`.
  e2e: `feed-groups-journey` (reactivate variant, pill nudge "Later", Groups group-nudge "Yes"),
  `matches-journey` (pill nudge "Yes"), `profile-journey` (Settings toggle). `tsc -b` / `eslint`
  clean, Vitest **161 files / 1099 pass**, Playwright `e2e` green (`--workers=2` — default
  parallelism starves this Windows host). **Visual regression:** the 3 `profile-settings-*`
  baselines (`app-profile.spec.ts`) changed — the Settings tab gained the Active toggle row at the
  top — and were **regenerated via `/updatebaseline`** (`update-baselines` dispatch, commit
  `1fb1cf1`); SHA-256 confirmed exactly those 3 changed, the other 84 byte-identical. Dedicated
  new-surface coverage (both dialogs, the switch's inactive state, muted pills) filed as follow-up
  **SPORT-12** (repo pattern — CLIENT-NOTIF-2 / CLIENT-SESSION-12 / GRP-10).

- **Backend infra fix — JDBC session timezone (2026-09-23,
  `documentation/md/JDBC_SESSION_TIMEZONE_FIX.md`):** `GET /api/sessions/discover`'s
  `startTimeFilter`/`startTime` (SESSION-25/35) were silently returning wrong results on any
  non-UTC host — found live via a deliberately paradoxical pair of queries (a 19:00 session
  matched "before 10:28" *and* failed "after 05:00" simultaneously). Root cause: `pgjdbc` issues
  its own `SET TIME ZONE <JVM default>` on every connection, which runs *after* and silently
  overrides a JDBC-URL-level `?options=-c%20TimeZone%3DUTC` fix (confirmed both ways via a
  temporary `SHOW TimeZone` diagnostic) — so the app's own DB connections were running in this
  host's real OS timezone (`Asia/Bangkok`) instead of UTC, double-applying
  `findDiscoverSessions`'s caller-zone-offset correction. **Fixed at the JVM level**
  (`TimeZone.setDefault(UTC)`, first line of `SportConnectApplication.main()`), which is what
  pgjdbc's own sync actually reads — not a per-query or per-environment fix. Verified end-to-end
  against real seeded data (`documentation/scripts/add-test-data/`), both before/after and via a
  from-scratch clean rebuild. Host-independent going forward — doesn't require any deployment
  target (the planned AWS work, `infra/documentation/BACKLOG_MVP.md`'s INFRA-3..6) to separately
  guarantee a UTC host OS. Not yet filed as a formal SESSION-* ticket in
  `modules/session/docs/BACKLOG_MVP.md` — this was fixed directly at the user's request rather
  than through the usual `/workon` ticket flow.

- **CLIENT-SESSION-29 — complete the Discover session feature (2026-09-23,
  `client/docs/MVP/CLIENT-SESSION-29_COMPLETE_DISCOVER_SESSION_FEATURE.md`):** Location filter
  redesign (drop the search box, add a "Choose a location" flow reusing `CreateSessionModal`'s
  `LocationPicker`, dedupe-select against the existing favorites checklist) on both Discover
  surfaces; date labels switched to `<weekday>, <ordinal-day> <month>` (was `dd/MM`); three new
  filters (status, open-slot count, fee) wired to already-real `/discover` query params; a new
  "Requested sessions" section on `/matches` backed by the previously-unused `GET
  /sessions/requested` (backend SESSION-42). **Also root-caused and fixed a real cross-cutting bug**
  along the way: the ticket's own "Time filter doesn't auto-apply" symptom traced back to the same
  `Popover`-portaled-outside-a-`Dialog`/`FocusScope` DOM-containment issue CLIENT-SESSION-28 had
  already diagnosed but left unfixed — fixed at the shared primitive level (new `shared/ui/
  floatingPortalContainer.ts`: `DialogContent` provides its own Content DOM node via context,
  `PopoverContent` portals into it instead of `document.body` whenever available), which resolves
  CLIENT-SESSION-28's bug too, app-wide, for every `Popover`-inside-`Dialog` case. Confirmed no
  positioning/clipping regression from the change despite the Dialog's `overflow-hidden`/
  `transform` (Radix Popper's `strategy: 'fixed'` already accounts for a transformed containing
  block). CLIENT-SESSION-27's Escape-cascade bug is a different Radix subsystem
  (`DismissableLayer`'s mount-order layer stack) and remains open. tsc/eslint clean; Vitest 191
  files / 1405 green; e2e 83/85 (2 pre-existing, confirmed-unrelated flakes — one reproduces
  identically on unmodified `master`, the other is a parallel-worker-load flake proven via
  `--workers=1`); visual-regression stash-and-rerun: byte-identical 111/111 Windows-noise-floor
  failure set on `master` (no `/matches`-page visual spec exists in this repo at all). Found and
  flagged (not fixed — `CLIENT-SESSION-23`'s scope) a real live break: `useMySessions.ts` still
  calls `GET /sessions/mine`, which backend SESSION-27 removed 2026-09-15. **Revision (same day,
  post-build UI refinement):** modal's search-scope dropdown replaced by a sport picker
  (`DiscoverModalSportSearchBox`) that can actually re-scope the query, not just the hosting page's
  pill; page's dropdown dropped its two inert `location`/`gear` options; Date pill labels itself
  with the picked date when exactly one is selected; Location filter dropped its selected-chips row
  and truncates long names with a tooltip; Open-slots became a direct inline input (was
  Popover-hidden) and moved last in the filter row; Status became single-select; Fee's trigger label
  now reflects the max-amount too; "Load more sessions" → "Load more" plus a new "No more to load."
  end state. Vitest 191/1413 green; e2e 83/85 (same 2 pre-existing flakes, re-confirmed).
  **Revision 2 (same day):** Open-slots clamped `1..998`; Fee/Status trigger labels drop the
  filter-name prefix once set ("Free" not "Fee (Free)"); Time filter's "Start before/after HH:MM"
  shortened to "Before/after HH:MM"; Requested sessions made collapsible
  ("Requested sessions (N)" header). **Also found and fixed a real bug** Revision 1 missed: the
  Location filter's checklist rows weren't actually truncating despite carrying the right Tailwind
  classes — `<fieldset>`'s browser-default `min-width: min-content` was overriding the popover's
  fixed width, confirmed via a throwaway Playwright script against Storybook (browser extension
  unavailable) showing the fieldset rendering at 519px inside a 288px popover; fixed with one
  `min-w-0` class, re-confirmed via `scrollWidth`/`clientWidth` before/after.
  **Revision 3 (same day):** a chosen-but-not-favorited location now also shows (checked) in the
  Location checklist; open-slots clamp corrected to `1..999` with digit-only sanitization + auto-
  reclamp on blur; every Discover filter pill now shows a `bg-filter-active` background (`#c3e5eb`,
  corrected from an initial `#abdbe3`) and a red reset "x" once it carries a value (new shared
  `DiscoverFilterTrigger` component) — the open-slots number input's native spinner buttons turned
  out to ignore `background-color` entirely in current Chromium (confirmed empirically via
  devtools), so they were replaced with hand-drawn up/down buttons instead of chasing a CSS
  workaround that doesn't exist. **Revision 4 (same day) — bigger scope:** `/matches` drops the
  "All" sport pill on direct user decision, mirroring `/profile`'s existing PROFILE-4 shape (new
  `useMatchesActiveSport.ts`, `matchesPageStore.activeSport` now `SportKey | null` not
  `SportKey | 'all'`) — defaults to the caller's first sport profile instead. Required a genuine
  rewrite of `matches-journey.spec.ts`'s single continuous e2e test, which had interleaved
  Pickleball and Badminton sessions across its whole 11-step flow relying on "All" showing both at
  once; 4 explicit sport-pill-switch steps inserted where later steps need the other sport.
  **Revision 5 (2026-09-23/24) — the "2 pre-existing e2e flakes" carried forward from earlier in
  this session were real bugs, not flakes**, once actually investigated (user pushback: "why don't
  we fix the e2e failed feed-groups-journey.spec.ts?"). `feed-groups-journey.spec.ts`'s
  reactivate-nudge test failed 100% reproducibly in isolation — a real race between the group-click
  and `useResumableSports`'s own async query, fixed by waiting for the query's own DOM signal (the
  muted "Reactivate Pickleball" pill) before clicking, same pattern the sibling Home-Feed nudge test
  already used. `matches-journey.spec.ts`'s step-11 "flake" was this session's own Revision 4
  rewrite quietly pushing the suite's already-longest test to ~29.1s against a 30s default timeout
  (confirmed by timing a passing run) — fixed with `test.setTimeout(60000)`, real headroom for
  genuinely more work. Full `e2e` project: **85/85 passing**, zero failures.

- **CLIENT-SESSION-23 (`DONE`, 2026-09-24,
  `client/docs/MVP/CLIENT-SESSION-23_UPCOMING_HISTORY_SPLIT_AND_SESSION_CARD_POLISH.md`):** "My sessions"
  on `/matches` becomes two independent, sport-scoped sections on the real participant-scoped endpoints —
  **Upcoming sessions** (`GET /sessions/upcoming`, day-grouped, Load more) and **History** (`GET
  /sessions/history`: collapsed `<date> (<count>)` rows via `dateCount=20` + `before`, each date lazily
  fetched by `HistoryDateSessions` on expand, nested Load more) — replacing the removed `/sessions/mine`
  /`/joined` + per-group fan-out (a live break). Backend **SESSION-43** (`sportId`: optional on `/upcoming`,
  required on `/history`) was filed and merged first as its own PR. The `UpcomingMatches` rail is now one
  all-sports `/upcoming` call, which closes the "PREPARING never appears in the rail" bug. `SessionCard`:
  action row pinned to the bottom, location on one truncated line. `LocationFavoritesDropdown` extracted and
  reused in `SessionPreparingCompletion`. MSW made faithfully participant-scoped (seeded JOINED rows, creator
  auto-join, real paging/validation, `historyVolume` override); new `PREPARING` visual state. Green: tsc,
  eslint, Vitest 197 files / 1482, `storybook build`, e2e 87/87, real-backend contract check. Visual baselines
  legitimately change (3 new + rail/participant-count ones) — regenerate via `update-baselines`.
- **Agent token-cost notes (2026-09-24, `documentation/md/AGENT_TOKEN_COST_NOTES.md`):** standing rule adopted after
  CLIENT-SESSION-23 — no forked subagents for verification, no full Vitest/Playwright runs by default (scoped, inline,
  filtered output; `/workon`'s mandatory e2e gets a scoped subset, stated plainly in the summary). Records the two fork
  data points (~431k and ~551k subagent tokens, dominated by re-reading the inherited conversation) and the open
  questions to measure later. Append-only log for later statistical analysis.
- **CLIENT-SESSION-24 — offset-aware `scheduledStart` (2026-09-24,
  `client/docs/MVP/CLIENT-SESSION-24_SUBMIT_OFFSET_AWARE_SCHEDULEDSTART_AND_CALLER_ZONE.md`):**
  fixes a live break — backend SESSION-33 made `scheduledStart` an `Instant`, so every client
  create-session got `400 "Malformed request"` (confirmed against the running backend); e2e missed
  it because the MSW mock accepted any string. New `shared/lib/scheduledStart.ts`
  (`toOffsetAwareIso` → `2026-09-24T11:00:00+07:00`, offset computed per selected instant via
  `date-fns` `formatISO`, DST gap/overlap pinned by tests) wired into `CreateSessionModal`;
  `getViewerZoneId()` moved to `shared/lib/viewerZone.ts` (re-exported from `discoverParams.ts`);
  MSW create/update now reject offset-less values like the real backend. `/history` and `/upcoming`
  `viewerZoneId` wiring has no client caller yet → filed as a Delta on CLIENT-SESSION-23. tsc/eslint
  clean; Vitest 194 files / 1445 green; e2e 86/86; no baselined surface touched.
- **CLIENT-SESSION-30 — 24h time range, join pop-ups, approval hints (`DONE`, 2026-09-24,
  `client/docs/MVP/CLIENT-SESSION-30_TIME_RANGE_JOIN_FEEDBACK_AND_APPROVAL_HINTS.md`):** session card + detail show
  `start – end` in 24h (end date only when it differs; no end → start only); the detail leads "Created by" with
  "Auto approval." / "Need host approval." and shows "Waiting for host approval." beside Cancel for a `REQUESTED` caller
  (detail only, not the card). Every join goes through `useJoinSession`, which now reads the session back and opens an
  app-level "Got it" pop-up (`joinFeedbackStore` + `JoinFeedbackDialog` in `AppShell`) — "joined" for auto-approve /
  accepted invite, "waiting for host approval" for a join request; one extra `GET` per join. Pop-up is centered with background-less buttons, and a card-triggered join also shows "Open session" (closes it and opens that session's detail via the `AppShell` modal; `useJoinSession({ offerOpenSession })`, off for joins made inside the detail). MSW: `mockSession` gets an
  end time and `DELETE .../leave` accepts `INVITED`/`REQUESTED` rows like the real backend. Scoped verification only
  (standing no-fork/no-full-suite rule): tsc + eslint clean, 15 Vitest files green, e2e `matches-journey` 4/4 + 10 other
  session-touching flow specs 67/67; visual baselines change (24h text everywhere) → regenerate via `update-baselines`.
  Filed backend **SESSION-44**: `joinSession`/approve/reject don't reject a `COMPLETED` session (found by code review).
- **CLIENT-SESSION-31 — Discover visual-regression coverage + baseline refresh (`DONE`, 2026-09-24,
  `client/docs/MVP/CLIENT-SESSION-31_DISCOVER_VISUAL_REGRESSION_AND_BASELINE_REFRESH.md`):** test-only. New
  `e2e/visual/app-discover-panel.spec.ts` (default, multi-date, empty, load-more, requested, date/time/location popover)
  and `app-discover-modal.spec.ts` (default, empty, time/location popover) — 36 baselines — with `discoverClip.ts`
  helpers (`clipAround`, `settle`, `pinDiscoverCountsToDate`) and a `discoverVolume` mock override so `/discover` pages
  for real. Local frames caught a frozen-clock/mock-clock mismatch ("Today (0)" over a visible card), unloaded icons and
  two clip bugs before any baseline was committed. One `update-baselines` dispatch → `/updatebaseline` applied 99 files
  (39 new incl. CLIENT-SESSION-23's never-generated `session-detail-preparing-*`, 60 changed = the 23/30 predictions +
  one unpredicted sub-pixel drift), 51 byte-identical, SHA-256 verified. Filed **CLIENT-SESSION-32**: the Location
  popover is clipped by the "Join a match" modal at 375px (its baseline records the clipped state).
- **CLIENT-SESSION-32 — Discover-modal filter popovers stay inside the dialog at narrow widths (`DONE`, 2026-09-24,
  `client/docs/MVP/CLIENT-SESSION-32_DISCOVER_MODAL_LOCATION_POPOVER_CLIPPED_AT_375PX.md`):** Radix Popper collided against
  the viewport only, so a fixed-width popover overhung the `overflow-hidden` dialog (Location `w-72` at 375px; Time also at
  320px). Fixed once in the shared `PopoverContent`: when nested in a Dialog, `collisionBoundary` = the Dialog's Content
  node + 8px `collisionPadding`, plus `max-w` of the available width. New `home-feed-journey.spec.ts` e2e (375/320px, all
  four filters; fails without the fix). Only the `discover-modal-location-popover-375` baseline changed — regenerated via
  `update-baselines` (SHA-256 verified: exactly 1 changed, 149 byte-identical).
- **CLIENT-SESSION-27 — Escape closes only the open Discover filter popover, not the whole modal (`DONE`, 2026-09-24,
  `client/docs/MVP/CLIENT-SESSION-27_ESCAPE_CLOSES_WHOLE_MODAL_INSTEAD_OF_JUST_THE_POPOVER.md`):** root cause was not the
  ticket's DOM-portal theory but two installed copies of `@radix-ui/react-dismissable-layer` (Dialog/Menu on 1.1.15,
  Popover on 1.1.19) — its layer stack is module-level, so two copies = two stacks and both layers answered one Escape.
  Fixed by a `pnpm.overrides` pin (no component code changed); new `home-feed-journey.spec.ts` e2e (failed before, passes
  after); e2e 88/88. Filed **CLIENT-SESSION-33**: `react-focus-scope` has the same split-copy duplication.

### Reference Data — Language / Country / Region + client i18n (designed 2026-09-25; **REF-1, REF-2, U16 implemented**)
- **REF-1 DONE (2026-09-25):** `reference` module (`languages`/`countries`/`regions`, V072 + V073 seed: `en`+`vi`, **Vietnam only** country, 63 Vietnam regions) + public `GET /api/reference/{languages,countries,countries/{id}/regions}`; a nullable per-country **default language** (`countries.default_language_code`, Vietnam → `vi`, V074; browser language list still wins, REF-2/CLIENT-REF-1 apply it); 21 Spock + `ReferenceApiIntegrationTest` (14), `:server:test` 317 green, verified on real Postgres. Countries narrowed to Vietnam at pickup → **REF-4** seeds the rest. Summary: `modules/reference/docs/MVP/REF-1_REFERENCE_MODULE_TABLES_SEEDS_AND_PUBLIC_READS.md`
- **REF-2 DONE (2026-09-25):** offline `GeoBoundaryResolver` (JTS `STRtree`, lazy double-checked field like LOC-4) over bundled Natural Earth polygons (**all countries** 1:50m + Vietnam's 63 provinces 1:10m) and an IANA timezone table (`zone1970.tab` + `backward` aliases; merged zones deliberately resolve to no country) — 0.8 MB, regenerated by `reference-impl/geo-data/build-geo-data.mjs`; public `POST /api/reference/resolve` (coordinates > timezone > locale, one exact `SecurityConfig` permit) + `ReferenceService.resolveByCoordinates` for LOC-5; results are seeded **active** rows only (a Paris coordinate is an all-null `200` until REF-4). 88 Spock (real polygons) + `ReferenceApiIntegrationTest` 26 (permit mutation-checked), `:server:test` 329 green, verified on real Postgres. Summary: `modules/reference/docs/MVP/REF-2_BOUNDARY_RESOLVER_AND_RESOLVE_ENDPOINT.md`
- **U16 DONE (2026-09-26):** `user` links to the reference data — `users.country_id`/`region_id` (V075, ids only, no FK; `user_preferences.language` widened to 35; a re-runnable backfill of the legacy `users.country` text linked the 2 dev rows), `PUT /users/{id}/profile` takes `countryId`/`regionId` (free-text `country` dropped and silently ignored; countryId present ⇒ regionId replaces the region), `UserResponse` gains `countryId`/`regionId`/`regionName` with `country` = resolved name (legacy fallback), optional language/country/region/coordinates at register (all validated before the user is saved, coordinates saved to `User.location`), preference `language` validated against the reference languages, and both preference calls now reject a deactivated caller. `getUsersByIds` deliberately does **not** resolve names (hot path); `searchUsers` resolves with one lookup per page. 162 user-impl + 59 auth-impl Spock, +30 IT (`RegistrationGeoIntegrationTest` 10, `ProfileGeoUpdateIntegrationTest` 16, `UserCountryBackfillIntegrationTest` 4), `:server:test` 359 green, verified on real Postgres. Unblocks CLIENT-REF-2/3 and A24. Summary: `modules/user/user-impl/docs/MVP/U16_USER_COUNTRY_REGION_LANGUAGE_LINKS.md`
- **U17 DONE (2026-09-27):** `GET /api/users/friends` was returning a raw partial `UserResponse` carrying `email` and precise `location` (lat/long) — the exact PII U11 scoped out of the three public lookup endpoints, missed here because `getFriends` has its own private mapper in a different controller (U11's search never found it). Fixed by reusing U11's `UserInfoResponse`; `UserFriendService.getFriends` return type changed to it (one backend caller, updated; client already a strict subset). Mutation-checked: reverting the fix fails the new `UserLookupAccessIntegrationTest` assertion. Found while discussing U16's `getUsersByIds` design. Summary: `modules/user/user-impl/docs/MVP/U17_STOP_LEAKING_EMAIL_AND_LOCATION_FROM_GET_USERS_FRIENDS.md`
- **U18 DONE (2026-09-27):** a census of every real `UserService.getUsersByIds` call site (`notification-impl` ×1, `session-impl` ×3, `group-impl` ×8, `post-impl` ×4 — 16 total) found none reading anything beyond `fullName`/`avatarUrl`. New `UserSummaryResponse { id, fullName, avatarUrl }` + `getUserSummariesByIds` (same one-query, no-active-filter contract), migrated onto all 16 sites — no REST contract or client-visible shape changed anywhere, purely internal. `getUsersByIds` itself is unchanged. All 5 affected modules' Spock suites green, full `:server:test` 361 (the RabbitMQ `SessionEventsConsumerIntegrationTest` failures are the pre-existing full-suite-parallelism flake, confirmed in isolation before and after). Live-smoked against real Postgres (post/comment/feed `userFullName` resolve correctly). Summary: `modules/user/user-impl/docs/MVP/U18_DEDICATED_USER_SUMMARY_BATCH_LOOKUP.md`
- **CLIENT-REF-1 DONE (2026-09-28):** client-side reference data layer — `useLanguages`/`useCountries`/`useRegions`/`useResolveGeo` hooks (TanStack Query, `staleTime: Infinity`), `detectEnvironment.ts` (`getBrowserLocales`, `requestBrowserPosition` — 10s cap, only ever called from a click handler), the shared `GeoLocaleFields` component (native selects, `Intl.DisplayNames`/`Intl.Collator` country labels, region `nativeName` when UI locale is `vi`), and `useGeoLocaleFieldsData` (silent mount resolve pre-fills untouched fields only; "Use my current location" button resolves with coordinates; hand-picked-country default-language application). MSW fixtures added. 49 new Vitest tests, tsc/eslint clean, scoped `e2e` smoke (`msw-setup`/`smoke`/`locale` specs) 7/7 green. No page built yet — consumed by CLIENT-REF-2 (sign-up) and CLIENT-REF-3 (profile edit). Summary: `client/docs/MVP/CLIENT-REF-1_REFERENCE_HOOKS_DETECTION_AND_GEOLOCALE_FIELDS.md`
- **CLIENT-REF-2 DONE (2026-09-28):** sign-up embeds the split `GeoLocaleFields.tsx` components — a Country+Region row under Full name (Country's own column is two rows: its label, then the select with an icon-only, blue-accented "Use my current location" button to its left, 7:5 column ratio) and a Phone number+Language row below (same ratio) — `RegisterForm` wires `useGeoLocaleFieldsData()` directly, `RegisterPayload` gains optional `languageCode`/`countryId`/`regionId`/`latitude`/`longitude`. Validation is entirely custom (`noValidate` + `hasAttemptedSubmit`, translated inline messages beside each label) since native browser popups render in the browser's own language, never the app's. i18n restructured into one namespace per page (`register.json`, nested `form.<field>.label`/`form.<field>.error.<kind>` keys) instead of growing flat inside `common.json`. Email/Password/Full name show a `RequiredMark` (extracted to `shared/components/RequiredMark.tsx`); phone number gets digit/punctuation typing validation. Several real bugs found and fixed: `AuthResponse.user` doesn't carry U16's country/region fields (stale ticket claim); e2e `reference.ts` mock was missing Chromium's `Asia/Saigon` alias for `Asia/Ho_Chi_Minh`; the location-result hint text broke its row's layout (split into `GeoLocaleLocationHint`); `getByLabel(..., {exact:true})` doesn't exclude `aria-hidden` text, breaking Email/Password e2e locators once `RequiredMark` shipped; the Language field could show "English" while the whole page rendered in Vietnamese — `languageCode` now seeds from `localeStore.locale` instead of `null`, and the mount's silent resolve never touches language at all (only an explicit pick or a location-button click can), fixed in the shared hook so CLIENT-REF-3 inherits it too. Filed backend `auth` **A8** (structured `ApiResponse` error codes) so the untranslated server error banner has a real path to being translatable later. 200 Vitest tests across the touched auth/shared-hook files, new `e2e/flows/signup-locale.spec.ts` (4 tests), scoped `e2e` run 41/41 green throughout every iteration. No `/register`/`/login` visual-regression baseline exists in this repo. Summary: `client/docs/MVP/CLIENT-REF-2_SIGNUP_LANGUAGE_COUNTRY_REGION.md`
- **CLIENT-REF-3 DONE (2026-09-29):** profile edit gets the same `GeoLocaleFields` building blocks — `EditProfileModal`'s free-text **City** input dropped entirely (scope change at pickup, user decision) in favor of `GeoLocaleRegionField`, replacing the old Country input too; Language added (a preference, saved via a new combined `useEditProfileSave` orchestrator that fires both `PUT /users/{id}/profile` and `PUT /users/me/preferences` concurrently and reports which side failed distinctly). `useGeoLocaleFieldsData` gained an optional `initial` seed param (backward-compatible with sign-up) so a stored `countryId`/`regionId`/language pre-fills and is pre-touched, never silently overwritten by the mount's silent resolve. `ProfileHeader`'s handle line switches from `city` to `regionName` with **no legacy fallback** (user decision — `city` is being fully retired). Filed backend **U19** (remove `city` entirely from the schema/DTOs — no migration needed, `city` was never linked to `regions`) as the accepted follow-up, sequenced after this ticket. New `profile` i18n namespace (en/vi). Vitest/Storybook/tsc/eslint all clean; scoped `e2e` (`profile-journey.spec.ts` + the `profile page` a11y subset) green — full `e2e` project not re-run this pickup. 15 `profile-*` visual-regression baselines (3 more than the original 12-file estimate — a second spec, `app-sport-reactivate.spec.ts`, also renders `/profile` full-page) regenerated via the `update-baselines` CI dispatch and applied, SHA-256-verified against the artifact (other 135 byte-identical, confirming those were pure Windows font-rendering noise). Summary: `client/docs/MVP/CLIENT-REF-3_PROFILE_EDIT_LANGUAGE_COUNTRY_REGION.md`
- **CLIENT-I18N-2 DONE (2026-09-29, step 1 only):** translates `LoginForm`/`LoginPage`/`AuthShell`'s default tagline — the ticket's own step 1, split at pickup per its "prefer splitting per feature" note. New `login` i18n namespace, English values copied verbatim from the prior hardcoded strings (zero existing test/e2e changes needed). Found and fixed a real gap while touching `.storybook/preview.ts`: `profile` (CLIENT-REF-3) had never been registered there, so `EditProfileModal` stories showed raw untranslated keys under the `vi` toolbar. New `src/app/i18n.test.ts` guards every `en`/`vi` namespace pair for key parity. Fixed `locale.spec.ts`'s vi-locale test, which had been asserting stale English locators that only passed because nothing on `/login` translated yet. Filed 3 follow-ups for the rest of the original scope: **CLIENT-I18N-3** (TopBar/NavTabs/shared chrome), **CLIENT-I18N-4** (per-feature pages), **CLIENT-I18N-5** (client-mirrored backend enums, closes `I18N_READINESS.md`'s I18N-5). tsc/eslint clean; scoped Vitest 48/48; every `/login`-touching e2e spec re-run directly, 28/28 green (full `e2e` project not re-run). No baselined `/login` visual-regression surface exists. **Follow-up fix (same PR):** `LoginForm` still used native HTML5 constraint validation (untranslated browser popups) — fixed to mirror `RegisterForm`'s custom `noValidate`/translated-inline-error pattern; documented as `I18N_READINESS.md`'s new **I18N-10** so future translation tickets check for this and for verbatim server-error messages explicitly. Summary: `client/docs/MVP/CLIENT-I18N-2_TRANSLATE_THE_REST_OF_THE_APP.md`
- Design + decision record + every declined alternative: `documentation/md/REFERENCE_DATA_DESIGN.md` ("zone" = region/state/province, **not** a timezone)
- New `reference` domain: `languages` / `countries` (**Vietnam only for now** — REF-4 seeds the rest) / `regions` (**Vietnam only** — deliberate, see design § 8) + public `GET /api/reference/**`
- `POST /api/reference/resolve`: client sends `navigator.languages` + browser timezone (+ coordinates only after an explicit "Use my current location" click); server matches
  to rows — coordinates (offline JTS point-in-polygon, Natural Earth) > timezone > locale subtag. **No IP geolocation.** Sign-up coordinates are saved to `User.location`
- Users/venues link by id: `users.country_id`/`region_id` (free-text `country` write dropped), `locations.country_id`/`region_id` (nullable, auto-derived, backfilled)
- Client i18n (`react-i18next`, `en` + `vi`); `Accept-Language` follows the in-app locale; only sign-up + profile-edit translated first
- Tickets filed: `reference` **REF-1..4**, `user` **U16**, `location` **LOC-5**, `sport` **A24**, client **CLIENT-I18N-1** (supersedes V1 `I18N-1`), **CLIENT-REF-1..3**, **CLIENT-I18N-2**
- **CLIENT-I18N-3 DONE (2026-09-29):** translates the app-shell chrome every authenticated page renders — `TopBar` (search/account-menu labels), `NavTabs` (5 tab labels + "Primary" nav `aria-label`), `AuthLoadingState`, `ComingSoonPage` — new `shell` i18n namespace. Scope grew at pickup (user decision): investigation found every component the ticket's own filing anticipated as "generic" (confirm dialogs, empty/error states) was actually domain-specific content under `shared/components/`, not shell chrome; separately, the user directed a new **default + prefix-override** i18n convention (i18next's native key-fallback array, `t([override, default])`) applied to all 6 cross-page dialog components under `shared/components/` (`JoinFeedbackDialog`, `ReactivateSportNudgeDialog`, `UnsavedPostConfirmDialog`, `AddSportIntroDialog`, `NoSportsToAddDialog`, `UpdateBroadcastConfirmDialog`) via a new `useOverridableText` hook and `sharedDialogs` namespace — each gains an optional `i18nOverridePrefix` prop, purely additive, no current caller uses it yet. Fixed a real stale e2e assertion this exposed: `profile-journey.spec.ts` step 6 legitimately switches the UI to `vi` mid-test, so step 7's `ComingSoonPage` text is now Vietnamese too. tsc/eslint clean; scoped Vitest 49/49 (includes 2 new dialog test files that never existed, `AddSportIntroDialog`/`UnsavedPostConfirmDialog`); full `e2e` project (functional) 96/96 green — run in full since TopBar/NavTabs render on nearly every page; `visual-regression` stash-and-rerun byte-identical Windows-noise-floor (33/33 same failure set both sides on the two affected specs) — no real baseline change, English copy unchanged verbatim. Summary: `client/docs/MVP/CLIENT-I18N-3_TRANSLATE_TOPBAR_NAVTABS_AND_SHARED_CHROME.md`
- **CLIENT-I18N-4 DONE (2026-09-29, Home Feed only):** scope narrowed at pickup (user decision) to `HomeFeedPage.tsx` plus 9 cross-page `shared/components/` files it renders (`Feed`, `PostCard`, `CommentSection`, `CommentItem`, `CreatePostForm`, `GroupBroadcasts`, `HashtagPostsModal`, `TrendingHashtags`, `SportSwitcher`) — new `homeFeed` + `sharedComponents` i18n namespaces, each of the 9 gaining an `i18nOverridePrefix` prop via `useOverridableText`, generalized from a `sharedDialogs`-only hook to `useOverridableText(defaultNs, overridePrefix?)` (updates all 6 CLIENT-I18N-3 dialog callers). `shared/lib/relativeTime.ts`'s relative-time phrases moved into `common` and now call the i18next singleton directly (`i18next.t()`) since it's a plain function, not a component — first non-component i18n usage in the codebase. Deferred `UpcomingMatches`/`SessionCard`/session modals (too much Sessions-domain surface) into new **CLIENT-I18N-6**, which also carries the other 5 original pages (Groups, Friends, Profile, Sessions/Matches, Notifications, Admin). Fixed a stale e2e locator: `locale.spec.ts`'s vi-locale test now asserts "Bảng tin" instead of the stale English "Home Feed" heading. tsc/eslint clean; scoped Vitest 46 files/443 green; scoped `e2e` 65/65 green; `visual-regression` stash-and-rerun byte-identical Windows-noise-floor on both touched specs — no real baseline change. Summary: `client/docs/MVP/CLIENT-I18N-4_TRANSLATE_PER_FEATURE_PAGES.md`
- **CLIENT-I18N-5 DONE (2026-09-29):** translates client-mirrored backend enum display strings — audit found 7 enum-driven surfaces (one beyond the ticket's own named examples): `NotificationType` (`getNotificationText`), `SessionStatus` (+ `autoApprove` bool), `SportAttributeType` (`BOOLEAN` Yes/No, `DEFINITION_LIST` "Item N"), and **`FriendshipStatus`** (`FriendProfilePanel.tsx`, added at pickup per the ticket's own "do a real audit" instruction). **Correction (user decision):** `FeeType`/`ParticipationActionKind` were deferred back to `CLIENT-I18N-6`, whose own filed text already claimed them as "client-authored UI copy" — a real cross-ticket scope conflict caught before code was written, not after. New `enums` i18n namespace, 5 sub-objects. `getNotificationText`/`getSessionStatusLabel`/`attributeValues.tsx`'s value renderers are plain functions reading the i18next singleton directly (`i18next.t()`), same pattern as `CLIENT-I18N-4`'s `relativeTime.ts`; the 3 real-component call sites with no prior i18n (`SessionCard`, `DiscoverStatusFilter`, `SessionDetailModal`) follow the same direct-read pattern rather than retrofitting `useTranslation()` subscriptions. Found and folded a `CreateSessionModal` I18N-10 validation-copy gap into `CLIENT-I18N-6`'s own ticket file instead of filing separately. tsc/eslint clean; scoped Vitest 9 files/151 green (unchanged — English values are byte-identical to the strings they replaced); scoped `e2e` (`notification-bell`/`matches-journey`/`friends-journey`/`locale` specs) 12/12 green; `visual-regression` stash-and-rerun byte-identical Windows-noise-floor (33/33 same failure set both sides) — no real baseline change. Summary: `client/docs/MVP/CLIENT-I18N-5_TRANSLATE_CLIENT_MIRRORED_BACKEND_ENUMS.md`
- **CLIENT-I18N-6 DONE (2026-09-29):** translates `/profile`'s own copy — `ProfilePage` (sr-only h1), `ProfileTabs`, `MemoriesTab`, `PostsTab`, `SportProfileSettingsTab` (incl. the Active toggle, skill-level options, save button), `SettingsUnsavedChangesDialog`, `SportProfileStatusConfirmDialog`, and `useEditProfileSave`'s five client-authored messages. **Scope changes (user decisions at pickup):** narrowed from the umbrella "remaining feature pages" to **Profile only** — Groups/Friends/Notifications/Sessions-Matches split into filed tickets **CLIENT-I18N-7/8/9/10**; **Admin dropped (no localization needed, English-only accepted)**. New `profilePage` namespace (separate from `profile`, which is `EditProfileModal`'s copy) registered in `i18n.ts`/`.storybook/preview.ts`/`i18n.test.ts` parity; all 6 components gain `i18nOverridePrefix` via `useOverridableText`; `useEditProfileSave` reads `i18next.t()` directly (plain hook, no component subscription). No new I18N-10 census rows (single form has no native validation; the 3 existing `/profile` raw-server-message rows are still accurate). Fixed one stale e2e locator this exposed (`profile-journey.spec.ts` step 7: vi-locale Memories tab/heading now `Kỷ niệm`). tsc/eslint clean; scoped Vitest 56 files / 478 green (English byte-identical, +2 `ProfileTabs` tests: `vi` render, override prefix); scoped `e2e` (`profile-journey`/`a11y`/`locale`/`feed-groups-journey`) 44/44 green; `visual-regression` `app-profile` stash-and-rerun identical Windows-noise-floor (12/12 same failure set both sides) — no real baseline change. Summary: `client/docs/MVP/CLIENT-I18N-6_TRANSLATE_REMAINING_FEATURE_PAGES.md`
- **CLIENT-I18N-7 DONE (2026-09-29):** translates the Groups feature — new `groups` namespace (en/vi) for `GroupsPage` + all 16 `features/groups/components/*` (each gains `i18nOverridePrefix`), plus the shared `AddSportFields`/`AddSportModal` and skill-level labels in `sharedComponents` (`SKILL_LEVELS` now values-only; `SportProfileSettingsTab` repointed). Audit extras: `formatNameList` → `Intl.ListFormat`, `formatTypingLabel` → `common:typing.*` (Friends chat inherits it), `PAGE_ACCESS_NO_SPORTS_PROMPT` → `getPageAccessNoSportsPrompt()` (Groups/Profile/Matches call sites). No native validation in any Groups form; Invite Friend's raw-server-message census row re-verified. Scoped e2e 61/61; `app-groups` visual-regression identical stashed vs. not (Windows noise floor). Doc: `client/docs/MVP/CLIENT-I18N-7_TRANSLATE_GROUPS_PAGE.md`.
- **CLIENT-I18N-8 DONE (2026-09-29):** translates the Friends feature — new `friends` namespace (en/vi) for `FriendsPage` + `FriendRail`, `FriendProfilePanel`, `FriendChatPanel`/`FriendChatPanelView` and the Unfriend/Request-unavailable dialogs (each gains `i18nOverridePrefix`); per-status action text stays in `enums`, typing line in `common`. English byte-identical, no server-message census row needed. New `FriendsI18n.test.tsx` + parity entry + one `locale.spec.ts` e2e. See `client/docs/MVP/CLIENT-I18N-8_TRANSLATE_FRIENDS_PAGE.md`.
- **CLIENT-I18N-9 DONE (2026-09-30):** translates the notification bell dropdown — new `notifications` namespace (en/vi) for `NotificationBell` + `NotificationRow` (each gains `i18nOverridePrefix`, forwarded bell → rows); notification sentence stays in `enums`, timestamps in `common`. English byte-identical, no server-message census row needed. New `NotificationsI18n.test.tsx` + parity entry + one `locale.spec.ts` e2e. See `client/docs/MVP/CLIENT-I18N-9_TRANSLATE_NOTIFICATIONS.md`.
- **CLIENT-I18N-10 DONE (2026-09-30):** translates the Sessions/Matches feature — new `session` namespace (en/vi, 215 keys) for `MatchesPage`, `SessionCard`, `UpcomingMatches` and the session components (each gains `i18nOverridePrefix`); fee/capacity/participation/startTime/date-label libs read the i18next singleton (`FEE_TYPE_LABEL` → `getFeeTypeLabel()`); new `shared/lib/localizedDate.ts` (date-fns `vi` locale + per-language format patterns, since Vietnamese is day-first); memoized date-label hooks now follow the language. `CreateSessionModal` already had inline validation and the feature has no native validation, so no `noValidate` change was needed. English byte-identical; no I18N-4 census row. New `sessionLibsI18n`/`SessionCardI18n`/`CreateSessionModalI18n` tests + parity entry + one `locale.spec.ts` e2e. See `client/docs/MVP/CLIENT-I18N-10_TRANSLATE_SESSIONS_MATCHES.md`.
- **CLIENT-I18N-11 DONE (2026-09-30):** translates sport names — `common:sport.*` (en/vi) + `getSportLabel(key, fallbackName?)`; `getSportProfileConfig().label` now resolves through it (so every `sport.label` site follows), and new `getSportLabelForId(sportId, sportName)` translates the backend-sent `sportName` in `SessionCard`, `SessionDetailModal` and the Profile status dialog/settings tab; `useSportProfiles`/`useResumableSports`/`useFriendsPageData` memos follow `i18n.language`. English byte-identical; no I18N-4 census row. New `sportLabelI18n` test + one `locale.spec.ts` e2e. See `client/docs/MVP/CLIENT-I18N-11_TRANSLATE_SPORT_NAMES.md`.
- **CLIENT-I18N-12 DONE (2026-09-30):** translates the remaining unlocalized text the per-page tickets missed — `LocationPicker` (~24 strings, new `i18nOverridePrefix`), `attributeFields/*` widgets, `DialogHeader` Close, `EmojiPickerButton`, `ProfileHeader` "Edit profile", `SessionAttributesSummary` (`sharedComponents.locationPicker.*`/`attributeFields.*`, `common.close`/`editProfile`/`addEmoji`, `session.attributes.detail`, en + vi). Adds a recurrence guard, `locales/noHardcodedText.test.ts`, that fails on hardcoded JSX text / `aria-label`/`title`/`placeholder`/`alt` in non-admin `.tsx`. English byte-identical; no I18N-4 census row. See `client/docs/MVP/CLIENT-I18N-12_TRANSLATE_REMAINING_UNLOCALIZED_TEXT.md`.
- **ACCOUNT-1 DONE (2026-09-30):** new `AccountSettingsModal` opened from `TopBar`'s avatar dropdown ("Account settings" above Log out, mounted in `AppShell` only while open) takes over everything the `/profile` Edit Profile modal edited except avatar/cover (name/username/bio, country/region/language, phone, DOB/gender/height/weight/shoe size; same `useEditProfileSave` contract); `EditProfileModal` shrinks to avatar + cover URL (`useUpdateMyProfile`). Toggles + visibility picker dropped (user decision). Localized en + vi (new `accountSettings` namespace, moved keys re-homed, `useUpdateMyProfile` fallback localized). Scoped Vitest 506 + `App.test` green, scoped e2e 47/47; `profile-edit-profile-modal-*` baselines change (expected). See `client/docs/MVP/ACCOUNT-1_ACCOUNT_SETTINGS_MODAL.md`.
- **U20 DONE (2026-10-02):** `users.gender` is now a closed set - `Gender` enum (`MALE`/`FEMALE`) in `user-api`, strict case-sensitive validation in `updateProfile` (400 `gender must be one of: MALE, FEMALE`; `""` clears, `null` skips; validated before any field is applied), migration `V076` normalising legacy free text (unmappable -> `NULL`) + `CHECK` constraint, H2 `schema.sql` mirrored. Wire contract unchanged (still a string). Spock + new `ProfileGenderIntegrationTest` (6, incl. the real V076 run); `:server:test` 367/367; V076 verified on the dev Postgres (1 row `Female` -> `FEMALE`, no loss). Unblocks client `ACCOUNT-2`. See `modules/user/user-impl/docs/MVP/U20_GENDER_AS_VALIDATED_ENUM.md`.
- **U21 DONE (2026-10-05, user, error handling Phase B for user):** 17 throw sites in `UserServiceImpl`/`UserPreferenceServiceImpl`/`UserFriendServiceImpl` now carry codes (`USER_PROFILE_NOT_OWNED`, `HEIGHT`/`WEIGHT`/`SHOE_SIZE_OUT_OF_RANGE` with `{min,max}`, `GENDER_INVALID`, `LANGUAGE_UNKNOWN`, `LOCATION_*`, `CURRENT_PASSWORD_INCORRECT`, `SEARCH_KEYWORD_TOO_SHORT`, friend codes, coded 404s `USER_NOT_FOUND`/`FRIEND_REQUEST_NOT_FOUND`); the four friend-state conflicts moved 400 to 409. Folded in: shoe size is now millimetres (`shoeSizeCm` to `shoeSizeMm`, `V077` renames the column and multiplies by 10, client renamed in the same change, label `Shoe size (JP, mm)`). Spock 185 + new `UserErrorCodesIntegrationTest` (21); `:server:test` 401/401; V077 verified on real Postgres; client tsc + scoped Vitest 117 + scoped e2e 8. Summary: `modules/user/user-impl/docs/MVP/U21_ERROR_CODE_AUDIT.md`. Unblocks CLIENT-ERR-3.
- **CLIENT-SESSION-33 DONE (2026-09-30):** one installed copy each of Radix `react-focus-scope` (was 1.1.12 + 1.1.16) and `react-focus-guards` (was 1.1.4 + 1.1.6; added to scope at pickup) via `pnpm.overrides`, plus a lockfile guard test (`src/test/radixSingleCopy.test.ts`) that fails if `dismissable-layer` / `focus-scope` / `focus-guards` ever split again. Re-tested the CLIENT-SESSION-28/29 portal workaround with it removed on the single copy — its e2e tests still fail, so it stays (comment updated). Full `e2e` 103/103; no baseline change. See `client/docs/MVP/CLIENT-SESSION-33_DEDUPE_RADIX_FOCUS_SCOPE_COPIES.md`.
- **Error-handling program FILED (2026-10-02, no code yet):** I18N-4 review found the client has no general error handling (only the 401 refresh flow and a few ad-hoc 403/404 checks) and the backend has no machine-readable error code. Program: Phase A global handling (common **C12** `ApiResponse.errorCode`/`errorParams` + taxonomy, client **CLIENT-ERR-1** classifier/screens/global handler), Phase B per-module audit and code definition (auth **A8** re-scoped, user **U21**, sport **A25**, group **A11**, post **A18**, session **SESSION-45**, reference **REF-5**, location **LOC-6**, notification **NTF-5**), Phase C client adaptation (**CLIENT-ERR-2..8**). I18N-4 → `CONFIRMED` (error codes + client copy, no backend catalog). Design + phase tracker: `documentation/md/ERROR_HANDLING_DESIGN.md`.
- **C12 DONE (2026-10-02, common, error handling Phase A backend):** `ApiResponse` gains nullable `errorCode`/`errorParams` (omitted from JSON when null, so existing responses are unchanged); the shared exceptions get coded constructors (`ResourceNotFoundException.coded(...)` factory, to avoid clashing with its legacy 3-arg constructor); new `ConflictException` (409); `GlobalExceptionHandler` passes code/params through and gives framework errors fixed codes (`MALFORMED_REQUEST`, `ENDPOINT_NOT_FOUND`, `METHOD_NOT_ALLOWED`, `UNSUPPORTED_MEDIA_TYPE`, `ACCESS_DENIED`, `INTERNAL_ERROR`, ...); validation field map moved from `data` to `errorParams.fields` (`data` is null on every error). Registry: `documentation/md/ERROR_CODES.md`. 401 stays status-only by design. Next in the program: client **CLIENT-ERR-1**.
- **CLIENT-ERR-1 DONE (2026-10-04, client, error handling Phase A):** the shared client error layer. `shared/lib/apiError.ts` classifies any failure (`UNAUTHENTICATED`/`FORBIDDEN`/`NOT_FOUND`/`VALIDATION`/`CONFLICT`/`NETWORK`/`INTERNAL`/`UNKNOWN`, from the status, plus C12 `errorCode`/`errorParams`; a plain-text body from the chat service is status-only) with `getErrorMessage` (code copy → server text for 400/409/401 → localized category copy) and `shouldRetry`. `app/queryClient.ts`: category-based default query retry and a global mutation-failure toast (`sonner`; a hook opts out with `meta.errorDisplay` `inline`/`silent`; 22 of 65 mutation hooks marked). New `errors` namespace (en + vi), `ResourceUnavailable`, router `*` route and `errorElement`. The 11 copied `isAxiosError` blocks migrated; `noRawServerError.test.ts` guards against new ones. Per-feature status checks (`usePost`/`useComments`, `useSessionComments*`, `useChatConversation`) move to CLIENT-ERR-6/7/9; chat has its own ticket CLIENT-ERR-9. e2e 108 passed. Next in the program: **A8** (auth, backend) paired with client **CLIENT-ERR-2**.
- **CLIENT-ERR-2 DONE (2026-10-05, client, error handling Phase C for auth):** en + vi `errors:codes` copy for `EMAIL_ALREADY_REGISTERED`, `INVALID_CREDENTIALS`, `ACCOUNT_DEACTIVATED` (dormant until backend A9) and the shared `VALIDATION_FAILED` (generic line, now localized app-wide). `useLogin` shows the invalid-credentials line for a 401 and for a 400 validation failure; `useRegister` returns `errorCode`/`errorFields`, and `RegisterForm`'s banner adds a "Sign in instead" link for a duplicate email and "Check: <field labels>" for a validation failure. No ad-hoc status checks existed in auth; session expiry stays a silent redirect. Filed while here: backend **A10** (wire `forgot-password`, a placeholder today) and client **AUTH-9** (forgot/reset screens, blocked on A10). Scoped Vitest 180 tests, tsc and eslint clean, e2e 21 passed (new `auth-errors.spec.ts`, 6 tests). Next in the program: the other Phase B/C pairs (U21 → CLIENT-ERR-3, A25 → CLIENT-ERR-4, A11 → CLIENT-ERR-5, A18 → CLIENT-ERR-6, SESSION-45 → CLIENT-ERR-7).
- **CLIENT-ERR-3 DONE (2026-10-05, client, error handling Phase C for user):** en + vi `errors:codes` copy for all 17 U21 codes (range errors interpolate `{min}`/`{max}`; four 409 friend conflicts; `NOT_FRIENDS`; request not found/not pending). Account Settings keeps its single banner (no per-field slots, user decision); friend-action toasts now localized; unfriend dialog shows coded `NOT_FRIENDS` text via `unfriendErrorText`. MSW friends handler mirrors the real codes/409s. No ad-hoc status checks existed in this module. Filed client **ACCOUNT-3** (change-password UI; `CURRENT_PASSWORD_INCORRECT` has no screen). Scoped Vitest 55 files / 414 passed, tsc and eslint clean, scoped e2e 18 passed (new `user-errors.spec.ts`, 4 tests). Next in the program: A25 -> CLIENT-ERR-4 (sport), A11 -> CLIENT-ERR-5 (group), A18 -> CLIENT-ERR-6, SESSION-45 -> CLIENT-ERR-7.
- **A11 DONE (2026-10-05, group, error handling Phase B for group):** 29 `GROUP_*` codes across `GroupServiceImpl` (registry in `ERROR_CODES.md` § group). Folded in per user decision: every owner/admin/member/invitee permission failure moved 400 to 403 (availability-vs-visibility rule), state conflicts (name taken, already member, already pending, not pending, already pinned) 400 to 409, and "Group no longer exists" 400 to 404; validation-type failures stay 400 with codes (`GROUP_MEMBER_CAPACITY_REACHED {max}`, `GROUP_PIN_LIMIT_REACHED {max}`, owner-protection codes, `GROUP_NOT_FRIENDS`). Internal seed/data lookups left un-coded. Deactivated callers behave like active ones (U12 gap, recorded per endpoint, not fixed). Spock group-impl green (190), new `GroupErrorCodesIntegrationTest` (43; `schema.sql` gained the join-request, invitation and pin tables), `:server:test` 456/456. Found: `GROUP_POST_NOT_FOUND` is unreachable (the post module throws its own un-coded 404 first, A18's). Summary and audit table: `modules/social/group-impl/docs/MVP/A11_ERROR_CODE_AUDIT.md`. Unblocks CLIENT-ERR-5.
- **Redis resilience FILED (2026-10-05, no code yet):** found via A11's IT (two pin cases passed locally only because a dev Redis was running; CI returned 500). `PostServiceImpl`/`CommentServiceImpl` and auth's `TokenRevocationChecker` (every authenticated request) have unguarded `StringRedisTemplate` calls, so a Redis outage is a 500; the chat-sync publishers already catch and `WARN`. Tickets: post **A19**, auth **A11**; unfiled candidates (chat-sync event loss, Redis ops, the Go stream consumer) tracked in the new `documentation/md/NEXT_TOPICS.md` § Redis resilience. `GroupErrorCodesIntegrationTest` now extends `RedisBaseIT`.
- **A25 DONE (2026-10-05, sport, error handling Phase B for sport):** user-reachable sport errors carry codes: `SPORT_PROFILE_ALREADY_EXISTS` (400 to 409, `{sportName}`), `PROFILE_NOT_RESUMABLE`, `PROFILE_ATTRIBUTES_TOO_LARGE` (`{maxBytes}`), `PROFILE_ATTRIBUTES_INVALID`, `SPORT_PROFILE_NOT_OWNED` (update/delete/view), `SPORT_PROFILE_NOT_FOUND`, `SPORT_NOT_FOUND` (also surfaces on location, session and group creates). Scope cut at pickup (user): admin-only sport editing and schema errors stay uncoded, no localization for admin data. New `SportErrorCodesIntegrationTest` (12), Spock asserts codes beside each message. Summary: `modules/sport/sport-impl/docs/MVP/A25_ERROR_CODE_AUDIT.md`. Unblocks CLIENT-ERR-4.
- **CLIENT-ERR-4 DONE (2026-10-05, client, error handling Phase C for sport):** en + vi `errors:codes` copy for the 7 A25 codes (`SPORT_PROFILE_ALREADY_EXISTS`/`PROFILE_NOT_RESUMABLE` interpolate `{{sportName}}`; the two attribute-size codes show the generic line, no 4 KB limit, user decision). New `getCodedErrorMessage`; the add-sport form/modal, reactivate nudge and status-confirm dialog take an optional `errorText` (wired at every call site, falling back to their static lines for uncoded errors); the Settings-tab edit refetches the profile lists on `SPORT_PROFILE_NOT_FOUND`. Scoped Vitest 56 files / 448 passed (+3 new), tsc clean, scoped e2e 37 passed (new `sport-errors.spec.ts`, 4 tests). Next in the program: A11 -> CLIENT-ERR-5 (group), A18 -> CLIENT-ERR-6, SESSION-45 -> CLIENT-ERR-7.
- **CLIENT-ERR-5 DONE (2026-10-06, client, error handling Phase C for group):** en + vi `errors:codes` copy for all 29 A11 `GROUP_*` codes (`GROUP_MEMBER_CAPACITY_REACHED`/`GROUP_PIN_LIMIT_REACHED` interpolate `{{max}}`). The join-request and invitation list actions (accept, decline, approve, reject, cancel), which failed silently before, now open a new shared `GroupActionErrorDialog` (the reject confirm dialog closes on confirm, so its own error line never showed); the create/delete modals and the Settings tab (privacy, save, leave) take an optional `errorText` over their static lines; Invite Friend and Join Group failures that carry a code open the same pop-up (uncoded ones keep their inline line; the first reading, inline-in-modal, was corrected by the user the same day). User-approved departures: no "group gone / private" page state or `GROUP_PRIVATE` join button (the client never calls `GET /groups/{id}` and only opens groups the user is already in), no inline name error in Settings (name is read-only there). Also wired the discovery panel's "Withdraw" join request to the dialog (found while writing its e2e case). Scoped Vitest 22 files / 246 passed (+43 new), tsc and eslint clean, coded-error stories on the four existing components plus 4 for the dialog, full e2e 136 passed (new `group-errors.spec.ts`, 14 tests, no existing spec edited). A full e2e run after the first push also exposed a double report: seven list-action hooks lacked `meta.errorDisplay`, so a failure toasted as well as opening the pop-up; they now opt out of the global toast. Next in the program: A18 -> CLIENT-ERR-6 (post), SESSION-45 -> CLIENT-ERR-7.
- **A18 DONE (2026-10-06, post, error handling Phase B for post):** every user-reachable throw in `PostServiceImpl`/`CommentServiceImpl`/`HashtagServiceImpl` is now coded — 22 `POST_*`/`COMMENT_*` codes in `ERROR_CODES.md` § post, including the gate pair `POST_NOT_FOUND`/`POST_FORBIDDEN` (new coded `ResourceGate.require` overload in `common`; session/notification gates untouched) that group's pin flow reaches. Status moves per the availability-vs-visibility rule: permission failures 400 -> 403, already/not liked and a second active broadcast 400 -> 409. New `PostErrorCodesIntegrationTest` (36 cases), group pin IT gained a missing-post case, `SessionPostAccessGateIntegrationTest` unlike case 400 -> 409. Next: CLIENT-ERR-6 (post), SESSION-45 -> CLIENT-ERR-7.
- **CLIENT-ERR-6 DONE (2026-10-06, client, error handling Phase C for post):** en + vi `errors:codes` copy for all 22 A18 `POST_*`/`COMMENT_*` codes. New app-wide `PostActionErrorDialog` (`postErrorDialogStore`, hosted in `AppShell` like `JoinFeedbackDialog`) for `POST_NOT_FOUND`, `POST_FORBIDDEN` and `POST_DELETE_FORBIDDEN`: a post or thread that fails to load that way never opens the comments modal (`usePostErrorGuard` hides it), and "Got it" closes any open modal and refetches the feed. Already/not liked and `COMMENT_NOT_FOUND`/`COMMENT_PARENT_NOT_FOUND` say nothing (the refetch shows the truth); everything else keeps the toast. The 7 post/comment mutation hooks are `errorDisplay: 'silent'` and report through `reportPostMutationError`. `errorText` on `CreatePostForm` and `UpdateBroadcastConfirmDialog`. The 404-only `retry` overrides in `usePost`/`useComments` were removed (the app default already skips 404/403) and their `noRawServerError` allowlist entries dropped. MSW post-like handlers and the session-post like handlers return 409 with the new codes. New `post-errors.spec.ts` (8 tests). See `client/docs/MVP/CLIENT-ERR-6_POST_ERROR_ADAPTATION.md`.
- **A10 DONE (2026-10-09, auth):** `POST /api/auth/forgot-password` now issues and emails a reset token (was a placeholder), in the user's language (preference, else country default, else `en`; en/vi bundles; verification/welcome emails filed as A13). New `UserService.findUserIdByEmail` (deactivated accounts included, so they can reset and stay deactivated); `PasswordResetService.requestReset` replaces the user's token in a `TransactionTemplate` and emails only after the commit; V078 makes `password_reset_tokens.user_id` unique (one token per user, unique-key race caught outside the transaction); `reset-password` revokes refresh tokens; expiry via `app.password-reset.expiration-minutes`; reset-link default now `:5173`. Same 200 for known/unknown/deactivated emails. `PasswordResetIntegrationTest` (7 cases). Found and filed **auth A12**: revocation never evicts the Redis watermark, so a cached "never revoked" entry keeps older access tokens valid up to an hour (logout, deactivation, reset). Rate limiting for this endpoint added to A5 (V1). Summary: `modules/auth/docs/MVP/A10_IMPLEMENTATION_SUMMARY.md`.
- **A11 DONE (2026-10-09, auth):** authentication survives a Redis outage. New shared `common.cache.CacheGuard` (swallows only `DataAccessException`; one throttled WARN per minute per label, one INFO on recovery); `TokenRevocationChecker` now falls back to the exact DB watermark when Redis is unreachable and skips the write-back, so revoked or deactivated users are still rejected; `spring.data.redis.connect-timeout` 1 s added (command timeout was already 2 s). Corrects the ticket: an outage left requests unauthenticated (401) via the filter's catch, not a 500. `RedisOutageAuthenticationIntegrationTest` (Redis port closed, no container). Post A19 and auth A12 reuse the guard. Summary: `modules/auth/docs/MVP/A11_IMPLEMENTATION_SUMMARY.md`.
- **A12 DONE (2026-10-10, auth, `modules/auth/docs/MVP/A12_IMPLEMENTATION_SUMMARY.md`):** logout, deactivation and password reset now evict the Redis revocation watermark after commit (`TokenRevocationChecker.evictAfterCommit`, through `CacheGuard`), so an access token no longer survives a revoke just because an earlier request cached "never revoked" (up to 24 h in prod). The "never revoked" sentinel is cached for only `app.jwt.revocation-sentinel-ttl` (5 s) to bound a request racing a logout; 3 new ITs (confirmed failing without the fix); **A15** (per-session logout, client AUTH-11) and **A16** (refresh vs plain logout) filed.
- **A13 DONE (2026-10-11, auth + new email module, `modules/auth/docs/MVP/A13_IMPLEMENTATION_SUMMARY.md`):** new `modules/email` (`email-api` `EmailSender`/`EmailMessage`, `email-impl` async `SmtpEmailSender`); auth owns the wording and the language choice (en/vi bundles for reset, verification and welcome; `resolveLanguage` needs all three) and sends through `email-api`; `EmailService` deleted, the A10 reset email moved over unchanged. The verification and welcome emails are localised but **not wired** (neither was ever sent) — filed as **A17**. `:server:test` green, new `EmailModuleIntegrationTest`.
- **AUTH-9 DONE (2026-10-13, client, `client/docs/MVP/AUTH-9_FORGOT_AND_RESET_PASSWORD_SCREENS.md`):** public `/forgot-password` (neutral confirmation, email prefilled from login) and `/reset-password?token=` (confirm field; inline "Request a new link" state for `RESET_TOKEN_INVALID`/`_USED`/`_EXPIRED` or a missing token), "Forgot password?" link and "Password updated" notice on login, en/vi copy, MSW handlers verified against the real backend, `password-reset.spec.ts` (13 tests) plus both routes in the a11y matrix; the link is checked on page load through backend A21; no visual-regression baselines exist for any auth screen, filed as **AUTH-13**
- **A21 DONE (2026-10-13, auth, `modules/auth/docs/MVP/A21_RESET_TOKEN_CHECK_ENDPOINT_AND_ATOMIC_RESET.md`, built on the AUTH-9 branch):** public read-only `POST /api/auth/reset-password/validate` (one generic 404 `RESET_TOKEN_INVALID` for an unknown, used or expired token) so the reset page can reject a dead link on load; `reset-password` is now one transaction (conditional claim of the token + new password + refresh-token revocation), so a failed password update no longer burns the link and two concurrent submits cannot both win; `PasswordResetIntegrationTest` +4
- **AUTH-10 DONE (2026-10-13, client, `client/docs/MVP/AUTH-10_REACTIVATE_DEACTIVATED_ACCOUNT_ON_LOGIN.md`):** a login that answers `ACCOUNT_DEACTIVATED` (backend A9) opens a "Re-activate your account?" dialog; Confirm calls `POST /api/auth/reactivate` with the credentials just typed (held in `LoginPage` state only, dropped on close) and logs in, Cancel/Esc sends nothing; a wrong password keeps the dialog open with the `INVALID_CREDENTIALS` line; new `useReactivate`, `ReactivateAccountDialog`, `/auth/reactivate` in `NO_RETRY_URLS`, en/vi copy, MSW handlers, `auth-reactivate.spec.ts` (3 tests)
- **U22 DONE (2026-10-13, user, `modules/user/user-impl/docs/MVP/U22_SELF_SERVICE_ACCOUNT_DEACTIVATION.md`):** `POST /api/users/me/deactivate` with `{ currentPassword }` — a user deactivates their own account (previously admin-only `DELETE /api/users/{id}`); password re-confirmed (`400 CURRENT_PASSWORD_INCORRECT`), account soft-deleted and every session revoked in one transaction under the same row lock as the admin path (U12); recoverable via A9; 3 Spock cases + `SelfDeactivationIntegrationTest` (6 tests, real Redis/MockMvc)
- **ACCOUNT-4 DONE (2026-10-13, client, `client/docs/MVP/ACCOUNT-4_DEACTIVATE_ACCOUNT.md`):** "Deactivate account" section in Account Settings, password-confirm `DeactivateAccountDialog`, `useDeactivateAccount` (backend U22), sign-out to `/login` with a "log in again to re-activate" hint carried by `accountNoticeStore` (router state is overwritten by `ProtectedRoute`/`PublicOnlyRoute` redirects); en/vi copy, MSW handler, ``account-deactivate.spec.ts` (4 tests)
- **ACCOUNT-3 DONE (2026-10-13, client, `client/docs/MVP/ACCOUNT-3_CHANGE_PASSWORD.md`):** "Password" section in Account Settings opening a stacked `ChangePasswordDialog` (current / new / confirm; ≥ 8 and match checked client-side), `useChangePassword` (`PUT /api/users/me/password`), wrong current password shown on its field via `CURRENT_PASSWORD_INCORRECT`, success toast with the session kept; en/vi; no backend change.
- **ACCOUNT-5 DONE (2026-10-13, client, `client/docs/MVP/ACCOUNT-5_ACCOUNT_SETTINGS_UNSAVED_CHANGES_GUARD.md`):** closing Account Settings with unsaved edits now asks first (Keep editing / Discard / Save) via the shared `useUnsavedChangesGuard`; edits are tracked narrower than `isDirty` so geo/language detection pre-fills do not count; ACCOUNT-4's deactivate no longer navigates itself (ProtectedRoute redirects after the modal unmounts) so the route blocker cannot trap it; en/vi copy, `account-settings-unsaved.spec.ts` (3 tests)
- **AUTH-13 DONE (2026-10-13, client, `client/docs/MVP/AUTH-13_AUTH_SCREENS_VISUAL_REGRESSION.md`):** `visual-regression` coverage for `/login` (default + "Password updated" notice), `/register`, `/forgot-password` (form, sent), `/reset-password` (form, link problem) and, from a pickup scope change, the Account Settings modal with its stacked change-password and deactivate dialogs — 30 new test instances across `auth-screens.spec.ts` and `account-settings.spec.ts`, four frozen `design-reference-*` HTML files, no `src/` change; the modal shot waits for its async Language pre-fill (found by a stability re-run). The 30 Linux-rendered baselines were generated by the `update-baselines` dispatch and applied (150 existing baselines byte-identical)
- **SESSION-45 DONE (2026-10-06, session, error handling Phase B for session):** every user-reachable throw in `SessionServiceImpl` is coded — 14 `SESSION_*` codes in `ERROR_CODES.md` § session, including the gate pair `SESSION_NOT_FOUND`/`SESSION_FORBIDDEN` (both `SessionGate` and `SessionDetailGate` now use the coded `ResourceGate.require` overload). Status moves per the availability-vs-visibility rule: permission failures 400 -> 403, cancelled/not-cancellable/not-preparing/not-participant 400 -> 409, missing join request 400 -> 404. Technical validation (attributes size, `viewerZoneId`, the 11 controller filter checks) deliberately left un-coded with a `warn` log (user decision). New `SessionErrorCodesIntegrationTest` (21 cases); `SessionAccessGateIntegrationTest` group-list cases 400 -> 403. `:server:test` 514 tests, 0 failures. Next: CLIENT-ERR-7 (session).
- **CLIENT-ERR-9 DONE (2026-10-08, client, error handling Phase C for chat, last ticket of the program):** the chat service sends a status only, so failures are classified by category. A 403/404 on open or send shows inline in the panel and disables the composer (the rest of the page keeps working); a network/5xx load failure offers Retry; a failed send keeps the draft with Retry (a 400 shows no Retry); edit/delete failures show a line above the composer and refetch; a dropped WebSocket shows a quiet "Reconnecting…". The `retry: false` override is gone (the app default covers it). Cross-module repeated-action review: only the friend-request hooks needed a fix (stale `ALREADY_FRIENDS` / `FRIEND_REQUEST_ALREADY_PENDING` / `FRIEND_REQUEST_NOT_FOUND` are silent); every other toggle already matches the convention. New `chat-errors.spec.ts` (3 tests) plus unit tests; scoped e2e 3 + 54 passed. Details: `client/docs/MVP/CLIENT-ERR-9_CHAT_ERROR_ADAPTATION.md`. The error-handling program is complete; I18N-4 is `BUILT`.
- **CLIENT-ERR-8 DONE (2026-10-07, client, error handling Phase C for reference / location / notification):** en + vi copy for 13 codes. A rejected country or region (register, profile save, regions list) shows in the geo fields' existing hint line, clears the stale pick and refetches the list; the form banner skips those codes. Favorite and unfavorite stale 409s are silent and refetch the favorites (other failures toast); `LocationPicker` shows coded resolve/create text; a gone notification refetches the list and the unread count (nothing shown). New `misc-errors.spec.ts` (3 tests) plus unit tests; scoped e2e 41 + 3 passed. Details: `client/docs/MVP/CLIENT-ERR-8_MISC_ERROR_ADAPTATION.md`. Next: CLIENT-ERR-9 (chat plus the cross-module double-click review), then I18N-4 to `BUILT`.
- **CLIENT-ERR-7 DONE (2026-10-07, client, error handling Phase C for session):** en + vi `errors:codes` copy for all 14 SESSION-45 `SESSION_*` codes. Per the user's decision, session errors are shown in front of the user in an app-wide error dialog (`sessionErrorDialogStore`, a second `PostActionErrorDialog` hosted in `AppShell`), not a bottom-right toast: join, leave, cancel, update, approve, reject, session like and session comment failures with a session code open it. For 404/409 the session modal stays open and the session queries refetch; for a dismissed 403 (`SESSION_FORBIDDEN`, `SESSION_GROUP_*_REQUIRED`, `SESSION_CREATOR_REQUIRED`) the modal closes (`useSessionErrorGuard`). A session that is gone or forbidden on open shows the `ResourceUnavailable` state inside the modal (`SessionDetailModal.loadError`); the coded 400s show on the create-session form (`errorText`); the 403/404 `retry` override in `useSessionComments` and the hand-written 403 check were removed (the app default already skips them). MSW session handlers return the real statuses and codes. New `session-errors.spec.ts` (5 tests). See `client/docs/MVP/CLIENT-ERR-7_SESSION_ERROR_ADAPTATION.md`.
- **REF-5 DONE (2026-10-07, reference, error handling Phase B for reference):** the four user-reachable throw sites in `ReferenceServiceImpl` are coded — `COUNTRY_NOT_FOUND` (404, regions list), `COUNTRY_UNKNOWN` (`{country}`), `REGION_UNKNOWN` (`{region, country}`; one code for unknown, inactive and foreign region) and `REGION_COUNTRY_REQUIRED` (all 400, from register and profile update via `requireValidSelection`); documented in `ERROR_CODES.md` § reference. No status moved. The `resolve` bean-validation 400s stay the generic `VALIDATION_FAILED` and the `GeoBoundaryResolver` startup exceptions are not user-reachable (both by decision). Existing `ReferenceApiIntegrationTest`, `ProfileGeoUpdateIntegrationTest` and `RegistrationGeoIntegrationTest` now assert the codes (no new IT class). `:server:test` 514 tests, 0 failures. Next: LOC-6 and NTF-5, then CLIENT-ERR-8 (which now has client-actionable reference codes).
- **NTF-5 DONE (2026-10-07, notification, error handling Phase B for notification; last Phase B audit):** two codes on `PUT /api/notifications/{id}/read`, `NOTIFICATION_NOT_FOUND` (404) and `NOTIFICATION_FORBIDDEN` (403), via the coded `ResourceGate.require` overload; the id stays out of the message and is logged server side. The list and unread-count endpoints, STOMP `CONNECT` and the consumers are deliberately not coded. `NotificationAccessGateIntegrationTest` extended (+1, 5 tests); `:server:test` 526 passed. Details: `modules/notification/docs/MVP/NTF-5_ERROR_CODE_AUDIT.md`.
- **LOC-6 DONE (2026-10-07, location, error handling Phase B for location):** six location codes — `LOCATION_NOT_FOUND` (404), `LOCATION_SPORT_PROFILE_REQUIRED` (400), `LOCATION_ALREADY_FAVORITED` / `LOCATION_NOT_FAVORITED` (moved 400→409), `LOCATION_MAPS_URL_INVALID` / `LOCATION_MAPS_URL_UNSUPPORTED` (400); `ERROR_CODES.md` § location. By user decision no `*_NOT_FOUND` response message carries the id any more (id logged server side), applied to `SPORT_NOT_FOUND` and `COUNTRY_NOT_FOUND` too. New `LocationErrorCodesIntegrationTest` (11) + `user_favorite_locations` in the H2 schema; `:server:test` 525 passed. The favorite stale-state errors are a refetch with no error shown (CLIENT-ERR-8); the cross-module double-click UX review is part of CLIENT-ERR-9. Details: `modules/location/docs/MVP/LOC-6_ERROR_CODE_AUDIT.md`.
- **LOC-7 (`DONE`, 2026-11-10, location + infra, `modules/location/docs/MVP/LOC-7_TIMEZONE_ENGINE_NATIVE_LIBRARY_ON_THE_HARDENED_BOX.md`):** saving a location returned a 500 on the production box: the timezone engine's zstd-jni native library cannot load from the container's `noexec` `/tmp`. Fixed on the box only, with no new server image: a small exec tmpfs `/opt/native` plus `JAVA_TOOL_OPTIONS=-DZstdTempFolder=/opt/native` in `sportconnect-deploy.sh` (box patch, then `--recreate=server`), and `LocationTimeZoneResolver` deliberately does not swallow an engine start failure (a null timezone would schedule generated sessions in the wrong zone; owner's decision). New `infra/scripts/test-server-native-lib.sh` (7 checks, mutation-checked) runs the real engine under the real flags. Run on the live box the same day (box `0.2.1`, then `sportconnect-deploy --recreate=server`): the mounts and the JVM setting are as designed and saving a location works (owner's pasted outputs and word).
- **ACCOUNT-2 DONE (2026-10-02):** client follow-up to backend U20 — removed ACCOUNT-1's transitional free-text gender handling (`normalizeGender`, the "unknown value" `<option>` in `AccountSettingsModal`, `isGender`); the e2e mock's `PUT /api/users/:id/profile` now returns U20's 400 (`gender must be one of: MALE, FEMALE`) for anything else and stores `""` as null. Scoped Vitest 518 + scoped e2e 42/42; no baseline change. See `client/docs/MVP/ACCOUNT-2_GENDER_ENUM_CLIENT_FOLLOW_UP.md`.
- **GRP-11 DONE (2026-09-30):** `/groups` no longer flashes the "All groups" discovery panel when a group is selected (e.g. Home Feed's `goToGroup`) before the groups list has loaded — new `GroupCoverBannerPlaceholder` (sport ramp + icon from the persisted `selectedGroupSportId`, "Loading group…", "All groups" exit; one state for loading and error, no retry; en + vi) fills the banner slot and the body column renders nothing until the list resolves; a stale id after resolve still falls back to the discovery panel. New `GroupsPage.test.tsx` (6) + placeholder test/story; scoped e2e 66/66 green; no baseline change. See `client/docs/MVP/GRP-11_GROUP_COVER_BANNER_PENDING_SELECTION_PLACEHOLDER.md`.
- **PROFILE-12 DONE (2026-09-30):** `/profile` no longer shows blank space where the header should be while `useMyProfile()` is loading or failed — new `ProfileHeaderPlaceholder` (session name + initials over a plain cover band; one state for both, no retry) swaps in until the real `ProfileHeader` resolves; `initialsFor` moved to `shared/lib`. Scoped Vitest + scoped e2e 34/34 green; no baseline change. Also (scope folded in): `useSportProfiles.isReady` — zero-sport gates and Join/Create match / sport "+" pill no longer fire or enable while sports are still loading or failed. See `client/docs/MVP/PROFILE-12_HEADER_LOADING_ERROR_PLACEHOLDER.md`.

### Session results / game logging (designed 2026-11-12; SESSION-50 backend DONE 2026-11-12)
Design: `modules/session/docs/SESSION_RECORDS_DESIGN.md`. Source: BA document "Requirements - Games, Statistics and Leaderboards" (first goal: the founding badminton group retires its Discord bot and Google Sheet). First slice = logging only (GL-1 to GL-7, no guests): **SESSION-50** (backend) + **CLIENT-GL-38** (client).

- **SESSION-50 DONE (2026-11-12, session, `modules/session/docs/MVP/SESSION-50_SESSION_RECORDS_LOG_EDIT_DELETE_GAMES.md`):** `GET/POST /api/sessions/{id}/records[/changes]` with `session_records` (`V089`; no audit table, no stored player ids), `sports.result_schema` with admin `PUT`/`GET /api/sports/{id}/result-schema` (no seed: an admin must set the schema per sport), `SessionRecordGate`, a 64 KB request filter; later request wins and an update of a deleted record restores it as a new record; 8 requirement mutations killed, `:server:test` 749 green; `bootRun` not run (migration checked on a scratch Postgres). Client: CLIENT-GL-38, SPORT-18.
- **SESSION-GL-64 DONE (2026-11-16, session, `modules/session/docs/MVP/SESSION-GL-64_THREAD_PEOPLE_SEARCH_FOR_TAGGING.md`):** `GET /api/sessions/{id}/thread-people?q=&size=` (participants first, then a group session's other members; default 5, ceiling 20; same gate as the thread) and one app-wide user name search (first and last name, word-start, accent- and case-insensitive, every word must match): `UserNameSearch` + `UserService.searchUserSummaries` on migration `V090` (`unaccent`, `pg_trgm`, `immutable_unaccent`, two GIN trigram indexes); `GET /api/users/search` moved onto it (no longer matches the username or the middle of a word); `GroupService.getMemberUserIds`. H2 tests use an `immutable_unaccent` alias, one real-Postgres test proves the folding and the index plan; 9 requirement mutations killed; `:server:test` 767 of 773 green, the 6 failures are the known `SessionEventsConsumerIntegrationTest` RabbitMQ flake (green alone). Client: CLIENT-GL-50 (picker, shared matcher, friend filter, MSW mock).
- **B23 DONE (2026-11-16, group, `modules/social/group-impl/docs/MVP/B23_GROUP_MEMBER_NAME_SEARCH_FOR_TAGGING.md`):** `GET /api/groups/{groupId}/members/search?q=&size=` returns the group's members matching a typed name (SESSION-GL-64's rule via `UserService.searchUserSummaries`, scope `GroupService.getMemberUserIds`) as `userId`, `fullName`, `avatarUrl`; member-only (404 `GROUP_NOT_FOUND` before 403 `GROUP_MEMBER_REQUIRED`), size default 5, ceiling 20. No migration, no new error code. Spock (5 new, 195 in the spec) and `GroupMemberSearchIntegrationTest` (12); 9 mutations killed. Unblocks CLIENT-GL-50 part 2 (tagging in group posts and comments).
- **CLIENT-SESSION-64 DONE (2026-11-29, client, `client/docs/MVP/CLIENT-SESSION-64_DESIGN_REFERENCE_FOR_STATISTICS_BOARDS_AND_SEASONS.md`):** step 1 of the statistics and seasons UI chain (CLIENT-SESSION-63): four owner-approved design references in `client/design-reference/` (`design-reference-statistics.html`, `-leaderboard.html` with the right-rail card, `-group-statistics-tab.html`, `-season.html`), from the existing tokens, light theme only. Fixes for the build tickets: one stat list (a card per row below 640 px, a table from 640 px), the rank movement as an arrow and number with no mark for none, `initRank` only on a FINALISED season board (the move since the season started), season chips in the session status look (a lock for FINALISED), the group Statistics tab after Sessions with Members | Leaderboard | Seasons and a wrapping tab row on a phone, and the right rail card (group board in a group, else the active sport's region board, top ten plus me). New ticket CLIENT-SESSION-71 replaces the Trending and Group broadcasts rail widgets with that card. Docs and static HTML only: no e2e, no baseline change.
- **SPORT-19 DONE (2026-11-29, client, `client/docs/MVP/SPORT-19_ADMIN_SWITCH_FOR_A_SPORTS_STATISTICS_AND_RANKING.md`):** step 2 of the statistics and seasons UI chain. The admin sport detail (`/admin/sports/:sportId`) has a **Statistics and ranking** switch at the top of the Record schema section: it saves on its own at once (`PUT /api/sports/{id}` with `{statisticsEnabled}`), asks for confirmation when switched off, says what it does (including that a group's own switch needs the sport's on), and notes when it is on but the record schema lists no `record.scoreboard.columns`. English-only like the rest of admin (CLIENT-I18N-6); no catalog column. Scoped Vitest 132 passed, 8 mutants killed, admin e2e 15 passed serially; no baseline change; release note added.
- **CLIENT-SESSION-60 DONE (2026-11-29, client, `client/docs/MVP/CLIENT-SESSION-60_GROUP_STATISTICS_AND_LEADERBOARD_SWITCH.md`):** step 3 of the statistics and seasons UI chain. The group Settings tab has a collapsible **Statistics and leaderboard** section after Sessions: an owner or admin turns the group's switch on or off (a confirmation both ways, saved at once, `PUT .../settings` with only `statisticsEnabled`), a member reads it, and it is hidden while the group's sport has statistics off (`statisticsEnabled: null`). A hint says counting starts from now when it is turned on and what was counted is kept when it is turned off. en and vi copy for the switch, the two group posts (`GROUP_STATISTICS_ON` / `_OFF`) and the 409 `SESSION_GROUP_STATISTICS_NOT_AVAILABLE`, suggested by the assistant and left for the owner to reword. Scoped Vitest 898 passed, 7 mutants killed, related e2e specs 72 passed; baselines `groups-settings-tab-*` expected to change (BASELINE-UPDATE-1); release note added.
- **CLIENT-SESSION-61 DONE (2026-11-29, client, `client/docs/MVP/CLIENT-SESSION-61_SESSIONS_STAT_COLUMN.md`):** step 4 of the statistics and seasons UI chain. The catalog mirror (`record-ui-v1.json`) gains `singleOnly: ["sessions"]`, and a shared `shared/lib/statsCatalog.ts` answers what a stat is (`columnsFor(columns, 'player' | 'combo')` drops the single-only stats for a pair, partner or team row, `isSingleOnlyStat`, `statColumnLabel`); the label "Sessions" / "Số buổi" is added in en and vi (suggested, the owner may reword). No screen reads it yet: the tables of CLIENT-SESSION-41 and 65 and the boards of 42 do. Scoped Vitest 1,177 passed, 6 mutants killed; no baseline change, no release note.
- **CLIENT-SESSION-54 DONE (2026-11-30, client, `client/docs/MVP/CLIENT-SESSION-54_PROPOSE_AND_CONFIRM_RANKING_GAMES.md`):** step 5 of the statistics and seasons UI chain, on top of SERVER SESSION-88. The Result section and the record dialog list **Ranked games** above **Normal games** (collapsed: text titles with counts over the 3 latest of each; open: foldable groups). A ranked row has a green check (confirm, in a centred dialog), an (i) button that turns into a warning while a condition to be counted is missing (its popover lists "All players confirmed (x/total)" and "Has score"); a named player proposes a normal game from a trophy on its row or from the record dialog (players read-only, score saved with the proposal); new rows carry a Ranked game checkbox; ranked games are read-only for players not named in them; a ranked game with no score is grey, a PREPARED game is not counted in the scoreboard, one that can no longer be counted after 24 hours is drawn as deleted; the caller reads "(you)". Before a session starts only a ranked game can be prepared, so the Result section also shows for a SCHEDULED session (this closes CLIENT-SESSION-57). Equal scores are refused in a sport that allows no draws (dialog, propose, chat commands). New notification `session.record.verification_requested`. en and vi. The red cross and "Next time, bro" wait for SESSION-89. 1,318 Vitest tests, 3 e2e flows, about 70 mutants killed. Ships with SERVER SESSION-88.
- **CLIENT-SESSION-41 DONE (2026-11-30, client, `client/docs/MVP/CLIENT-SESSION-41_RESULT_STATISTICS_SCREENS.md`):** step 6 of the statistics and seasons UI chain, on SERVER SESSION-73. A **Statistics** tab on the Profile page (between Memories and Settings) follows the page's sport pill, so each sport profile shows its own numbers: the totals for all, ranking and normal games (the sport's columns, a win rate as a percentage, signed differences, a dash for no value), the places the ranking games were played (names from `/api/reference`, a disabled View board link until CLIENT-SESSION-42), the pairs or partners and **My games** (newest first, Won, Lost or Draw, the Ranking badge, both teams' scores), each with a Load more (the partners by page, the games by cursor); a 24-hour lag note, and a statistics-off state that still lists the games. Builds the **shared `StatsTable`** (a card per row below 640px, a table from 640px; a combo never shows `sessions`) for CLIENT-SESSION-65 and 68. en and vi (new `statistics` namespace). 3,529 Vitest tests in the touched areas, 8 e2e, 16 mutants (13 killed, 2 equivalent, 1 gap closed). Ships with SERVER SESSION-73 (already built); 9 Profile baselines change and 3 are added (BASELINE-UPDATE-1).
- **CLIENT-SESSION-65 DONE (2026-12-01, client, `client/docs/MVP/CLIENT-SESSION-65_GROUP_STATISTICS_TAB_MEMBERS_LIST_AND_DETAIL.md`):** step 7 of the statistics and seasons UI chain, on SERVER SESSION-73. The group gets a **Statistics** tab (after Sessions): the members list in the group's own columns (20 per page, Load more) and a member detail (totals, pairs or partners), the 24-hour note, and states for a group with statistics off (an owner or admin gets a link to the Settings tab), a sport with statistics off, a group with no sport and a non-member. Builds `SegmentTabs` (centred, hidden below two segments), `StatsEmptyState`, clickable `StatsTable` rows, `useMinWidth`, and moves `StatsGroupList` and `LoadMoreButton` to `shared/components/stats`. Scope change: the tab list of the group and of the Profile is a wrapping row below 640px and the 150px rail from 640px. The e2e flow found a card that did nothing when tapped (fixed). Vitest 210 files / 2001 tests green in the scoped sweep, 6/6 mutants killed, `group-statistics.spec.ts` 2/2; baselines recorded in `BASELINE-UPDATE-1`, not run.
- **CLIENT-SESSION-42 DONE (2026-12-01, client, `client/docs/MVP/CLIENT-SESSION-42_GROUP_LEADERBOARD_SCREENS.md`):** step 8 of the statistics and seasons UI chain, on SERVER SESSION-54. The group's Statistics tab gets a **Leaderboard** pill: the group board (Single/Pairs, gold/silver/bronze medals, rank column, rank change, me pinned, Load more, owner/admin **Build now** with the cooldown countdown) and, in a **modal**, the region and country boards from the Profile places card and "Wider boards". The members list shows me first with "(You)" and has a name search. **The "All" sport pill is removed from Home Feed and Groups** (first sport by default; no-sport posts stay on Home, FEED-13 filed; `Feed` now loads more pages under an empty filtered list); the group tab rail narrows with its card. Vitest 3,966 of 3,967 (the one a 5s timeout under load), 17/17 mutants killed, full e2e 253 passed and 5 failed (3 on the baseline too, 2 flakes); baselines in `BASELINE-UPDATE-1`. Filed: CLIENT-SESSION-72 (admin ranking rules: the dev DB has none, so boards are empty).
- **Sport-configured:** `sports.result_schema` (jsonb) tells the client what a record is (MATCH for badminton/pickleball; a per-player RECORD for running/swimming later, SESSION-58). The server stores the record payload as it is and checks only access, session status, the 24-hour window after `scheduledEndAt`, that the `playerIds` a request names are `JOINED` (checked, not stored), and size/count limits (`maxRecords` per sport, counted with the stored records; 4 KB per record; 64 KB request cap).
- **Storage:** one row per record in the session module (`session_records`, identity id never reused, `data jsonb` only, hard delete, no audit table). Rejected: a JSON blob per session (read-modify-write bottleneck), smallest-free-slot ids (allocation race), soft delete (limit per session makes it unnecessary).
- **Concurrency:** first come first served, no conflict errors, later request wins in every order (an update after a delete is restored as a new record). The Result dialog is a draft and saves one change set (`POST /api/sessions/{id}/records/changes`) with only the changed rows; the client computes the scoreboard.
- **CLIENT-SESSION-43 DONE (2026-12-02, client, `client/docs/MVP/CLIENT-SESSION-43_SEASON_KPI_AND_RECAP_SCREENS.md`):** step 12 of the statistics and seasons UI chain, on SERVER SESSION-55. The group Statistics tab gets a **Seasons** pill (hidden for a sport with statistics off, shown whatever the group's own switch says) with, following `design-reference-season.html`: the **list** (status chips, dates, how it counts, the All / Open / Finished filter, Load more, the "at most 2 open seasons" hint that disables Create), the **create and edit form in place** (name, two dates in the group's timezone, Automatic or Manual, start from the group's ranks; the stat list and ranking rule read-only with the tip that they come from the group) and a season's **detail header in place** with Edit (scheduled and not started) and Cancel season (scheduled or ongoing). Mirrors: `PostType.SEASON_POST`, the four `GROUP_SEASON_*` feed sentences with formatted dates, and the season error codes (the overlap line names the clashing season), all en and vi. After the review of the built screens: the last day is limited to 31 days automatically, a no-overlap hint, the overlap message names the season (`These dates overlap with season "..."`), and a season form with unsaved changes asks "Leave without saving?" on Back, Discard and another pill, and goes through the page's unsaved-changes dialog (worded for the season) on any other way out of the tab. Vitest on the touched areas 2,269 of 2,269, 17 of 17 mutants killed, full e2e 261 passed and 5 failed (the pre-existing `locale` x2 and `msw-setup`, HF-23's `group-sessions-tab`, a `group-stats-config` load flake that passes alone; my own `group-statistics` / `leaderboard` pill lists were fixed earlier), 6 baselines recorded in BASELINE-UPDATE-1.
- **CLIENT-GROUP-GEO-1 DONE (2026-12-02, client, `client/docs/MVP/CLIENT-GROUP-GEO-1_GROUP_COUNTRY_AND_REGION_FIELDS.md`):** step 11 of the statistics and seasons UI chain, the client half of SERVER B25 (a group has a required country and region, from which the server derives its timezone). The **Create group** form now always shows the **Sport** (pre-filled with the active sport, changeable: it replaces FEED-5's lock) and the **Country** and **Region** (pre-filled from the owner's profile; Create needs all four); the group **header** shows the place ("42 members · Vietnam, Hanoi"); the Settings tab's General section has a **Location** part (owner or admin: the two selects with the blue Save and Undo, sent as one `PUT`; member: text) wired into the unsaved-changes guard (`settingsDirtyStore` id `groupGeo`, Check unsaved changes blinks the changed select). New en and vi copy for `GROUP_GEO_REQUIRED` and `GROUP_GEO_INCOMPLETE`. Vitest on the touched areas 2,182 of 2,182, 11 of 11 mutants killed, full e2e 259 passed and 5 failed (the pre-existing `locale` x2 and `msw-setup`, my own `group-settings` locator regression fixed and re-run green, and the calendar-dependent `group-sessions-tab` filed as HF-23), 24 baselines recorded in BASELINE-UPDATE-1.
- **CLIENT-SESSION-73 DONE (2026-12-01, client, `client/docs/MVP/CLIENT-SESSION-73_RESET_TO_DEFAULT_FILLS_THE_SPORTS_RANKING_RULE.md`):** follow-up of CLIENT-SESSION-62 on SERVER SESSION-90. A ranking part's **Reset to default** now fills the four slots, their directions and "Listed from N games" with the sport's own rule (read by sport, kept to the stats the group collects; a group with no rule of its own starts from it), changing the form only; Save sends it as the group's own rule, or removes the group's own rule when the form is exactly the sport's. Vitest on the touched areas 824 of 824, 9 of 9 mutants killed, full e2e 258 passed and 3 failed (the pre-existing `locale` x2 and `msw-setup`), no baseline change expected.
- **CLIENT-SESSION-62 DONE (2026-12-01, client, `client/docs/MVP/CLIENT-SESSION-62_GROUP_SESSIONS_STAT_CONFIG_FIELD.md`; CLIENT-SESSION-66 folded in):** step 9 of the statistics and seasons UI chain, on SERVER SESSION-84 and SESSION-54. The group Settings tab's "Statistics and leaderboard" section has three collapsed parts under the statistics switch: **Statistics** (one list for the group, a switch per stat, why a stat is off, what makes a session count) and **Ranking · Single** / **Ranking · Pair** (four fixed slots, a dropdown of the collected stats and High/Low first, "Listed from N games" above 0, a red cross to clear a slot). Every Save is the primary button with an **Undo** (asked first) on its left, **Reset to default** fills the form with the sport's own stats and config (or marks the sport's rule) and only Save applies it, and leaving the tab with unsaved changes asks Discard / **Check unsaved changes**, which opens the first dirty part and blinks what changed (`settingsDirtyStore`). **Every on/off in the Settings tab is a switch**, Privacy is one "Private group" switch, and the Leaderboard has a **Ranking rule** popup with Change for an owner or admin. Vitest on the touched areas 811 of 811, 25 of 25 mutants killed (16 + 9), full e2e 249 passed and 12 failed on a slow machine (locale x2 pre-existing, the rest load timeouts or my own fixture slip, fixed and re-run green), baselines `groups-settings-tab-*`, `groups-settings-tab-open-*`, `group-leaderboard-*` recorded in BASELINE-UPDATE-1.
- **Follow-ups filed:** SESSION-51/CLIENT-SESSION-39 chat commands (renamed SESSION-GL-51 and CLIENT-GL-39, 2026-11-14; SESSION-GL-51 postponed); SESSION-52/CLIENT-SESSION-40 guests; SESSION-53/CLIENT-SESSION-41 statistics; SESSION-54/CLIENT-SESSION-42 boards; SESSION-55/CLIENT-SESSION-43 seasons and KPI; SESSION-56/CLIENT-SESSION-44 adjustments; SESSION-58 RECORD kind; SESSION-59 draws and best-of-three; SESSION-60 CSV export; CLIENT-SESSION-45..48 shortcuts, offline queue, duplicate warning, share cards; SPORT-18 result-schema admin screen (the endpoints are in SESSION-50). Notification candidate: NOTIF-11.
- **CLIENT-GL-38 DONE (2026-11-13, client, `client/docs/MVP/CLIENT-GL-38_SESSION_DETAIL_RESULT_SECTION_AND_DIALOG.md`):** the session detail has a collapsible Result section (ONGOING/COMPLETED sessions of a sport with a record schema) and a record dialog for JOINED players (24-hour window): two teams per record (the first is the winner), players per `playersPerSide`, score slots per the schema, red borders while typing and on Save, per-row delete (strike-through) and undo, an always-present placeholder, rejected rows kept at the bottom with their reason. The record schema contract is `documentation/md/RECORD_SCHEMA_CONTRACT.md`; the scoreboard moved to CLIENT-GL-49. Not yet run against a real backend (no sport has a result schema until an admin sets one, SPORT-18).
- **SPORT-18 DONE (2026-11-13, client, `client/docs/MVP/SPORT-18_RESULT_SCHEMA_ADMIN_SCREEN.md`):** the admin sport detail has a "Record schema" section using the same generic JSON editor as the profile and session attributes (`GET /api/sports/all/{id}/result-schema`, `PUT /api/sports/{id}/result-schema`), plus a non-blocking hint when the app cannot read the document (the server checks only `maxRecords`). Built together with CLIENT-GL-38; not run against a real backend yet.
- **CLIENT-GL-39 DONE (2026-11-15, client, `client/docs/MVP/CLIENT-GL-39_THREAD_COMMAND_HINTS_AND_REPLIES.md`):** record commands in the session thread's comment box: a text starting with exactly `:add`, `:upd` or `:del` is parsed and validated by the client with the sport's record schema (the dialog's own checks), sent as the same one-item change set to the existing records API and never posted as a comment; an error (local, rejected or failed) is a system-style line only the caller sees and it is gone when the modal closes; a success shows nothing. Template hints while typing `:`, an `@` player list (full names, picker only), a copy-record-id button on each Result row (the section no longer shows `#n`) and an icon-only "my results" switch. Client only (SESSION-GL-51 stays postponed); follow-up SESSION-GL-63 (system comment and notification when a record changes, NOTIF-11). Not yet run against a real backend.
- **CLIENT-GL-50 DONE (2026-11-16, client, part 1 the session thread, part 2 posts, part 3 and part 4 the owner's follow-up batches, `client/docs/MVP/CLIENT-GL-50_CHIP_COMPOSER_AND_TAGGING_IN_THE_SESSION_THREAD.md`):** the session thread's comment and reply boxes are a chip composer (`MentionInput`, `contenteditable`): an `@` pick is one chip that carries the id, Backspace removes it whole, copy gives `@Full Name`; normal comments tag anyone who can see the thread (`GET /sessions/{id}/thread-people`, SESSION-GL-64), stored as `@[Full Name](userId)` and drawn as chips (`MentionText`); the limit counts the stored text; record commands read player ids from chips and a pasted command resolves its `@names` to chips (the last `@` word opens the picker); one client name matcher (`nameMatch`: word-start, accent-insensitive) also drives the friend-invite filter (no 3-character minimum) and the MSW mocks. New `session-thread-tags.spec.ts`; `session-detail-*` and `session-results-section-*` baselines pending in `BASELINE-UPDATE-1`. **Part 2 (posts, same day, after B23 merged):** the post box (Home Feed, a group's feed, Profile) and the comment and reply boxes under any post are chip boxes. A user post tags the caller's friends (the whole list is on the client, `matchesName`), a group post tags the group's members (`GET /api/groups/{id}/members/search`, B23, through the new `useGroupMemberSearch`), and a post's comments use the same people as the post (`usePostMentionSource`); stored as `@[Full Name](userId)`, drawn by the new `PostText` (chips plus clickable hashtags, `PostCard`, the post modal, `CommentItem`), the group broadcasts rail shows `@Name`. `MentionInput` gets a `multiline` mode (Enter adds a line, the Post button sends, Enter still picks while the list is open; posts now show line breaks). Owner rules: nobody is offered themselves outside record commands (the thread's list asks for one more row and drops the caller); Esc with a list open closes the list, not the dialog (`dialog.tsx`); a list is never carried from one `@` word into the next (`keepWithinSearch`, also for the session thread), so a failed search shows no list. New `post-tags.spec.ts` (2 tests); `session-thread-tags` step 5 updated; the mock keeps a new post's `sportId` and serves the member search. Vitest, 63 e2e of the touched flows passed, mutation check, baselines of the post box and post modal pending in `BASELINE-UPDATE-1`. **Part 3 (same day):** `(host)` in a session thread's `@` list and `(you)` first in a record command's player list, no `(1)`/`(2)` for same names; every refused record command shows one generic line (`Your update is invalid. Follow the hint, [...] is optional.`) with a count on repeated refusals (the per-problem sentences are gone); every `@` list opens at the caret (`mentionListPlacement`); in the session modal Waiting for approval is folded into Players (new `pinned` slot of `SessionFormSection`), collapsible, open by default. Vitest, e2e of the touched flows, mutation check; `session-detail-approval-queue-*` baselines pending in `BASELINE-UPDATE-1`. **Part 4 (same day):** the command hints under the comment box are keyboard stops placed before Send in the tab order (Down, Up, Esc, Enter, Tab) and bold what is already typed (`coveredHintParts`); in the record dialog an edited result highlights all its fields and a successful save shows a green, centered "Results saved"; with "My results" on the Results title reads `Results (mine/all)`. Vitest, e2e of the touched flows, mutation check; no baseline change expected. **Part 5 (same day):** the post box is back to its one-row, untinted look; opening a post on Home no longer asks about a half-written post; the post and session modals put the caret in the comment box, ask "Leave without posting?" before closing over an unsent comment or reply, and "Keep editing" returns the caret to the first unsent text.
- **SESSION-GL-63 DONE (2026-11-17, session, `modules/session/docs/MVP/SESSION-GL-63_SYSTEM_COMMENT_AND_NOTIFICATION_WHEN_A_RECORD_CHANGES.md`):** a records change set that saved at least one operation writes one system comment ("{name} has updated the result", code `SESSION_RECORDS_UPDATED`) and one `session.record.changed` event that notifies every JOINED, REQUESTED and INVITED participant except the actor (unread ones fold into one notification per session, so no cooldown of its own). Every server-written entry now carries a `systemCode` and `systemParams` next to its English `content` (`V091`, nullable columns on `comments` and `posts`; session joined, left, started, records updated, and the group welcome post in its two variants), so the client can show them in en/vi; old rows are not backfilled. Client side filed as CLIENT-GL-51. NOTIF-11 decided. 18 of 18 mutants killed.
- **CLIENT-GL-51 DONE (2026-11-17, client, `client/docs/MVP/CLIENT-GL-51_LOCALISED_SYSTEM_ENTRIES_AND_RECORD_NOTIFICATION.md`):** system comments and the group welcome post are shown from their `systemCode` in en and vi (stored English text as the fallback), the `session.record.changed` notification has its text, and the session UI got the owner's additions: a countdown on the modal's status line, "Are you leaving?" / "Cancel your request?" before leaving or withdrawing a request (modal and every session card), the 15-minutes-before-start leave rule with its hint (server side SESSION-65, filed), comments and posts older than 7 days show their date (no year in the current year, date and time on hover), the fee section in two columns, "Information" as the section title. 23 of 23 mutants killed; scoped e2e green.
- **CLIENT-GL-49 DONE (2026-11-17, client, `client/docs/MVP/CLIENT-GL-49_SESSION_RESULT_SCOREBOARD.md`):** the session Result section (below the records) and the record dialog show a collapsible scoreboard of the whole session (a `#` index, every joined player, games, won, lost, win rate, win difference, score for, against and difference, "-" when there is no data, your row highlighted), configured by the sport: the client's UI catalog lists the supported columns and sort keys, the sport's result schema picks them with `record.scoreboard` (columns, sort, titles in en/vi, score slot, on/off); the dialog's follows the rows as they are edited. Contract in `RECORD_SCHEMA_CONTRACT.md`. 37 of 37 mutants killed; scoped e2e green.
- **SESSION-65 DONE (2026-11-17, session, `modules/session/docs/MVP/SESSION-65_LEAVE_ONLY_UNTIL_15_MINUTES_BEFORE_START.md`):** a `JOINED` participant can leave only until 15 minutes before the start (`SessionServiceImpl.LEAVE_CUTOFF`): later, `leaveSession` is 409 `SESSION_LEAVE_TOO_LATE` with `errorParams.cutoffAt`, in every status (`CANCELLED` included) and for group sessions, before anything is written; declining an invitation and cancelling a request are unaffected. No migration, no client change (CLIENT-GL-51 already hides the button and has the en/vi text). Spock (boundary, each status, group, INVITED/REQUESTED, nothing written) and an IT for the 409 mapping; 10 mutants. Deploy this server before that client.
- **CLIENT-SESSION-50 DONE (2026-11-17, client, `client/docs/MVP/CLIENT-SESSION-50_FOCUS_THE_FIRST_MISSING_FIELD_ON_CONTINUE_EDITING.md`):** in the create form, "Continue editing" in the "Are you ready?" popup closes it and focuses the first missing field, top to bottom (duration, location, fee; `sessionFormFocus.ts`), opening a section the user collapsed first; the focus is set from the popup's `onCloseAutoFocus`. Added at pickup, for the create form and the detail editors alike: a red asterisk on Duration, Ends at, Location and Fee (visual only), the date select of Starts at / Ends at half as wide (11rem) from 640px up with Duration right after the minute select, the section of the focused field flicks, and the Ends at date follows the Starts at date while the duration is missing (`followDate` on `SessionStartTimePicker`, and `setStart` in `useSessionTimeFields`). Client only, no new text. 21 mutant runs (2 survivors, both explained in the ticket); baselines `create-session-*` recorded in BASELINE-UPDATE-1.
- **NTF-8 DONE (2026-11-17, notification, `modules/notification/docs/MVP/NTF-8_SHOW_THE_REJECT_REASON_IN_THE_NOTIFICATION.md`):** a notification can carry a nullable `message` (<= 500, migration V092, `NotificationResponse.message`); the join-request rejection copies the host's reason into it (`SessionEventsConsumer` -> `ParsedSessionEvent.message` -> `NotificationService.recordEvent` with a message, the five-argument form stays and means no message), trimmed, a blank reason is none, and a later rejection merged into the unread row replaces the text or clears it (the latest event wins). Added at pickup: `DELETE /api/notifications/read` hard-deletes the caller's read notifications in one bulk statement and returns the count (unread and other users' rows are never touched). Spock, three integration tests (the reason over real RabbitMQ, the merge rule) and four through MockMvc; 10 mutants killed; `:server:test` 802 passed. Client side is CLIENT-NOTIF-7 (the reason line and a "Clear read" control).
- **CLIENT-NOTIF-7 DONE (2026-11-18, client, `client/docs/MVP/CLIENT-NOTIF-7_SHOW_THE_REJECT_REASON_IN_THE_NOTIFICATION.md`):** a declined join request in the bell shows the host's reason (`Notification.message`, "Reason: ..." en/vi, two lines, full text on hover, none for a blank or other type); the bell header gets "Clear read" (`useClearReadNotifications`: `DELETE /api/notifications/read`, optimistic removal of the loaded read rows, unread count untouched, rollback on error, list refetched on settle, focus to the first remaining row). MSW handler + `seedRejectedJoinRequestNotifications`; Vitest, stories, two new e2e tests, mutation-checked. Pair of NTF-8.
- **SESSION-67 DONE (2026-11-18, session, `modules/session/docs/MVP/SESSION-67_SYSTEM_COMMENT_PER_CHANGED_FIELD_ON_PREPARING_EDIT.md`):** a host edit of a `PREPARING` session writes one system comment per field whose stored value changed (14 new `SystemCode` values `SESSION_*_CHANGED`; params `name`, `old`, `new`, the fee with type and amount on each side, attributes without values), in the same transaction, authored by the creator, no comment notification; `SessionFieldChanges` holds the diff, `updateSession` the one batch write. A re-sent value writes nothing; the generic `session.details.updated` stays. Four sentence shapes (added / updated / changed / removed) are the contract for the client copy, CLIENT-SESSION-51. No migration. Spock (diff spec plus 7 wiring cases), three integration cases (thread read, no change, rollback), 20 of 20 mutants killed; `SessionAttributesIntegrationTest` teardown fixed (it deleted posts before comments). Deploy in either order.
- **CLIENT-SESSION-51 DONE (2026-11-18, client, `client/docs/MVP/CLIENT-SESSION-51_LOCALISED_FIELD_CHANGE_SYSTEM_COMMENTS.md`):** the session thread shows SESSION-67's field-change system comments in en and vi: one sentence per shape (added, updated for the three free-text fields, changed `from ... to ...`, removed), picked from the `old` and `new` params where an empty string is a value; the start in the viewer's zone, the duration with its unit, the fee (type and amount as one value), mood and approval with their existing labels; the stored English text for an old row, a missing name or param, or an unreadable value. 4 templates and 13 labels per language (`fieldChangeEntry.ts`, routed from `systemEntryText`); no component or endpoint change. 62 + 2 Vitest cases, a Storybook thread story, 23 of 23 mutants killed. Server side SESSION-67; deploy in either order.
- **SESSION-66 DONE (2026-11-18, session, `modules/session/docs/MVP/SESSION-66_SHARE_A_SESSION_WITH_FRIENDS.md`):** `POST /api/sessions/{id}/shares` lets a user notify up to 50 friends (`{ sent, skipped }`); **corrected by CLIENT-SESSION-49 (2026-11-18)**: first only a `JOINED` participant of a `PREPARING`/`SCHEDULED` session could, now any user can, for a standalone session in any status. It is a share, not an invitation: one `session.share.created` event per friend (first the existing `session.invitation.created`; now its own type and text, "shared ... with you"), no participant row, no comment; the friend decides to ask to join. New `SessionShareGate` (standalone only; group sessions refused), refusals before any write (404, 403 `SESSION_SHARE_NOT_ALLOWED` for a group session; `SESSION_NOT_SHAREABLE` is gone); skipped and counted, never refused: non-friends (owner decision 2026-11-18), the caller, repeats, friends already `JOINED`/`REQUESTED`/`INVITED`, deactivated friends (one ids-only `UserService.getActiveUserIds` query, new: the IT found that `getUsersByIds` does not filter them; the stale `UserService` Javadoc is corrected). One query per kind, no N+1. Spock (gate 12, service 11), `SessionShareIntegrationTest` (13). Client dialog is CLIENT-SESSION-49 (ticket now carries the contract and the two error codes). Migration `V093` adds the partial index `users (id) WHERE is_active = true`; the owner's rule "a lookup to show a user includes deactivated accounts, a lookup for a new interaction excludes them" is in root `CLAUDE.md` § Account lifecycle.
- **CLIENT-SESSION-49 DONE (2026-11-18, client, `client/docs/MVP/CLIENT-SESSION-49_SHARE_DIALOG_IN_THE_PLAYERS_SECTION.md`):** a Share button (icon-only) in the session modal's Players header, for every viewer of a standalone session in any status; it opens "Share with friends": friends who have not joined first with a checkbox, joined friends below labelled "Joined", "Share (x)" counting the ticks since the last send, a generic "Session shared." line, the sent friends ticked but disabled, and at 50 ticks (`SHARE_LIMIT`, one turn) a footer warning with every unticked box disabled. New Radix checkbox primitive, `useShareSession`, `ShareSessionDialog`/`ShareSessionButton`, the Players header rebuilt for the host layout, the notification `session.share.created` ("{name} shared ... with you", en/vi), `SESSION_SHARE_NOT_ALLOWED` copy, I18N-4 row, MSW `/shares`. **Server corrected in the same branch (first commit):** any user may share a standalone session in any status, its own `session.share.created` event (three words: the queue is bound `session.*.*`), no `SESSION_NOT_SHAREABLE`. Vitest 87/88 files in the wide run (the one failure, the 50-friend unit cases, now mock the limit; 22/22), mutation 20/20 client and 5/5 server, e2e 28 of 29 (the failure is a parallel-load flake of `matches-journey` step 8c, 4/4 isolated). Baselines expected to change are in `BASELINE-UPDATE-1`.
- **CLIENT-GROUP-SESSION-4 DONE (2026-11-20, client + a small server part, `client/docs/MVP/CLIENT-GROUP-SESSION-4_GROUP_SETTINGS_SESSIONS_CONFIGURATION_SECTION.md`):** the group Settings tab's **Sessions** section: regular-session generation ON/OFF with confirmations (OFF offers cancelling the remaining sessions, `cancelScheduled`), the Weekly/Monthly recurrence, the configurations of the current mode by day (time range, location, Draft and what is missing, Delete asks first; Add and Edit disabled until CLIENT-GROUP-SESSION-5), members read-only. Server part (own commit): `GroupSessionRecurrenceResponse.location`, one batch lookup. Settings tab: every section collapsed by default, Save moved into Permission (owner only), Rules and Schedule saved on blur, Leave Group asks first; en/vi for all of it and for the six `GROUP_SESSION_*` group feed entries. CLIENT-GROUP-SESSION-6 keeps only the delete and mode-switch prompts. Vitest 284 files / 2,973 tests in the touched areas, e2e 81 in a scoped subset, mutation client 40/40 and server 6/6 (spec 82, integration 17); not run: visual regression, Storybook in a browser, a real backend.
- **CLIENT-GROUP-SESSION-3 DONE (2026-11-20, client, `client/docs/MVP/CLIENT-GROUP-SESSION-3_SHARE_A_GROUP_SESSION_AND_GROUP_NOTIFICATION_TEXTS.md`):** a group session is shareable by its members from the detail's Share button: "Share with group members" lists the group's members (first 100, "Load more", client-side name filter like the friend list; the API search for both lists is filed as CLIENT-SESSION-53 + user-module U29), `canShare` for a group session, `SESSION_SHARE_NOT_ALLOWED` back to "a private session"; the `session.group.created` / `session.group.cancelled` notification types, texts and en/vi copy (no group name: the notification carries no group id). New `useGroupMembersPages`, `SharePerson`; MSW pages the members and has a `groupMembersVolume` override. Vitest 280 files / 2,894 tests in the touched areas, e2e 110 of 111 in a scoped subset (the one failure is the known HF-21 Escape-popover flake, passes alone), mutation 14/14; not run: visual regression, Storybook in a browser, a real backend.
- **CLIENT-GROUP-SESSION-2 DONE (2026-11-20, client, `client/docs/MVP/CLIENT-GROUP-SESSION-2_GROUP_SESSIONS_TAB.md`):** the group's Sessions tab (between Posts and Chat): three collapsible sections (Today's, Other sessions collapsed by default, History by end date with yesterday open and 30-day windows) each with a right-aligned multi-select status filter kept for the browser session, over the SESSION-GROUP-12 endpoints; a "See all" link on the Posts shortcut opens the tab and the shortcut now makes one `/today` call; a cancelled session without a duration shows no end (standalone too); new `DropdownMenuCheckboxItem`, `groupSessionsTabStore`. Vitest 269 files / 2,764 tests in the touched areas, e2e 105 of 105 in a scoped subset, mutation 25/25; not run: visual regression, Storybook in a browser, a real backend.
- **CLIENT-GROUP-SESSION-1 DONE (2026-11-19, client, `client/docs/MVP/CLIENT-GROUP-SESSION-1_CREATE_A_SESSION_INSIDE_A_GROUP.md`):** a member creates a session for the group. The create form has a group mode (the group's sport, no slots or visibility switch, auto approve on, All members / Specific members with a member picker over the group member search, `capacity` 9999 for the server's mandatory field); the group's Posts tab has a collapsible "Today's session" shortcut under the composer (today's ongoing and scheduled sessions from the two bucket calls, read on the location's timezone, then a "+" card); a group session card shows the joined count only; `canManage` is now the host or a group owner/admin and `isGroupManager(role)` replaces four hand-written checks; the host or owner/admin cancels a group session from the detail with an optional reason. 23/23 mutants killed, Vitest 213 files / 2450 tests, new e2e 3/3 (existing subset: 10 parallel-load flakes, 15/15 isolated). Baselines pending in `BASELINE-UPDATE-1`.
- **SESSION-69 + CLIENT-SESSION-52 DONE (2026-11-18, session and client, `modules/session/docs/MVP/SESSION-69_HOST_SETS_A_STANDALONE_SESSION_PUBLIC_OR_PRIVATE.md`, `client/docs/MVP/CLIENT-SESSION-52_PUBLIC_PRIVATE_SWITCH_IN_THE_SESSION_FORMS.md`):** a host makes a standalone session private at creation and while `PREPARING`. Server: `isPublic` on the create and update requests (default public; ignored for a group session) and on every answer; a private session is seen only by its creator and anyone holding a `JOINED`/`REQUESTED`/`INVITED` row (`SessionDetailGate.grantsAccess`), refused with 403 `SESSION_FORBIDDEN` on detail, **join** (new rule) and the **players list** (it had no access check at all; now behind the detail gate, group sessions included, a behaviour change), never listed in Discover, **not shareable** (`SESSION_SHARE_NOT_ALLOWED` widened), and a change is told in the thread (`SESSION_VISIBILITY_CHANGED`). Client: a "Public session" switch at the left of the create footer (on by default; hint "Everyone can see and ask to join your session" or "Except for your invitee, everyone cannot find and ask to join your session"; an amber warning across the footer when off), the same in the Who editor for the `PREPARING` host, `Visibility: Public / Private` in the summaries, no Share button when private, en/vi, I18N-4 row. Spock 437 and `SessionPrivateSessionIntegrationTest` (21) with the session ITs green, mutation 12/12 server and 14/14 client, Vitest 206 files / 2399 tests, e2e 31 of 39 (the failures are parallel-load timeouts, 11/11 in an isolated re-run; `matches-journey` step 8c failed in both large runs of the session: folded into HF-22). Baselines expected to change are in `BASELINE-UPDATE-1`.
- **SESSION-GROUP-1 DONE (2026-11-19, session, `modules/session/docs/MVP/SESSION-GROUP-1_MEMBER_CREATES_A_CUSTOM_GROUP_SESSION.md`, first of the group-session chain from `modules/session/docs/GROUP_SESSION_SPECIFICATION.md`; tickets SESSION-GROUP-1 to 6, GROUP-1, CLIENT-GROUP-SESSION-1 to 6):** any member of a group (not only owner/admin) creates a custom group session: the sport is the group's, never public, auto approve on by default, the creator `JOINED`; `audience` (`ALL_MEMBERS` or `SPECIFIC` + `audienceUserIds`, no cap) is stored on the session (`sessions.group_audience`, and a `SPECIFIC` audience's members in `sessions.group_audience_user_ids`, V098: first built as the table `session_audience_members`, replaced after review) and decides only who is notified (`session.group.created`, one outbox row per active member, creator excluded; no `INVITED` row); edit, schedule and cancel by the creator (while a member) or owner/admin; a group cancel tells the audience and the players (`session.group.cancelled`); `unique_group_session_start` dropped (V094). Spock, `SessionGroupCustomSessionIntegrationTest` (15), the real-RabbitMQ consumer case and the session ITs green; mutation check against `SessionServiceImplSpec`. The client side is CLIENT-GROUP-SESSION-1 to 3 (filed, not built).
- **SESSION-GROUP-2 DONE (2026-11-19, session, `modules/session/docs/MVP/SESSION-GROUP-2_GROUP_SESSIONS_LIST_BY_BUCKET.md`, second of the group-session chain):** `GET /api/sessions/group/{groupId}?bucket=` returns one bucket of a group's sessions for the Sessions tab: `ONGOING`, `SCHEDULED` (only `SCHEDULED`), `PREPARING` (its own bucket, never mixed into Scheduled, owner 2026-11-19) or `HISTORY` (`COMPLETED` + `CANCELLED`, newest first), in a fixed order that ignores the caller's sort; no `bucket` is unchanged; members only (403, one answer for a non-member and a missing group, the SESSION-40 rule); a bad value is an un-coded 400. `GroupSessionBucket` in session-api, two derived repository queries on `idx_sessions_group_scheduled_start`. Spock 290 in `SessionServiceImplSpec`, `SessionGroupBucketIntegrationTest` (8). The client is CLIENT-GROUP-SESSION-2 (filed, not built).
- **SESSION-GROUP-3 DONE (2026-11-19, session, `modules/session/docs/MVP/SESSION-GROUP-3_SHARE_A_GROUP_SESSION_WITH_MEMBERS.md`, third of the group-session chain):** `POST /api/sessions/{id}/shares` accepts a **group** session: any member of the group shares it, in any status; the recipients are the group's other members (not friends), skipped and counted when outside the group, already in, repeated or deactivated, cap 50, the same `session.share.created` event, no participant row; a non-member gets `403 SESSION_GROUP_MEMBER_REQUIRED` (the code the service hands the gate for a group session), an inactive group is 404; `SESSION_SHARE_NOT_ALLOWED` now means only a private standalone session. `SessionShareGate` checks `isGroupMember`; `shareSession` picks the recipient set by session type. Spock (session-impl 475), `SessionShareIntegrationTest` (18, 6 new). The client is CLIENT-GROUP-SESSION-3 (filed, not built).
- **Statistics config, sport flag and pair tables: DESIGN DRAFT (2026-11-24, `modules/session/docs/STATISTICS_CONFIG_PAIRS_AND_H2H_DESIGN_DRAFT.md`, owner review pending, nothing built):** after reviewing SESSION-53 and SESSION-73 the owner decided one stats config shared with the client (`record.scoreboard.columns`, a catalog per record type, no defaults, no fixed core counters, no custom metrics, so a sport with nothing listed collects nothing), a `sports` column that switches statistics and ranking on and off (checked by the ranking proposal, the runner and the reads), and no per-member groupings: pairs get their own table (a pair ranking board) and head-to-head `(AB;XY)` a matchup table updated only for the pairs that played. Measured on a throwaway PostgreSQL 16 with synthetic rows (230,000 pairs): pair table 195 bytes a row, the two tables for 234 MB, 0.12 ms to write a doubles game, 0.63 s to rank a 92,000-pair country board. Plan: redo SESSION-53 (unmerged) and rebase SESSION-73 on it.
- **SESSION-73 DONE (2026-11-24, first build; REWORKED 2026-11-25 on the reworked SESSION-53, see the next entry; the text below is the first build, where it says `record.statistics`, a cap of 100 or `sportId` on the group endpoints it is superseded; `modules/session/docs/MVP/SESSION-73_STATISTICS_READ_API.md`; SESSION-54 and review gate 2 next):** the statistics read API, server only, read-only, no migration and no new error code. `GET /api/stats/me` (the sport's columns, totals as all, ranking and normal games where normal is all minus ranked, results per partner or per pair with the players named, the venues' region and country by id, `asOf`), `GET /api/stats/me/games` (the latest 500 counted games, newest first, a record-id cursor, a gone record skipped), `GET /api/sessions/group/{groupId}/stats` (one totals row per current active member) and `GET /api/sessions/group/{groupId}/stats/members/{userId}` (one member's totals and their partners or pairs, shown even after they left or were deactivated). One 403 `SESSION_GROUP_MEMBER_REQUIRED` for a non-member and a missing group, before the sport check (`SPORT_NOT_FOUND`). Owner decisions during the build: a sport has ONE grouping in `record.statistics.groupBy` (partner for badminton, team for football; SESSION-53 now keeps only the first usable entry), so a response holds `partners` or `pairs`; the member detail follows it; the 100 most played are listed with `pairsTotal` / `partnersTotal` (a 300-partner player is a 106 KB row); what is shown follows the sport's current grouping, so a sport with no `groupBy` shows none even if rows hold some. Measured on a throwaway PostgreSQL 16: every read uses its primary-key index (0.05 to 0.4 ms), the 200-member x 100-partner group list is 2.7 MB and reads in 40 to 51 ms. Response shapes: section 9 of `documentation/md/STATISTICS_JSONB_REFERENCE.md`. Tests: 928 session-impl, `StatisticsReadIntegrationTest` 18 and `SessionStatsIntegrationTest` 20 green (the real engine counts three games and the endpoints read them back), 35 of 35 mutations caught; the full `:server:test` was not re-run, the games page on PostgreSQL and the Java-side timing were not measured, and a `PARTNER` sport (badminton) has no pair board (decision for SESSION-54).
- **SESSION-54 slice A BUILT (2026-11-26, session, `modules/session/docs/MVP/SESSION-54_GROUP_LEADERBOARDS_AND_RANKING_ORDER.md` and `modules/session/docs/SESSION-54_LEADERBOARD_STORAGE_DESIGN.md`; branch `feature/session-54-ranking-jobs-and-boards`, not committed; the ticket stays `IN PROGRESS` for slice B):** the engine side of the leaderboards, designed with the owner in a long discussion (17 steps, recorded in the design doc). The engine appends one change row per player and board (`V108`); a nightly job (00:05 `Asia/Ho_Chi_Minh`, a 30-minute retry tick, a dedicated worker thread) rebuilds the dirty boards a country at a time (region boards, then the country, then the groups whose switch is on) into **one tree per board in `leaderboard_entry`** (nodes keyed by the sort values, rank derived, previous rank baked in; a country's pair board is its region boards merged, a pair at its best region only). **The order of a board is a server-only rule an ADMIN sets** (`sport_ranking_rules`: up to four sort keys with a direction each, a key a stat or a weighted sum, plus `require` preconditions to be listed; per sport or per country; no rule, no board). Tests run: 26 integration tests of the new flow, 65 new specs, the whole `session-impl` module 1104 (0 failures), the three neighbouring statistics ITs; 45 breakages of the new code checked (one equivalent). A flaky SESSION-81 assertion was fixed. Not run: the full `:server:test`, PostgreSQL, `V108` through Liquibase, two instances, a large board. **Review gate 2 (measure a synthetic country board) and slice B (reads, a group's own sort list, the manual refresh) are next.**
- **SESSION-81 DONE (2026-11-25, session and group, `modules/session/docs/MVP/SESSION-81_INDEXED_STRING_COUNTERS_AND_A_PERMANENT_GROUP_MEMBER_NUMBER.md`; on the SESSION-78 branch):** the second step of the compact statistics blobs (owner). **A counters object is one short string by a fixed, explicit, append-only stat id** (`games` 1, `wins` 2, `losses` 3, `scoreFor` 4, `scoreAgainst` 5, formulas after them; `"7,4,3"` is 7 games, 4 wins, 3 losses; empty slot = not collected; also in the client's `record-ui-v1.json` as `statIds`, checked by `StatsCatalogSpec`); a partner or team entry is `"<all>/<ranked>"`. **A permanent member number per group** (group-impl, `GroupMemberNumberService`, migration `V107` with a backfill in joined order, allocated the first time it is asked for, kept when a member leaves) names the members in `group_member_stats` and in the head-to-head, whose own member dictionary is gone; a player's own rows keep user ids. Measured with `pg_column_size`: 300 partners 48 KB before, 18 KB as indexed strings (a player's row), 8 KB with the member numbers too (a group member's row). Tests run: session-impl 1039 (0 failures), group-impl `GroupMemberNumberServiceImplSpec` 9, `SessionStatsIntegrationTest` 33, `StatisticsReadIntegrationTest` 21, `SessionRankingIntegrationTest` 20, `SportStatisticsSwitchIntegrationTest` 7, `GroupMemberNumbersIntegrationTest` 7 (six threads numbering one group at once), the client `recordSchema.test.ts` 31; `V107` run on a real PostgreSQL in a rolled-back transaction. Not run: the full `:server:test`, PostgreSQL's counter lock with two instances, `V107` through Liquibase, a running server; the development database must clear the statistics tables once more.
- **SESSION-82 DONE (2026-11-27, session, `modules/session/docs/MVP/SESSION-82_SESSIONS_STAT_AND_SINGLE_ONLY_STATS.md`; client mirror part of CLIENT-SESSION-61):** a `sessions` catalog stat (id 9, append-only), counted once per session and player by the sport's own config `record.scoreboard.config.sessions` (`joined` default, `atLeast1Game`, both with `AND` or `OR`; a counted game needs a joined player, so AND is atLeast1Game and OR is joined today), a stat that applies to single players only (`Stat.singleOnly`; pairs never hold it; a PARTNER ranking rule that names it is refused with reason `STAT_NOT_FOR_KIND`), and an engine that no longer stops at a session with no games when the rule counts joined players; a revived job row never counts a session twice. The group's own config of it is SESSION-83 (client CLIENT-SESSION-62). Tests: 3 Spock specs extended, `SessionStatsIntegrationTest` 40 (+7), `LeaderboardRankingIntegrationTest` 52 (+2); 12 of 13 mutants killed, 1 equivalent. Not run: full `:server:test`, PostgreSQL, e2e.
- **SESSION-83 DONE (2026-11-27, session, `modules/session/docs/MVP/SESSION-83_GROUP_OVERRIDE_OF_THE_SESSIONS_STAT_CONFIG.md`; on the SESSION-82 branch):** a group owner or admin sets the group's own stats config (`group_session_settings.stats_config`, V109, `statsConfig` on the group settings call; omitted keeps, `{}` clears): `{"sessions": {"enabled": false}}` or `{"sessions": {"when": [...], "combine": ...}}`, replacing the sport's for the group member row and board only (own totals follow the sport); only `sessions` can be configured (SESSION-84 for the rest). Invalid config is `400 SESSION_GROUP_STATS_CONFIG_INVALID`; ranking rules A, B, C: a new group rule naming a switched-off stat is refused, switching a stat off while the group's own rule names it is `409 SESSION_GROUP_STAT_IN_USE`, and a rule that reaches the group by fallback reads the stat as no value for it. The SESSION-82 config field `counts` became `when` and gained `enabled`. Tests: `StatsConfigsSpec` 26, `GroupSessionConfigIntegrationTest` 28 (+5), `SessionStatsIntegrationTest` 43 (+3), `LeaderboardRankingIntegrationTest` 53 (+1); mutation, see the ticket. Not run: full `:server:test`, PostgreSQL (V109), e2e.
- **SESSION-84 DONE (2026-11-27, session and sport, `modules/session/docs/MVP/SESSION-84_GROUP_OWN_STAT_LIST_DISABLE_ANY_AND_OPT_IN.md`; on the SESSION-83 branch):** the sport's config disables any stat (`record.scoreboard.config.{stat}.enabled = false`, formulas that need it go with it) and a save of a result schema is checked through a new `ResultSchemaValidator` hook of sport-api; a group's own list of stats (`statsConfig` `{columns, config}`, replacing SESSION-83's per-stat map) replaces the sport's default list for its member row and board, with opt-in to a stat the sport does not list; one view (`StatisticsSchema.forGroup`) built on the fly for the engine, the group read API, the board builder and the rule validation; an inherited rule's keys outside the list are ignored at rebuild (no dirty mark), the group's own rule is still validated; `effectiveStatsConfig` is `{columns, config, off}`; pair and partner entries of the read API no longer answer a `sessions` column. Tests: `StatsConfigsSpec` 28, `RuleRetainingSpec` 5, settings IT 28, stats IT 45, leaderboard IT 54, read IT 23, sport IT 11; mutation 26 killed. Not run: full `:server:test`, PostgreSQL, e2e.
- **SESSION-90 DONE (2026-12-01, session, `modules/session/docs/MVP/SESSION-90_MEMBER_READS_THE_SPORTS_DEFAULT_RANKING_RULE.md`):** `GET /api/sessions/ranking/rules/{sportId}`, open to any signed-in user (no group, no admin), returns the sport's default (SPORT-scope) ranking rules, one per board kind that has one, as stored; a country's or a group's own rule is not returned, a missing sport or one with statistics off is `404 SPORT_NOT_FOUND` (one shared `StatisticsSportCheck` with the board reads). The server half of CLIENT-SESSION-73 (Reset to default on a ranking part fills the sport's rule). Owner changed the scope at the pickup (by sport, not by a group's member view). No migration. Spock 4 and one integration test of 5, 3 of 3 mutants killed, `:server:test` 1,155 tests with 7 user-module container flakes (RabbitMQ and context start-up) that pass alone.
- **SESSION-91 DONE (2026-12-02, session, `modules/session/docs/MVP/SESSION-91_AUTO_SEASON_UNLINK_AND_RELINK_THE_GATES_AND_THE_FITTING_SEASON_READ.md`):** an AUTO season can unlink and link sessions: `PUT .../seasons/{id}/sessions` now works in both modes while the season is `ONGOING` or `COMPLETED`; an AUTO unlink subtracts what the season counted and writes an `UNLINKED` row (`group_season_sessions.state`, V115), a link deletes the row and recounts at once when the engine had finished the session; AUTO still counts by range, nothing is written when a session is created (owner, after considering links at creation). **Both modes read the session's end time** (adding gate: end in the window and status scheduled, ongoing or completed, new reasons `CANCELLED` and `NOT_SCHEDULED`; counting gate: end in the window and completed), a new read `GET /api/sessions/{sessionId}/seasons/fitting`, `unlinkedSessionCount`, `scheduledEndAt` and `counted` on the answers. The server half of CLIENT-SESSION-67. Mutation checks 11 of 11 killed; the three season integration classes, the session module and the full `:server:test` pass (see the ticket for the run).
- **SESSION-92 DONE (2026-12-02, session, `modules/session/docs/MVP/SESSION-92_SEASON_LINK_EDITS_FROM_SCHEDULED_THE_SEASONS_SESSION_LIST_AND_THE_FITTING_READ_FOR_MEMBERS.md`):** link edits (`PUT .../seasons/{id}/sessions`) are taken while a season is `SCHEDULED`, `ONGOING` or `COMPLETED` (only `FINALISED` and `CANCELLED` refuse), counting unchanged; the season edit cleans the link rows by what it changes (a mode switch drops them all, a date change drops the rows of the sessions that no longer fit, a name edit none); `GET .../seasons/{id}/sessions` answers the sessions in the season in both modes, newest start first, paged by 20 (AUTO: the group's sessions ending in the window less the unlinked ones; MANUAL: the linked ones), and `PUT` answers its first page; `GET /api/sessions/{id}/seasons/fitting` is readable by any group member and covers `SCHEDULED` seasons. The server half of the owner's session-footer and season-tab design for CLIENT-SESSION-67. Mutation checks 9 of 9 killed. No migration.
- **CLIENT-SESSION-67 DONE (2026-12-02, client, `client/docs/MVP/CLIENT-SESSION-67_SEASON_LINKS_AND_FINALISE.md`):** season sessions and finalise, rescoped by the owner (no picker). A group session's detail has a season area in **one row** with its other buttons: an owner or admin gets Remove from season, Add to season or Re-add to season (no icons) with the season's name and dates in two lines beside it, a disabled button with a tip when no season fits, the session is a draft or it is cancelled; a member sees the same hint or "No season". A season's detail lists the sessions in it (both modes, newest first, 20 per page with Load more, Remove with a confirmation) and has Finalise now with a confirmation and the early-finalise warning (from the loaded sessions). The modal stays presentational (`seasonArea` from `useSessionDetailModalData`). Mutation checks 15 of 15 killed; Vitest on the touched areas 3,785 of 3,785; full e2e 265 passed and 6 failed (the pre-existing `locale` x2, `msw-setup`, HF-23, a `session-share` load flake, and `admin-import`, which fails without this ticket too: HF-24); 6 session-detail baselines recorded in BASELINE-UPDATE-1. Server half: SESSION-91 and SESSION-92.
- **SESSION-87 DONE (2026-12-03, session, `modules/session/docs/MVP/SESSION-87_INDIVIDUAL_HEAD_TO_HEAD_FOR_THE_GROUP_AND_THE_SEASON.md`):** the head-to-head counts every game of one or two players a side, any sport, and lives in each member's own row (`h2h` jsonb on `group_member_stats` and `season_member_stats`, V116: `opp` against each opponent, `pairs` with each partner against the opposing pair, the group's permanent member numbers, the member's own side, at most 1,000 pair entries per member); `group_stats` and `season_stats` are dropped (nothing deployed, nothing converted). The statistics list, member detail and board build select only the columns they use (`MemberStatsView`; the app rule is in `CLAUDE.md`, sweep C16, limits C15). Tests: `MemberH2hDocSpec`, `ViewQueriesSpec`, the head-to-head integration cases rewritten; seven mutations killed; not run: PostgreSQL, the full suites.
- **Client verification in tiers, policy A ADOPTED (2026-12-03, `documentation/md/CLIENT_VERIFICATION_TIERS.md`):** owner: "it took so long every new feature". A client ticket now runs, while editing, `tsc` + `eslint` + the changed tests (`vitest related`); when a layer works, its importers' tests and **only the affected e2e specs** (`--workers=1`); once at the end, the touched-folder Vitest (`--maxWorkers=2`) and mutation checks on the **key requirements** (5 to 8). **The full `e2e` project runs in CI** (`client-ci`) on the PR and locally only when the diff touches shared infrastructure (`playwright.config.ts`, `e2e/mocks/**`, `src/app/**`, `src/shared/**`, `src/index.css`, `package.json`). The Summary's E2E line says what ran ("affected specs: N passed; full e2e: CI"). Edited: `.claude/commands/workon.md` (Phase 5 Client steps 1 and 3, Phase 6 E2E line), `.claude/commands/implement.md` step 6, `client/CLAUDE.md` (E2E layer). Playwright no longer reuses the mock server.
- **CLIENT-SESSION-71 DONE (2026-12-03, client, `client/docs/MVP/CLIENT-SESSION-71_RIGHT_RAIL_LEADERBOARD_CARD_REPLACES_TRENDING_AND_BROADCASTS.md`):** the right rail of Home Feed, Groups, Friends and Profile ends with one **Leaderboard card** (top 10 and my row, See all) instead of Trending hashtags and Group broadcasts: the group's board in a group, else the sport's board for my region (my country without a region). **Which board a sport shows is the sport's own choice, `record.leaderboard` in its result schema** (`SINGLE` or `PARTNER`, fallback Single), for the card and for the pill the group's, the wider and the season's boards open on; no server change, documented in `RECORD_SCHEMA_CONTRACT.md`. Empty copy: "No ranking yet. Set up a ranked game and write your name on the board." Mutation checks 21 of 21 killed; Vitest on the touched folders 2,677 of 2,677 (306 files); full e2e 273 passed and 3 failed (the two `locale` specs and `msw-setup`: checked on the commit before this ticket, the `locale` pair fails there identically and `msw-setup` is flaky in both trees; the Matches `locale` test's stale region name was fixed, the rest filed as HF-25); 51 baselines recorded in BASELINE-UPDATE-1. Policy A of `CLIENT_VERIFICATION_TIERS.md` was adopted during it.
- **HF-25 DONE (2026-12-03, client, `client/docs/MVP/HF-25_E2E_LOCALE_LOCATION_PICKER_CLICK_INTERCEPTED_AND_MSW_SETUP_FLAKE.md`):** the two e2e failures found in CLIENT-SESSION-71's full run, both spec-only: the `locale` LocationPicker test had stale names (menu item, Matches region), and `msw-setup`'s callback test now posts through Playwright's request context, because the page `fetch` ran on the Keycloak stand-in's origin after the app's redirect. Both specs pass alone, repeated.
- **SESSION-76 DONE (2026-12-03, session, `modules/session/docs/MVP/SESSION-76_HEAD_TO_HEAD_AND_BEST_PARTNERS.md`):** the head-to-head is readable: four endpoints per scope (`/api/sessions/group/{groupId}/h2h/members/{userId}/opponents[/{opponentId}]`, `.../partners/{partnerId}/pairs[/{aId}/{bId}]`, and the same under `/seasons/{seasonId}`), each one lookup of the member's `h2h` column, members only, empty rather than 404, from the member's own side, `capped` at the 1,000-entry limit; a read never numbers anyone (`GroupMemberNumberService.findMemberNumbers`). Best partners and most-lost-to were left out by the owner. Tests: reader, service and query-pin specs, seven integration cases, nine mutations killed; V116 and the queries validated by starting the server on PostgreSQL once. Client contract in CLIENT-SESSION-56.
- **CLIENT-SESSION-56 DONE (2026-12-03, client, `client/docs/MVP/CLIENT-SESSION-56_HEAD_TO_HEAD_SCREEN.md`):** a **Head-to-head** section in the member detail (the Members segment, all time; a season's statistics, that season): one card with **Most won against** and **Most lost to** (computed on the client over every page), then, for a partner sport, two pills: **Against opponents** (10, then Show all; each record written out beside a bar) and **With a partner** (a select of every partner, a summary of games, wins and losses against all pairs, the opposing pairs as two players, Load more, a note when the server's 1,000-pair cap was reached). The member detail itself changed: the totals are one line inside the member's card and a partner sport's Partners list is gone. Reads SESSION-76; drawn first in `design-reference-head-to-head.html`. Found and fixed: the fetch-every-page effect stalled on fast answers. Tests: tile rules, hooks, section (28), detail (12), stories, 16 mutations killed plus 2 replacing an equivalent one, the two statistics e2e specs on the final diff and the full e2e once earlier (1 unrelated flake, HF-26). No baseline change expected.
- **CLIENT-SESSION-68 DONE (2026-12-02, client, `client/docs/MVP/CLIENT-SESSION-68_SEASON_STATISTICS_AND_LEADERBOARD.md`):** a season's statistics and leaderboard. The season detail has the pills Statistics (the default), Leaderboard and Sessions. Statistics is the group's members list and member detail through the season's own endpoints, with the 24-hour note until the season is finalised; Leaderboard is the board of CLIENT-SESSION-42 for the season (Single and Pairs), with Build now for an owner or admin and its own countdown. On a **finalised** season that started from the group's ranks the board shows a Started column and the arrow is the move since the season started (`initRank`); every other season's arrow is the move since the last build. Optional `seasonId` on the statistics and refresh hooks keeps every group caller unchanged. Mutation checks 13 of 13 killed; Vitest on the touched areas 2,236 of 2,236; full e2e 265 passed and 8 failed (the two `locale` specs and HF-23, failing before; five load flakes that pass alone); no baseline expected to change. `playwright.config.ts` no longer reuses a running mock server (a stale one cost ten minutes).
- **SESSION-88 DONE (2026-11-30, session, `modules/session/docs/MVP/SESSION-88_RANKED_GAME_STATUS_PREPARE_PROPOSE_VERIFY_AND_SEPARATE_RECORD_LISTS.md`):** a game record keeps a stored ranked-game status (`NORMAL`, `PREPARED`, `PROPOSED`, `VERIFIED`, migration V114) and `is_ranked`. A game logged with `isRanked` is PREPARED (the others are asked to confirm); a normal game cannot be logged in a SCHEDULED session; only the named players update or delete a ranked game; a named player proposes a normal game with the game as the dialog shows it (players read-only, the submitted score saved); confirming needs no valid score and the last confirmation makes it VERIFIED. The statistics job ignores PREPARED, counts PROPOSED as normal and VERIFIED as ranked (ignored with no score). `GET /records` is replaced by `/records/ranked` and `/records/normal`; the server must ship with CLIENT-SESSION-54. session-impl 1,243 tests, 11 server ITs, 15 mutants killed, V114 checked on a real PostgreSQL.
- **B25 DONE (2026-11-27, group, `modules/social/group-impl/docs/MVP/B25_GROUP_COUNTRY_AND_REGION.md`):** a group has a required country and region (`groups.country_id`/`region_id` `NOT NULL`, reference ids; create takes the owner's when none are sent, owner or admin can change them, codes `GROUP_GEO_REQUIRED`/`GROUP_GEO_INCOMPLETE`); the reference data gains `timezone` (`countries`, optional `regions`, `getRegionTimezones`) and `GroupResponse` answers the derived `timezone` (SESSION-55 reads a season's local dates in it); `V110` fills each group from its current owner's data and deactivates the groups whose owner has none. `GroupGeoIntegrationTest` and the Spock specs are the checks.
- **SESSION-55 slice 1 built (2026-11-28, session, `modules/session/docs/MVP/SESSION-55_SEASONS_KPI_AND_RECAP.md`; the ticket stays `IN PROGRESS`, slices 2 and 3 to come):** group seasons without counting: `group_seasons` and the MANUAL links (V111), create, edit, cancel, list, defaults, the thread and likes on a `SEASON_POST` anchor, the 5-minute status job (SCHEDULED to ONGOING to COMPLETED in the season's own timezone), four group announcements; at most 2 open seasons per group, 31 days, no overlap, owner or admin write. `GroupSeasonIntegrationTest` (with two real concurrency cases) and `SeasonDatesSpec` are the checks.
- **SESSION-55 slice 2 built (2026-11-28, session, `modules/session/docs/MVP/SESSION-55_SEASONS_KPI_AND_RECAP.md`; still `IN PROGRESS`, slice 3 to come):** a season counts: the engine counts each completed group session into the ongoing or completed seasons that want it (AUTO by range, MANUAL by link) in its own transaction, into `season_member_stats` and `season_stats` (V112) through the season's own stat list and with a ledger; unlinking subtracts exactly what the session added; `POST .../seasons/{id}/finalise` and the status job (after the guard) sweep the uncounted sessions straight into the season without touching their job rows and freeze it; `GET .../seasons/{id}/stats` and `.../stats/members/{userId}`. The game reading was extracted (`SessionGames`, `GameCounting`) and shared with the engine. `SeasonCountingIntegrationTest` (with three real-concurrency cases) is the check.
- **SESSION-55 DONE (2026-11-28, session, `modules/session/docs/MVP/SESSION-55_SEASONS_KPI_AND_RECAP.md`; slice 3, the season board, built; the ticket is complete, the KPI and recap are SESSION-86):** a season has a leaderboard: the engine marks it dirty, the ranking job builds it whole from the season's member rows with the season's own rule (whatever the group's switch says), `GET .../seasons/{id}/leaderboard` and `POST .../seasons/{id}/leaderboard/refresh`; the board leaf gains a third index, `subject~prevRank~initRank`, where `initRank` is the rank the subject had on the group's board when an inheriting season started (`group_seasons.init_ranks`, V113). `SeasonBoardIntegrationTest` and `BoardTreeSpec` are the checks.
- **SESSION-80 DONE (2026-11-25, session, `modules/session/docs/MVP/SESSION-80_GAME_OUTCOME_FOLLOWS_THE_SCORE_AND_COMPACT_STATISTICS_BLOBS.md`; on the SESSION-78 branch):** the game outcome follows the score (owner): the higher score wins whichever team is named first, a game with no score is a first-team win (so a planned game counts, with no score numbers), equal scores are a draw when the sport has `record.data.allowDraws` and are ignored (`SCORES_EQUAL`) otherwise; `FIRST_TEAM_NOT_AHEAD` and `NO_SCORE` as an ignore reason are gone. A ranking game needs a score and the same number of players on both sides (`TEAM_SIZES_DIFFER`, refused at the proposal, checked again by the engine); a normal game may have unequal sides. The statistics blobs are compact: the history is a list of `"<0|1>-<recordId>"` strings (500 entries 36 KB to 5 KB, measured with `pg_column_size`), a job's result lists `counted` and `ignored` the same way, and a node nothing was counted into is not written. Tests run: session-impl 1032 (0 failures); `SessionStatsIntegrationTest` 33, `SessionRankingIntegrationTest` 20, `StatisticsReadIntegrationTest` 21, `SportStatisticsSwitchIntegrationTest` 7, `SessionRecordsIntegrationTest` 31, `SessionImportIntegrationTest` 12; 20 of 20 mutants caught. Not run: the full `:server:test`, PostgreSQL for the counting, a running server; sessions already counted are not recounted (clear `session_stats_jobs` and the statistics tables).
- **SESSION-78 DONE (2026-11-25, session, `modules/session/docs/MVP/SESSION-78_GROUP_STATISTICS_AND_LEADERBOARD_SETTING.md`; client pair CLIENT-SESSION-60 filed; SESSION-54 next):** a group switch for its statistics and leaderboard, stored as `group_session_settings.statistics_enabled` (migration `V106`, off by default, no row means off) and carried by the existing `GET/PUT /api/sessions/group/{groupId}/settings` as `statisticsEnabled` (owner or admin writes, any member reads, independent of regular-session generation; a change writes a `GROUP_STATISTICS_ON` / `_OFF` group post, no push). The engine reads it once per group session at counting time: while off, the session is counted for the players only (no `group_member_stats`, `group_stats` or GROUP board write); sessions counted while it was off reach the group only through the SESSION-77 rebuild; what was counted stays visible. **While the group's sport has statistics off, or the group has no sport, the setting is ignored** (the answer carries `statisticsEnabled: null`, the client does not render it) **and a change is refused** (409 `SESSION_GROUP_STATISTICS_NOT_AVAILABLE`). SESSION-54's job and refresh skip a group that is off. Tests run: `GroupSessionConfigServiceImplSpec` 90, `GroupSessionConfigIntegrationTest` 23, `SessionStatsIntegrationTest` 30, `StatisticsReadIntegrationTest` 21, `SportStatisticsSwitchIntegrationTest` 7, `RegularSessionCancelIntegrationTest` 9, `GroupSessionGenerationIntegrationTest` 23, all green; 13 mutants, 12 caught (the survivor is the English text of the 409). Not run: the whole `session-impl` module, the full `:server:test`, PostgreSQL, a running server.
- **SESSION-73 REWORKED (2026-11-25, session, `modules/session/docs/MVP/SESSION-73_STATISTICS_READ_API.md`; SESSION-54 next):** the read API follows the reworked statistics engine (SESSION-53 rework, merged as PR #475). Columns are the sport's `record.scoreboard.columns` (a plain list of catalog keys; `record.statistics`, the column types and aggregates and the max/min metrics are gone), the grouping is `record.scoreboard.groupBy`, and "normal" is still all minus ranked (never below zero, formulas on the difference). The fixed cap of 100 pairs or partners is replaced by paging (`page`, `size` 1 to 50, the totals kept) on `GET /api/stats/me` and the member detail. **The group endpoints no longer take `sportId`: the sport is the group's** (a group with no sport is 400 `SESSION_SPORT_REQUIRED`, after the member gate). While a sport's `statistics_enabled` switch is off the three statistics endpoints show no columns and no values (the games history is not gated); a player with no counted game has `null` values, not zeros. Tests run: `SessionStatisticsServiceSpec` 43, `StatsReadHelpersSpec` 8, `StatisticsReadIntegrationTest` 21, all green; 13 mutants of the changed behaviour (paging, bad page or size, the switch, normal games, sort, the group's sport and its missing-sport check) all caught. Also run: the whole `session-impl` module (1005) and three other integration classes (28, 19, 7), green. Not run: the full `:server:test`, PostgreSQL (the first build's measurements are not repeated), a running server.
- **SESSION-53 DONE (2026-11-23, session, `modules/session/docs/MVP/SESSION-53_RESULT_STATISTICS.md`; review gate 1 next):** the statistics engine, server only, no endpoint. A 5-minute nudge (no start-up run) wakes a dedicated worker thread that counts each completed session once its 24-hour guard has passed: the record reader (now also returning the teams and each player's outcome and `scoreFor`/`scoreAgainst`) turns each game into facts; a game counts when it is valid, scored, won by the first team and every player is still `JOINED`, otherwise it is ignored with a reason kept in `session_stats_jobs.result`; a ranking game (proposed and confirmed, SESSION-72) also counts at the venue's region and country for every player. Per-user and per-group-member statistic blobs (`user_sport_stats`, `group_member_stats`: personal, `groupings` per partner and per team, venue scopes, 500 history pointers; every jsonb shape in `documentation/md/STATISTICS_JSONB_REFERENCE.md`), the flat `leaderboard_entry` projection and a dirty flag per board (`stat_board_runs`) for SESSION-54's nightly ranking. Claims by a plain `INSERT` (a `save` merges and overwrote the winner's claim: found by the new IT), compare-and-set takeover, rows created then locked in one ordered statement, retry 15 minutes ×4 then every 6 hours. Schema blocks `record.statistics` (`counters`, `metrics`, `derived`, `groupBy` of `PARTNER` and `TEAM`) and `record.ranking` (lenient, badminton defaults) in `RECORD_SCHEMA_CONTRACT.md`; shared reader fixture (21 cases, server side; client half filed as CLIENT-SESSION-58). New `documentation/md/BACKGROUND_JOBS.md` and its `CLAUDE.md` rule; C14 filed (outbox relay retry cap). Migration `V104`, applied to a throwaway PostgreSQL 16 only; tests: 883 session-impl (run in full, 2026-11-24), `SessionStatsIntegrationTest` 19 tests green (the full `:server:test` was 983 green before the grouping change and was not re-run since), 38 of 38 mutations caught (19 for the engine, 19 for the grouping, its default and the `counted` ranking mark); PostgreSQL lock order, two real instances, the real tick and async worker not run.
- **SESSION-53 REWORKED (2026-11-25, session, `modules/session/docs/MVP/SESSION-53_RESULT_STATISTICS.md`, design `modules/session/docs/STATISTICS_CONFIG_PAIRS_AND_H2H_DESIGN_DRAFT.md` "What was decided"; review gate 1 next):** after reviewing the engine and the read API the owner changed the data model, before anything was merged. One config shared with the client: a sport counts only the stats its `record.scoreboard.columns` list (the catalog is the client's list; no defaults, no fixed counters, no custom metrics, no `record.statistics`, no default ranking sort), grouped one way by `record.scoreboard.groupBy` (`PARTNER` or `TEAM`, missing means none). A new switch, `sports.statistics_enabled` (off by default, an admin sets it with `PUT /api/sports/{id}`), is checked by the runner (a disabled sport gets no job row; switching it on counts its backlog), the processor and the ranking proposal. Pair statistics stay in the member blobs (the duplication accepted); a group keeps the head-to-head of its pairs in a new `group_stats` document (a member dictionary and `"1.2-3.4": [wins, wins, seq]`, the smaller pair first, the latest 5,000 matchups); and the engine writes nothing to `leaderboard_entry`: SESSION-54 builds the boards. Tests run: 954 session-impl and 112 sport-impl, 123 across eight integration classes, 53 of 53 mutants caught, all 104 migrations (`V104` as merged, then the new `V105` with `group_stats` and `sports.statistics_enabled`) applied in order to a throwaway PostGIS 16; the first build had merged as PR #474 meanwhile, so `V104` is left untouched; PostgreSQL concurrency, two real instances and `bootRun` not run. Filed: SPORT-19, CLIENT-SESSION-59, a note on CLIENT-SESSION-54, hand-overs in SESSION-54, 59, 72, 76, 77. SESSION-73 (stashed) is rebased on this next.
- **SESSION-72 DONE (2026-11-23, session, `modules/session/docs/MVP/SESSION-72_RANKING_GAMES_PROPOSE_AND_VERIFY.md`):** ranking games: a `JOINED` participant proposes a record (`POST .../records/{id}/ranking-request`), every player named in it confirms (`POST .../verify`); the proposal is two fields and a `revision` on `session_records`, confirmations are one row per player in `session_record_verifications` tied to the revision (an edit makes them stale, no write); the state NORMAL/PROPOSED/VERIFIED is derived and shown on each record. Games can be logged from `SCHEDULED` on (no score yet). New `RecordTypeReader` + `CompetitiveRecordReader` (shared with SESSION-53), notification `session.record.verification_requested`. A ranking game counts for the venue's region, not the player's (owner rule). Follow-ups: SESSION-RANKING-RECORD-1, CLIENT-SESSION-57.
- **LOC-5 DONE (2026-11-23, location, `modules/location/docs/MVP/LOC-5_VENUE_COUNTRY_REGION_LINKS.md`):** a venue carries nullable `countryId` / `regionId` (V102), derived offline from its coordinates through `ReferenceService.resolveByCoordinates` at create and by a start-up backfill runner for existing rows; the lookup runs outside the save's transaction (`LocationGeoResolver`, `NOT_SUPPORTED`) so a failure can never fail or roll back a venue save (an IT with a forced failure proves it, and fails without the propagation). First ticket of the statistic chain (SESSION-53 reads the ids).
- **Statistic and ranking designed (2026-11-23, session, `modules/session/docs/STATISTIC_RANKING_DESIGN.md`, hand-over `STATISTIC_RANKING_DELTA.md`):** from the owner's specification: ranking games (a record proposed and confirmed by every player, region snapshot at confirmation), a statistics engine that counts each completed session after its 24-hour guard (queue, server record reader, history, personal/group/pair/region/country counters), a nightly ranking job and a group refresh with a one-hour cooldown, boards for the group, the region and the country. Chain, all server tickets first (owner): LOC-5, SESSION-72, SESSION-53 (review gate 1), SESSION-73, SESSION-54 (review gate 2); then the client: CLIENT-SESSION-54, 41, 42; follow-ups SESSION-74 to 77, CLIENT-SESSION-55, 56; SESSION-52, 55, 56 and CLIENT-SESSION-40, 43, 44, 48 rewritten; REF-3 moved to the reference V1 backlog. Nothing built yet.
- **CLIENT-GROUP-UI-1 DONE (2026-11-22, client, `client/docs/MVP/CLIENT-GROUP-UI-1_GROUP_UI_ENHANCEMENTS_COLLECTOR.md`):** four polish points on the group screens: the regular-session form's Keep editing (and Escape) focuses the first missing field and flicks its section like the create form; a line under each Settings section title with the content set in; the Today's session shortcut also above the Chat tab's chat window; and the Sessions tab History shows one month (previous/next arrows, opens on yesterday's month, back to the group's creation month, one hint for an empty month) instead of Load more for 30 days. No server change. en/vi. Vitest 475 in groups and the history files, mutation 18/19 (survivor equivalent), e2e 72 of 73 on the group specs plus a11y with one worker (one unrelated a11y flake, passes alone). Baselines expected to change (groups settings and chat tab) are in BASELINE-UPDATE-1. Not run: the real backend, Storybook in a browser, visual regression.
- **CLIENT-ADMIN-IMPORT-1 DONE (2026-11-22, client, `client/docs/MVP/CLIENT-ADMIN-IMPORT-1_ADMIN_PAGE_TO_IMPORT_FINISHED_SESSIONS.md`):** the admin page `/admin/import`: upload the file the sheet script makes (SESSION-71), type the group and location ids, preview every session with its games (SESSION-70), choose a member for each name nobody or several people matched (a dropdown of the group's active members; the preview now returns them, the server part of this ticket), apply, and apply again to retry what failed; a session already imported is skipped. English-only like the other admin screens (I18N-4 row added). Vitest 105 in `features/admin`, mutation 18/18 client and 3/3 server, e2e 15 passed on the admin specs with one worker (parallel runs time out under load), Spock 738. `:server:test` 941 with the same 13 RabbitMQ-container failures in `SessionEventsConsumerIntegrationTest` as before (known flake, passes alone): no clean full run after the server part. Not run: the page against the real backend, Storybook in a browser, visual regression (none expected).
- **SESSION-71 DONE (2026-11-22, session tooling, `modules/session/docs/MVP/SESSION-71_OFFLINE_SCRIPT_THAT_TURNS_A_SHEET_INTO_THE_IMPORT_FILE.md`):** `documentation/scripts/import-sessions/` reads one monthly results sheet of an `.xlsx` offline (no network, no token, no ids) and writes the `sessions` list SESSION-70's import takes: a block per date in column B from row 40, games in B/C (winners) and E/F (losers), blocks outside the sheet's month or with no complete game skipped and listed, the WIN marker and the roster ignored, partial rows reported not guessed, titles "BkBg's session on 29th, Oct 2026", 07:00 to 09:00 by default. `node --test` 19, mutation 18/18, live check on sheet `102026`: 11 sessions, 83 games, 0 warnings. Not run: feeding the file to the preview (needs the server), the admin page (CLIENT-ADMIN-IMPORT-1).
- **SESSION-70 DONE (2026-11-22, session, `modules/session/docs/MVP/SESSION-70_ADMIN_IMPORT_OF_FINISHED_SESSIONS_WITH_THEIR_GAMES.md`):** admin-only `POST /api/sessions/import/preview` and `POST /api/sessions/import`: finished group sessions with their games (winners and losers by name, no score) are matched by first name against the group's active members (aliases settle a clash), the apply is refused whole while a name is unresolved, then each session is created `COMPLETED` in its own transaction with its players `JOINED` and one record per game, a repeat skipped; no notification, no system comment, no migration. Spock 46 import tests, `SessionImportIntegrationTest` 12, mutation 21/21, `session-impl` 737 and `:server:test` 941 green (a first full run had 14 load flakes that pass alone). Not run: concurrent applies of one batch, real PostgreSQL, a live import. Pair: SESSION-71 (offline script) and CLIENT-ADMIN-IMPORT-1 (the page).
- **CLIENT-GROUP-SESSION-6 DONE (2026-11-21, client, `client/docs/MVP/CLIENT-GROUP-SESSION-6_CANCEL_SCHEDULED_SESSIONS_CONFIRMATIONS.md`):** deleting a configuration and switching the recurrence, after their existing confirmations, ask the server how many scheduled regular sessions would be left behind (`GET .../regular-sessions/count`, scope `RECURRENCE` or `ALL`); when there are some: "{x} sessions are available. Do you want to cancel them?" with Leave it there / Cancel, sent as `cancelScheduled`; none = no extra question; a failed lookup blocks the change (Try again / Close). The OFF prompt stays in CLIENT-GROUP-SESSION-4. Vitest 7 files / 143 tests in `sessionConfig`; e2e 31 passed in group-settings, group-recurrence-form and group-errors (2 known load flakes, both pass alone); mutation 10/10; not run: visual regression (none expected), Storybook in a browser, a real backend.
- **CLIENT-GROUP-SESSION-5 DONE (2026-11-20, client + a small server part, `client/docs/MVP/CLIENT-GROUP-SESSION-5_RECURRENCE_CONFIGURATION_FORM.md`):** the recurrence configuration form behind the Sessions section's Add and Edit (both enabled now): day (weekday or day of the month), start, duration and end with no date (an end before the start is the next day), location, who (all members, or specific ones named by the server), game mood, fee and the sport's session attributes; saving without a location, a duration or a fixed amount warns (Keep editing / Save as draft); the saved dialog by the generation switch (No / Create more); a leave confirmation. Server part (own commit): the recurrence responses carry `audienceMembers` (id, name, avatar; one batch lookup) in place of `audienceUserIds`. A new `RecurrenceConfigModal` and `useRecurrenceFormData`; `CreateSessionModal` and `useCreateSessionModalData` untouched. Also (owner, 2026-11-21): every single-line control (`Button`, `Input`, `Select`) is 32px high, recorded in `client/CLAUDE.md` and pinned by `controlHeight.test.tsx`. Closes GRP-12's scope. Vitest 70 files / 840 tests in groups, locales and shared/lib; e2e 16 in group-settings and group-recurrence-form (6 new) plus 14 in group-errors; mutation client 28 of 29 mutants killed (the survivor is equivalent), server 5/5 (spec 84, integration 18); not run: visual regression, Storybook in a browser, a real backend.
- **SESSION-GROUP-4 DONE (2026-11-19, session + post-api + group-api, `modules/session/docs/MVP/SESSION-GROUP-4_GROUP_SESSION_SETTINGS_AND_RECURRENCE_CONFIGS.md`, fourth of the group-session chain; configuration only, generation is SESSION-GROUP-5):** a group's regular-session settings (`GET/PUT /api/sessions/group/{groupId}/settings`: on or off, `WEEKLY` or `MONTHLY`) and its recurrence configurations (`GET/POST/PUT/DELETE .../recurrences[/{id}]`), in three new tables (V095). A configuration is a wall-clock slot (`dayKey` 1-7 or 1-31 by mode, a local `startTime`) with duration, location (the group's sport), audience (all members or chosen), fee, mood and attributes; a missing location, duration or fixed-fee amount saves it as a draft (`draft`, `missing`); 5 per group, mode and day; the new configuration takes the group's current mode and the other mode's rows stay inert. Any member reads, owner/admin write (404 `GROUP_NOT_FOUND` before 403); every change writes a `GROUP_SYSTEM` post authored as the current owner (new `GroupService.getGroupOwnerId`, six new `SystemCode` values). `SessionAttributeResolver` and `GroupAudiences` extracted from `SessionServiceImpl` and shared. The old single rule on `groups` is untouched until SESSION-GROUP-5 and GROUP-1. Spock `GroupSessionConfigServiceImplSpec` (62), `GroupSessionConfigIntegrationTest` (16). The client is CLIENT-GROUP-SESSION-4 and 5 (filed, not built).
- **Review of SESSION-GROUP-4 (2026-11-19, owner): a `SPECIFIC` recurrence audience is stored on the recurrence** (`group_session_recurrences.audience_user_ids`, a TEXT column of comma-separated UUIDs, V099) instead of the table `group_session_recurrence_members`, the same decision as the session's audience column (V098). Unique in Java (`UuidListConverter`), read and replaced whole, no second query on the list, no delete + flush + insert on update; migration copies any rows then drops the table. Detail in `modules/session/docs/MVP/SESSION-GROUP-4_GROUP_SESSION_SETTINGS_AND_RECURRENCE_CONFIGS.md`.
- **SESSION-GROUP-5 DONE (2026-11-19, session + group-api, `modules/session/docs/MVP/SESSION-GROUP-5_REGULAR_SESSION_GENERATION_QUEUE_AND_TRIGGERS.md`, fifth of the group-session chain; closes SESSION-41, supersedes SESSION-38's generation):** regular group sessions are generated from the SESSION-GROUP-4 configurations through a queue. Wall-clock slots in the location's timezone (`GroupSessionOccurrences`: today's slot while it has not ended, a monthly day a month lacks is skipped); `sessions.recurrence_id` + `occurrence_date` with a unique index as the duplicate guard, `group_session_generation_queue` (V096); `GroupSessionGenerationPlanner` decides what to queue, `GroupSessionGenerationRunner` drains it, `GroupSessionOccurrenceGenerator` creates one slot per `REQUIRES_NEW` transaction (`SCHEDULED` or `ONGOING` by the clock, skipped when ended, as the owner, audience snapshotted, `session.group.created` to the audience) and counts failures (retry 1, 5, 15, 60 minutes, then `FAILED`). Producers, all idempotent: the startup recovery, the last regular session of a day completing or being cancelled (never a custom session, never while OFF), and a configuration change (today's slots at once, the nearest later day unless a regular session is already open before it), the last two through after-commit events so a failure cannot undo the change. The old single-rule generator, `SessionService.generateNextOccurrenceForGroup`, `GroupServiceImpl`'s two triggers and group-impl's dependency on session-api are removed; `GroupSessionRecipients` is extracted from `SessionServiceImpl`. Spock (session-impl 604) and `GroupSessionGenerationIntegrationTest` (13) replace the two old generation ITs. The client is CLIENT-GROUP-SESSION-4 and 5 (filed, not built).
- **Review of SESSION-GROUP-5, commit 1 of 4 (2026-11-19, owner): a skipped queue slot is `IGNORED` with a reason, and generation checks the day rule** (V100: `ignored_reason`, `last_attempt_at`, status `IGNORED`). `DONE` now means a session exists; the planner revives `IGNORED` and `FAILED` rows, which fixes a slot skipped while generation was off never being generated when it was switched back on; `generate()` rebuilds the slot from the current recurrence and ignores a queued date that no longer falls on its weekday or month day (the stale slot after an edit used to produce a session on the old day, reproduced by an IT before the fix). Known concurrency gaps and the rest of the hardening: the SESSION-GROUP-5 ticket.
- **Review of SESSION-GROUP-5, commit 2 of 4 (2026-11-19, owner): race-free queueing.** The planner no longer fails when another planner (another thread or instance) queues the same slot: it is `NOT_SUPPORTED` and writes one slot at a time through `GroupSessionQueueWriter` (insert with the unique-key violation absorbed and logged as `queue race absorbed`, atomic revive of `FAILED`/`IGNORED` rows, `target_start` refresh, other `PENDING` slots of the recurrence ignored as `OUTDATED`/`SUPERSEDED`). No migration. `ON CONFLICT` is not usable on H2 (spiked), so the violation is caught instead.
- **Review of SESSION-GROUP-5, commit 3 of 4 (2026-11-19, owner): `FOR UPDATE SKIP LOCKED` in the generator.** `generate` and `recordFailure` row-lock the slot (native `SELECT ... FOR UPDATE SKIP LOCKED`, because Hibernate's `H2Dialect` drops the JPA skip-locked hint): two runners, on two instances or two threads of one, no longer build the same slot (the loser used to create a post and fail on the unique index), and a failure is counted once. No `PROCESSING` status, no migration.
- **Review of SESSION-GROUP-5, commit 4 of 4 (2026-11-19, owner): the generation runner is asynchronous.** `GroupSessionGenerationWorker` (one thread per instance, queue of one, discard policy) is nudged by the triggers after they plan inline, and by `GroupSessionGenerationDrainJob` every 60 seconds (the retry backoff's clock and the safety net); a save never waits for generation. Properties `app.session.generation.async` and `app.session.generation.safety-net` (default true, false in the test profile). Follow-up SESSION-GROUP-9: scale the worker with the backlog up to a limit. The client tickets 4 and 5 carry the "saved, sessions appear shortly" contract.
- **SESSION-GROUP-12 DONE (2026-11-20, session, `modules/session/docs/MVP/SESSION-GROUP-12_GROUP_SESSION_LISTS_BY_STATUS_END_TIME_AND_LEFT_GROUP.md`):** three parts from the group Sessions tab and a bug found in use. (A) `/upcoming`, `/requested`, `/history` and the history date counts show a group session only while the caller is a member of the active group (`GroupService.getActiveGroupIdsForMember`, one ids-only query per request; the participant rows are never touched, so rejoining restores the list). (B) a cancelled session always has an end time: `Session.endAtStartIfMissing()` in `cancelSession`, the automatic cancel and `RegularSessionCanceller`, V101 backfills. (C) `GET /api/sessions/group/{groupId}/today`, `/later`, `/history/dates` (30-day windows by end date, `hasMore`, `nextBefore`) and `/history?date=`, each with a required `viewerZoneId` and a repeatable `status`; the SESSION-GROUP-2 `bucket` parameter and `GroupSessionBucket` are removed (the Posts-tab shortcut moves in CLIENT-GROUP-SESSION-2; deploy server and client together). Spock session-impl 686 / group-impl 191, `SessionGroupListsIntegrationTest` 21, mutation 26/26; not run: full `:server:test`, real PostgreSQL, bootRun.
- **SESSION-GROUP-10 DONE (2026-11-19, session, `modules/session/docs/MVP/SESSION-GROUP-10_REVIEW_CORRECTIONS_AND_ENHANCEMENTS_OF_THE_GROUP_SESSION_CHAIN.md`): review corrections and enhancements of the group-session chain.** One ticket for the owner's review: the audience of a custom session and of a recurrence stored on the row (V098, V099), the generation queue hardened (`IGNORED` status with a reason and a day-rule guard, race-free planner, `FOR UPDATE SKIP LOCKED`, one asynchronous worker per instance and a 60-second safety net; V100), and SESSION-GROUP-7 (scheduled jobs lock), 8 (prune the queue) and 9 (scale the worker) filed. Decisions recorded in the ticket: `group_session_settings` stays in session, regular vs custom is `recurrence_id`, the slot's identity is the local date. Not run: PostgreSQL, two real instances, a live server, the full `:server:test`.
- **Group sessions design document (2026-11-19, session, `modules/session/docs/GROUP_SESSION_DESIGN.md`):** the one place for the topic's decisions, final data model (V094 to V100), the full API contract for the client (create, buckets, share, settings, recurrences, count), how regular sessions are generated (asynchronous: "saved, sessions appear shortly"), notifications, system post codes, error codes, the queue design, known limits (5-per-day not locked, deactivated owner, mode switch cancels all) and a map from each `CLIENT-GROUP-SESSION-n` to the contract it uses. The six client tickets point to it; 1 to 3 gained a built server-contract note.
- **GROUP-1 DONE (2026-11-19, group + group-api, `modules/social/group-impl/docs/MVP/GROUP-1_REMOVE_THE_OLD_SINGLE_RECURRENCE_RULE.md`, sixth of the group-session chain; closes B22 as superseded):** the old single weekly recurrence rule is removed (owner: replaced, not migrated). V097 **drops** `groups.recurrence_*` (5 columns) and `group_settings.auto_generate_sessions` (destructive, backup first, release notes say so); `GET/PUT /api/groups/{id}/recurrence`, `GroupRecurrenceResponse`, `GroupRecurrenceConfigResponse`, `UpdateGroupRecurrenceRequest`, four `GroupService` methods, the recurrence validation, `autoGenerateSessions` in the settings DTOs, entity fields and repository queries are gone, and group-impl no longer depends on the location module. `GROUP_RECURRENCE_LOCATION_SPORT_MISMATCH` stays (the new configuration endpoints return it). `GroupOldRecurrenceRuleRemovedIntegrationTest` (3) proves the endpoints are gone and the group endpoints work without the columns; group-impl 189, session-impl 604.
- **SESSION-GROUP-6 DONE (2026-11-19, session, `modules/session/docs/MVP/SESSION-GROUP-6_COUNT_AND_CANCEL_SCHEDULED_REGULAR_SESSIONS.md`, last server ticket of the group-session chain):** before turning generation off, switching the mode or deleting a configuration, an owner or admin can count the scheduled regular sessions (`GET /api/sessions/group/{groupId}/regular-sessions/count?scope=ALL|RECURRENCE&recurrenceId=`) and ask for them to be cancelled with the change (`cancelScheduled` on `PUT .../settings` and `DELETE .../recurrences/{id}`; `cancelledSessions` / `count` in the answers). `RegularSessionCanceller` cancels the group's `SCHEDULED`/`PREPARING` regular sessions in the change's own transaction (never an `ONGOING` or custom one), tells each session's audience and players with `session.group.cancelled` (actor excluded) and bypasses `cancelSession` so nothing is regenerated. Spock (session-impl 617), `RegularSessionCancelIntegrationTest` (9), mutation 13/13. The client side is CLIENT-GROUP-SESSION-6 (filed, not built).

### Media storage on Cloudflare R2 (designed 2026-12-14; nothing built yet)
Design: `documentation/md/MEDIA_STORAGE_DESIGN.md`. From `/feature media` (owner decisions): avatars and covers first (users and groups); presigned PUT straight to R2 then a server confirm (re-encode drops EXIF, variants written, no Lambda); two buckets (public behind `cdn.yoursport.vn`, private with signed reads); a private group's images never public; raw URLs no longer accepted on write (a `mediaId` instead); the Google avatar stays hotlinked (A36); the DNS zone moves from iNET to Cloudflare so `cdn.` can front the public bucket. Claude's proposal, not yet confirmed: all group images in the private bucket, so a public/private flip moves nothing.

- **Chain (review gate after MEDIA-1; four PRs: INFRA-33 alone, INFRA-34 + MEDIA-1, U30 + CLIENT-MEDIA-1, B35 + CLIENT-MEDIA-2):** INFRA-33 (infra, DNS to Cloudflare, `IN PROGRESS`: nameservers changed 2026-12-14 (owner's word), zone active, app records DNS only and resolving to the box, mail/Keycloak/chat work (owner's word), 7-day soak running, `infra/documentation/MVP/INFRA-33_MOVE_YOURSPORT_VN_DNS_FROM_INET_TO_CLOUDFLARE.md`) -> INFRA-34 (infra, R2 buckets, `cdn.` domain, box settings, dev MinIO) -> MEDIA-1 (new module `modules/media`: `media` table, `POST /api/media/upload-url` and `/{id}/confirm`, `MediaService` claim / release / getUrls, hourly sweep) -> U30 (user, avatar and cover from a `mediaId`) + CLIENT-MEDIA-1 (client, upload hook, user images) -> B35 (group, avatar and cover, signed reads in one batch per page) + CLIENT-MEDIA-2 (client, group images). Follow-ups filed: MEDIA-2 (malware scan, deferred), U31 (copy the Google picture into our storage). Post-impl C1 is superseded by MEDIA-1, C2 and C3 wait on it, CHAT-16 gets a delta note.
- **Statuses of a media row:** `PENDING` (URL issued) -> `READY` (checked, variants written) -> `ATTACHED` -> `RELEASED` (replaced; the sweep deletes the objects) -> `DELETED` (final). Two confirms or two claims are decided by one compare-and-set; the sweep uses `FOR UPDATE SKIP LOCKED`, 100 rows an hour, 5 attempts.
- **INFRA-34 built 2026-12-14 (infra, branch `feature/INFRA-34-r2-setup`):** dev MinIO (`minio`, `minio-init`, port 9000, no web console) in the dev compose and switched off on the box by profile `dev-only`; `MEDIA_*` lines in `server.env.example` (unread until MEDIA-1); R2 token row in `SECRETS.md`; `infra/scripts/verify-media-storage.mjs` proven by `test-media-storage-dev.sh` (13 checks, 6 mutations killed); guide section 19. The community MinIO image is gone from Docker Hub/Quay, so dev uses `bitnamilegacy/minio:2025.7.23-debian-12-r5`. The Cloudflare console steps and the real-R2 check are the owner's, not run yet.
- **MEDIA-1 built 2026-12-15 (media, branch `feature/MEDIA-1-media-module`, uncommitted; review gate before U30/B35/CLIENT-MEDIA-1):** new modules `media-api`/`media-impl`, table `media` (V131), `POST /api/media/upload-url` and `/{id}/confirm`, `MediaService.claim/release/getUrls`, WebP re-encode (thumb and full, EXIF dropped), hourly sweep with `SKIP LOCKED` (own thread), oldest-unused eviction at 10 (`MEDIA_EXPIRED` for the evicted one). Deliberate differences from the design: raw uploads always in the private bucket; a hand-written SigV4 signer for private reads so URLs repeat for an hour; the JDK HTTP client for the S3 SDK (Apache clashes with Boot 3.2's httpclient5); box change `-Dcom.luciad.imageio.webp.tmpdir=/opt/native`. Tests: 53 Spock specs, `MediaIntegrationTest` 16 (real MinIO), `MediaPostgresRaceTest` 7 (real PostgreSQL), native-lib 9/9, dev-store 13/13, 11 mutations killed. Not run: R2 itself (incl. signed content-length on a presigned PUT), arm64 WebP load, two instances. Details: `modules/media/docs/MVP/MEDIA-1_*.md`, `modules/media/CLAUDE.md`.
- **U30 built 2026-12-15 (user, branch `feature/U30-user-avatar-cover-media`):** a user's avatar and cover come from an uploaded `mediaId` (`avatarMediaId` / `coverMediaId`, `removeAvatar` / `removeCover` on `UpdateProfileRequest`; `V132` two nullable columns): claim as `USER_AVATAR` / `USER_COVER`, release of the replaced picture in the same transaction, the CDN URL stored in `avatar_url` / `cover_url` (readers and chat sync unchanged); a raw URL only when equal to the stored one (`MEDIA_RAW_URL_NOT_ALLOWED`), `MEDIA_CHANGE_CONFLICT` for an id with its remove flag; the user row is locked when a picture changes. Spock 13, IT 10 (MinIO), real-PostgreSQL race 2, 11 mutations killed. Ships with CLIENT-MEDIA-1 (the current form can still send raw URLs). Summary: `modules/user/user-impl/docs/MVP/U30_USER_AVATAR_AND_COVER_FROM_AN_UPLOADED_MEDIA_ID.md`.
- **CLIENT-MEDIA-1 built 2026-12-15 (client, branch `feature/CLIENT-MEDIA-1-image-upload-hook`, uncommitted, stacked on U30):** the avatar and cover are uploads. Shared `useImageUpload` (resize, presigned PUT with progress, confirm, silent recovery from `MEDIA_EXPIRED` / `MEDIA_NOT_FOUND` / `MEDIA_NOT_UPLOADED` / `MEDIA_BUSY`), `ImageUploadField`, and `ImageCropDialog` (a frame moved over a still picture, a zoom slider; avatar square, cover 3:1, a dashed avatar guide on the cover crop; hand-built geometry in `cropFrame.ts`, `react-easy-crop` was tried and dropped because it moves the picture). Edit profile sends `avatarMediaId` / `coverMediaId` / `removeAvatar` / `removeCover`; a save refused with `MEDIA_NOT_FOUND` re-uploads the kept bytes and saves once more. Owner-driven layout changes in the same ticket: profile header (3:1 cover, 120 px avatar, name + handle on one line, bio under it), friends page (one card like the group page, rail on the shared `--side-rail-width` 120 to 150 px, viewport-high card, compact avatar-only profile when short, Online and Offline merged into Friends, Achievements removed, action on the sports line). Proven: scoped Vitest, typecheck, lint, the profile-journey e2e in real Chromium (crop frame, zoom, drag, upload, save). Not proven: touch drag, real R2 CORS from a browser, the full Vitest and e2e runs, the baselines (BASELINE-UPDATE-6 lists 18). Release coupling: ships with the server release carrying MEDIA-1 and U30.
- **B35 built 2026-12-15 (group, branch `feature/B35-group-avatar-cover-media`, uncommitted; stacked on the CLIENT-MEDIA-1 docs):** a group's avatar and cover are uploaded pictures: V133 `groups.avatar_media_id` / `cover_media_id`; dedicated `PUT /api/groups/{groupId}/avatar|cover` (`{mediaId}`) and `DELETE`, owner or admin, group row locked, explicit active check, then `claim` (purposes `GROUP_AVATAR` / `GROUP_COVER`), previous one released; every group picture is in the private bucket and every group response returns a signed URL resolved in one batch per page (`GroupPictures`), legacy `avatar_url` string as fallback; create takes no picture, a raw `avatarUrl` / `coverUrl` is `MEDIA_RAW_URL_NOT_ALLOWED` unless it equals the stored legacy string; no new error codes. Tests: 14 Spock cases, `GroupPictureIntegrationTest` (15, MinIO), `GroupPicturePostgresRaceTest` (2, real PostgreSQL); 21 mutations all killed. Ticket `modules/social/group-impl/docs/MVP/B35_GROUP_AVATAR_AND_COVER_FROM_AN_UPLOADED_MEDIA_ID.md`. CLIENT-MEDIA-2 text updated to the dedicated endpoints. Not proven: real R2/CDN, two real instances.
- **CLIENT-MEDIA-2 built 2026-12-16 (client, branch `feature/CLIENT-MEDIA-2-group-avatar-and-cover-upload`, uncommitted; stacked on the SESSION-104 branch):** a group's avatar and cover are uploads. Settings > General > Pictures (owner/admin, each upload applied at once with `PUT /groups/{id}/avatar|cover`, Remove with `DELETE`) and the create form (ids held, applied after the group exists; a failed apply keeps the group and toasts to retry from Settings). The shared `ImageUploadField` / crop dialog / `useImageUpload` are reused (`GroupPictureFields`); `avatarUrl` / `coverUrl` removed from the group update payloads; an expired signed picture link is refetched once (`useGroupImageRefresh`, wired into the banner, the suggested-group card and the discovery list, which now shows the avatar); upload sizes 256 / 1200 for profile and group; the group header takes the profile layout (3:1 cover, 120 px avatar). en/vi, I18N-4 census row, `CLIENT.md` note, baselines listed in BASELINE-UPDATE-6. Scoped Vitest green, 62 scoped e2e green (4 new in `group-pictures`); not run: full suites, visual regression, mutation checks, real R2. Details: `client/docs/MVP/CLIENT-MEDIA-2_*.md`.
- **Release box 0.4.0, server 0.8.0, client 0.7.0 DONE (2026-12-16, PR #547, deployed the same day, owner's word):** the media-on-R2 chain (MEDIA-1, U30, B35, MEDIA-3, CLIENT-MEDIA-1, CLIENT-MEDIA-2) plus SESSION-104 and the box's link-preview crawler route (INFRA-31). The first `box-image` run failed on a Maven Central `429` while building the Keycloak extensions JAR in Docker and passed on re-run. The first real upload failed with a browser CORS error that was a trailing space in `MEDIA_PRIVATE_BUCKET` in the Vault secret; fixed there, uploads work. Guide section 19 and its history table updated. Not done: a server-side trim or start-up check for whitespace in the `MEDIA_*` values (offered, not filed).
- **MEDIA-3 built 2026-12-15 (media, branch `feature/MEDIA-3-image-variant-sizes`):** stored picture sizes shrink: `avatarFull` 512 to 256 and `coverFull` 1600 to 1200 (THUMB 96 / 480 unchanged), one set for profile and group images; only the two defaults in `MediaProperties.Variants` changed (nothing overrides them), specs and `MediaIntegrationTest` updated, 4 mutations killed. Older pictures keep their old copy until replaced. The client's own resize constants (512 / 1600) are changed by CLIENT-MEDIA-2 (ticket text updated). Ticket `modules/media/docs/MVP/MEDIA-3_SMALLER_IMAGE_VARIANTS_AVATAR_256_COVER_1200.md`.
- **MEDIA-1 production fix 2026-12-21 (box, branch `fix/media-native-tmpfs-owner`):** every avatar/picture confirm on the box returned a 500 (`UnsatisfiedLinkError: WebP.getInfo`). Cause: the server's `/opt/native` tmpfs was mounted root-owned, `mode=755` (owner's pasted `docker exec` output), the server runs as uid 10001, so the WebP loader could not create its `.lck` file ("Permission denied", "No native library found"); the flags named no owner or mode and relied on Docker's default, which is world-writable on the development computer (Docker 29.5.3) but was not on the box (29.9.2). Why the default differs is not proven (neither the 29.9.2 behaviour nor the November version was tested). Fix: `sportconnect-deploy.sh` mounts it `uid=10001,gid=10001,mode=0700`; `test-server-native-lib.sh` gains 7a (owner, mode, writable) and 7b (the box's root-owned 755 state must fail, reproducing the bug); 11 of 11 pass. No server image change. Not run on the box: needs the box release, `sportconnect-setup`, `sportconnect-deploy --recreate=server`. Guide section 16 step 4 and its history row, `BOX.md` Unreleased, `modules/media/CLAUDE.md`.
- **Legacy time zone names fixed 2026-12-21 (session, branch `fix/sql-time-zone-names`):** a viewer whose browser reports `Asia/Saigon` got a 500 from the group history dates (`time zone "Asia/Saigon" not recognized`): Java accepts 120 legacy names the Debian 13 PostgreSQL does not list. Chosen with the owner: server-side, not the image (the `infra/postgis` Dockerfile no longer builds, PGDG dropped PostGIS 3.6 packages). `SqlZoneResolver` maps a zone to a listed zone with equal `ZoneRules`, else one that agrees from 2000 on (CI's older JDK tz data made `CST6CDT` and three more match nothing exactly; no alias table), applied to the three queries that take a zone name (group history dates, my history dates, Discover counts); a fixed offset such as `+07:00` was also read backwards by PostgreSQL and is now mapped; no match is a 400. Proof: 7 Spock cases, a real-PostgreSQL test of all 604 JDK zone ids and of the real `@Query`, one real-service test per call site (all three call sites mutation-checked), and `TimeZoneQueryCensusTest` so a new zone query cannot skip the resolver. Not proven: the browser report itself. Dev and tests use the same Debian 13 image, so dev had the bug too. Design: `modules/session/docs/SQL_TIME_ZONE_NAMES_DESIGN.md`.
- **SESSION-104 built 2026-12-15 (session, branch `feature/SESSION-104-member-in-out-group-session`):** an owner or admin of a group puts an active member IN or OUT of a SCHEDULED or PREPARING group session: `PUT /api/sessions/{sessionId}/participants/{userId}` with `{action: IN|OUT}`, API only (no client ticket). It is the member's own join or leave on their behalf (same event naming the member, same system comment; IN has no approval or capacity check and 409s when already joined, OUT 409s when not joined and keeps the 15-minute rule), and the session row is locked so two calls run one after the other. Three new 409 codes, no migration. 30 Spock cases, a 19-case integration test, a 3-case real-PostgreSQL race test, 13 of 13 mutations killed. The member put in or out gets no notification of their own (candidates in `NOTIFICATION_USE_CASES.md`). Ticket `modules/session/docs/MVP/SESSION-104_OWNER_OR_ADMIN_PUTS_A_GROUP_MEMBER_IN_OR_OUT_OF_A_SESSION.md`.
- **Not provable in the repo:** real R2 behaviour, the browser CORS preflight, the Cloudflare cache and the DNS move (checked on the box, recorded as the owner's word or a pasted output); the two-thread race and `SKIP LOCKED` need real PostgreSQL (named "not run" if the IT setup cannot).

### Partner Finding System (designed, not implemented)
- `partner_requests` table: sport, skill level, location, preferred dates/times, status
- `partner_matches` table: match score (0–100), accept/decline workflow
- `partner_ratings` table: skill/punctuality/sportsmanship ratings
- Matching algorithm: skill + location proximity + availability overlap
- Key endpoints: `POST /api/partner-requests`, `GET /api/partner-requests/matches`, `POST /api/partner-requests/{id}/accept`, `POST /api/partner-ratings`

### Facility Booking System (designed, not implemented)
- `vendors`, `facilities`, `facility_sports` (many-to-many), `operating_hours`, `bookings` tables
- ACID booking transactions (no double-booking)
- `booking_tokens` table: cryptographic QR codes, immutable transfer history
- QR verification endpoint for vendors
- Booking transfer marketplace
- Full vendor dashboard API

### Payment Integration (designed, not implemented)
- Stripe Connect (platform aggregator)
- 10% platform commission deducted before vendor payout
- Escrow for equipment marketplace
- Weekly automated vendor payouts, refund processing

### Equipment Marketplace (designed, not implemented)
- Equipment listings (buy/sell/rent)
- Offer/negotiation workflow
- Escrow-backed transactions
- Seller ratings and reviews

### Real-Time Chat (backend live-verified + regression-tested; client foundation landed 2026-07-27)
- **Status:** the vendor-based (PubNub) plan was archived 2026-07-26 (user decision) to
  `documentation/md/archive/chat/`; the replacement is a **self-hosted Go + Postgres service**
  (`services/chat/`, the first non-Java-module/non-client service in this repo) — see
  `services/chat/CLAUDE.md` and `services/chat/docs/SYNC_DESIGN.md`. Backend: live-verified
  end to end (real Redis Stream sync, real HTTP/WebSocket API) and now has automated regression
  coverage (CHAT-5 repository/cache integration tests, CHAT-6 WebSocket broadcast + sync resilience
  tests, both `DONE`), plus its own CI pipeline (`chat-ci.yml`). Client: CHAT-7 (`DONE`) landed the
  API client + `useGroupChatData`/`useDirectChatData` data hooks. CHAT-8 (`DONE`) wired
  `GroupChatTab.tsx` to `useGroupChatData` for real (split into a thin container + a presentational
  `GroupChatTabView`, plus older-history pagination) — group chat is real and live now, not a mock.
  CHAT-9 (`DONE`) gave `FriendChatPanel.tsx` the same treatment for 1:1 DMs
  (`useDirectChatData`/`FriendChatPanelView`) — both chat surfaces are now real and live, neither is
  a mock anymore. CHAT-13 (`DONE`) added editing (replace-in-place + `edited_at`) and soft-deleting
  (`deleted_at`, content scrubbed server-side) messages, sender-only, no time window — every
  WebSocket broadcast now wraps in a `{type, message}` envelope
  (`MESSAGE_CREATED`/`MESSAGE_EDITED`/`MESSAGE_DELETED`) to support it. Also reversed both surfaces'
  message alignment (own left, others' right) and added a circular avatar for other group members'
  messages (group chat only), per user request. CHAT-15 (`DONE`) added typing indicators (in-memory
  WebSocket relay, no persistence, client-driven 5s debounce). CHAT-10 (`DONE`, picked up ahead of
  CHAT-16 — see that entry above) gave both chat surfaces real e2e coverage (`group-chat.spec.ts`/
  `direct-chat.spec.ts`) against a new MSW backend (`e2e/mocks/handlers/chat.ts`) and resolved the
  WebSocket-vs-MSW gap via a fake in-page `WebSocket`. Full remaining breakdown (attachments,
  hardening, QA): `services/chat/docs/BACKLOG_MVP.md`.
- History: originally scoped as self-hosted WebSocket/Spring STOMP (dependency still sits unused in
  `server/build.gradle`), superseded 2026-07-22 by a PubNub-based plan
  (`documentation/md/archive/chat/CHAT_SERVICE_INTEGRATION.md`, scoped as CHAT-1..4 + DM-1/DM-2),
  archived in turn 2026-07-26 in favor of the Go service above.

### Group Advanced Features (not implemented)
- System posts (auto-generated for admin actions)
- Group search and discovery UI
- Member invitation flow
- Post approval workflow for private groups
- Notifications for join request status changes
- Group analytics dashboard

### Frontend Pages (not yet created)
- Email verification page (`/verify-email?token=xxx`)
- Forgot password + reset password pages
- User profile page (click-through from avatar)
- Group detail / member list / admin panel UI
- Partner finding UI
- Facility search and booking UI
- Vendor dashboard UI
- Notifications UI

### Phase 4–5 (Future) — Mobile App
- React Native app, targeting 60–70% code sharing
- QR code scanner for booking verification
- Push notifications (Firebase — see §2.7's confirmed decision and the notification vision doc's
  hybrid-delivery note for why this is a separate concern from the web client's STOMP delivery)
- Camera integration for game photos/videos

### Long-Term
- Video upload and shorts (TikTok-style)
- AI-powered recommendations (Python microservice, collaborative filtering)
- Elasticsearch for full-text search
- Group challenges and leaderboards
- Events and tournaments
- Coaching marketplace
- Optional blockchain/NFT booking verification (post-MVP if demand exists)

---

## 6. Key Technical Constraints & Notes

| Topic | Detail |
|---|---|
| Java version | 21 (toolchain enforced in root `build.gradle`) |
| Spring Boot | 3.2.0 |
| JWT | JJWT 0.12.x — API differs from 0.11.x (use `Jwts.parser().verifyWith()`) |
| Geospatial | PostGIS `geography(Point, 4326)`, JTS `Point`. Use `GeometryFactory(new PrecisionModel(), 4326)`. Coordinate order: longitude=X, latitude=Y |
| DB migrations | Liquibase only (`ddl-auto: validate`). Never use `create`/`update`. Register new files in `db.changelog-master.xml` |
| Testing | Spock 2.3 (Groovy 4.0) only. Files in `src/test/groovy/`. `useJUnitPlatform()` required in build.gradle |
| SecurityConfig | Lives in `auth-impl`, not `server`. Roles are prefixed `ROLE_` in Spring Security context |
| Frontend API calls | Always use `client/src/utils/api.js` (single axios instance with interceptor). Never import `axios` directly |
| Token storage | `localStorage` (`accessToken`, `refreshToken`). Note: design docs recommended httpOnly cookies for refresh tokens; current impl uses localStorage |
| CORS | Allowed origins: `http://localhost:3000`, `http://localhost:5173` |
| Duplicate migration filenames | Several V007–V010 filenames exist with different suffixes — only files listed in `db.changelog-master.xml` are applied |
| Swagger | Available at `http://localhost:8080/swagger-ui.html` (dev) |
| STOMP relay dev host port | `infra/docker-compose.dev.yml` publishes RabbitMQ's STOMP port as `8613:61613` (host `8613`, not the STOMP-standard `61613`); `application-dev.yml` sets `app.stomp-relay.port: 8613`. Reason: on Windows, Hyper-V/WSL *dynamic* port reservations (range `49152–65535`, shift on reboot) can grab `61613` so Docker silently fails to bind the host side — `docker ps` still prints the requested mapping, which is the misleading part. A host port below 49152 makes the conflict structurally impossible. Container-internal port and the `application.yml`/prod default stay `61613`; CI unaffected (Linux). Recreating the container, the STOMP plugin, and the `:::61613` IPv6 bind are all red herrings — see `server/README.md` Troubleshooting |
- **A35 DONE (2026-10-18, auth, `modules/auth/docs/MVP/A35_EMAIL_NORMALIZED_UNIQUENESS_AND_BROKER_LOOKUP.md`):** one Gmail mailbox, one account. Provider JAR: `EmailRules` (lowercase; Gmail and googlemail also without dots and `+tag`; other domains lowercase only), admin-only `email_normalized` attribute kept by a listener, `sc-unique-email-normalized` validator (skipped in the broker review step), and a first-broker-login step that finds an existing account by the key and routes it to Keycloak's existing-account confirmation (never a silent link). Realm via `realm-email-normalized.mjs` + realm file, backfill of 9 dev users; 72 extension specs, live check 20/20 with a stub OIDC provider, phone check still 18/18. Gates A29 (Google; leave the provider's first-broker-login flow unset). Postponed by the owner: Facebook + Zalo (A34).
- **U24 DONE (2026-10-19, user, `modules/user/user-impl/docs/MVP/U24_SELF_DEACTIVATION_AND_PASSWORD_CHANGE_FOR_KEYCLOAK_USERS.md`):** the local password is dropped (`V083` removes `users.password_hash`). Self-deactivation and password change confirm with exactly one proof: the current password, which the backend asks Keycloak to check through the new backend-only client `sportconnect-credentials` (password grant with discarded tokens; 5 wrong passwords in 15 minutes stop the calls), or a 6-digit code emailed for 15 minutes (60 s resend wait, 5 tries, bound to deactivate or change-password). The new password is set through the Keycloak admin API (service account with `manage-users`). New `POST /api/users/me/confirmation-code`, 8 error codes, `TooManyRequestsException` (429). `:server:test` 639, `verify-credentials-client.mjs` on dev and a fresh realm import, `keycloak-e2e` 11/11; the dialogs' UI is client ACCOUNT-6 (rewritten with the contract).
- **A36 DONE (2026-10-19, auth, `modules/auth/docs/MVP/A36_GOOGLE_AVATAR_ON_FIRST_SIGN_IN.md`):** the first Google sign-in gives an account with no avatar the Google picture (hotlinked; a new account or a link to an existing one). Keycloak: `picture` user attribute, a FORCE-synced mapper on `google` and an access-token mapper (`realm-google-picture.mjs`, `apply-realm-google-picture.sh`, realm file). Backend: `V082` `users.google_avatar_checked_at` (null = Google sign-in not seen yet), `UserService.applyGoogleAvatarOnce` under the row lock (flag set whatever the outcome, fill only when empty and https on `googleusercontent.com`, 500 characters, `user.profile_updated` to chat), called from `/callback` after re-activation, errors swallowed. Spock + 6 IT cases, `:server:test` 617, `verify-google-picture.mjs` 15/15, `keycloak-e2e` 11/11; client untouched.
- **U26 DONE (2026-10-21, user, `modules/user/user-impl/docs/MVP/U26_CHANGE_EMAIL.md`):** the account email can be changed in two steps, each needing a proof: the caller (current password, or a `CHANGE_EMAIL` code mailed to the current address) and the new mailbox (`POST /api/users/me/email-change-code` checks the address by the A35 rule, in the `users` table and in Keycloak, then mails a 6-digit code bound to that exact address to it; 60 s lock, 10 a day), then `PUT /api/users/me/email` moves Keycloak and the copy to the new address as verified, recomputes the A35 key, moves the username when it was the old email, removes the Google link and a Google avatar (an own avatar stays), and drops every pending code. Needs the realm's `editUsernameAllowed` (new `apply-realm-edit-username.sh`, mirrored in the realm file; INFRA-14 carries it). Spock for both services and the Keycloak calls, `ChangeEmailIntegrationTest` (29 cases), the Keycloak-extensions and the backend `EmailRulesSpec` read one shared table of examples, full `:server:test` 676 passed, and the live check `infra/scripts/verify-email-change.mjs` against the real backend, Keycloak, Postgres, Redis and Mailpit passed; 34 deliberate breakages of the ticket's behaviours were each caught by a test (one needed a stronger test first). Not tested: a real Google sign-in after the unlink. The UI is client ACCOUNT-7 (now unblocked).
- **A33 DONE (2026-10-20, auth, `modules/auth/docs/MVP/A33_EMAIL_VERIFICATION_AS_AN_OPTIONAL_STEP.md`):** email verification became an optional step, not a gate (owner decision at pickup; the phone half moved to A37, V1). No `verifyEmail` change (it stays false); a new Google account starts verified through a provider mapper in the extensions JAR (`apply-realm-google-email-verified.sh`), and the flag is Keycloak's built-in `emailVerified`. Backend: `POST /api/users/me/email-verification` asks Keycloak for its themed mail (one per 60 s, 12 hour link, `KeycloakCredentialService.sendVerificationEmail`), or sends nothing and syncs the copy when Keycloak already has it verified; `users.is_email_verified` now follows the token at every sign-in and refresh (only ever turned on). Extension: when the emailed link proves a Google sign-in to an existing account that was never verified, its password is removed, its sessions end and it is verified (closes the squatting gap: registration does not prove the mailbox); a verified account keeps its password, and a password proof of the account verifies it when Google vouches for the mailbox. The link email and both pages warn about it, en and vi. Tests: Spock on all four modules, `EmailVerificationIntegrationTest` and two callback ITs, live checks `verify-google-provider.mjs` (extended) and `verify-email-verification.mjs`, a walk through the real backend. Client ACCOUNT-7 filed for the account-settings row; auth-theme baselines (two new stories) were created by AUTH-19 (2026-10-22).
- **A29 DONE (2026-10-19, auth, `modules/auth/docs/MVP/A29_SOCIAL_PROVIDERS_GOOGLE_FACEBOOK_ZALO.md`):** Google sign-in through Keycloak's built-in provider. `realm-google-provider.mjs` + `apply-realm-google-provider.sh` (client id/secret from env or the git-ignored `client_secret_*.json`; `trustEmail: false`, realm first-broker-login binding, link-email lifetime 30 min), disabled placeholder `google` in the realm file. A match with an existing account (any spelling of the same Gmail) shows ONE page, "this email already has an account", with Use my password (default) or Verify by email, never a silent link: custom step `sc-link-existing-account` in the extensions JAR (`realm-link-existing-account.mjs`), email-sent page with a 60 s resend and Back to log in (email pre-filled). en/vi pages and link email, 5 stories; live check 35/35 (stub OIDC), `keycloak-e2e` 11/11, theme a11y gate 21/21. Real Google sign-in run by the owner. The emailed link finishes the login in a new tab, so the client now keeps the PKCE pair in `localStorage` per `state` for 35 minutes (it was per-tab `sessionStorage`). Setup: `modules/auth/docs/GOOGLE_OAUTH_CLIENT_SETUP.md`.
- **ACCOUNT-6 DONE (2026-10-19, client, `client/docs/MVP/ACCOUNT-6_PASSWORD_CONFIRM_DIALOGS_FOR_KEYCLOAK_USERS.md`):** the deactivate and change-password dialogs confirm with a radio choice of the current password (Keycloak checks it) or a code emailed to the account: Send code, a visible resend countdown, a 6-digit input; a wrong password offers the code, a password lock (429) moves the user to the code, a phone-only account has the email method disabled; 8 new error codes and a 429 category in en and vi; `e2e` 23/23 on the account specs; six dialog baselines changed and were applied by AUTH-19 (2026-10-22). Unblocks nothing further in the chain; the next ticket there is auth A33 (verified email).
- **ACCOUNT-7 DONE (2026-10-21, client, `client/docs/MVP/ACCOUNT-7_VERIFY_EMAIL_FROM_ACCOUNT_SETTINGS.md`):** the email row of Account Settings (address, Verified / Not verified yet with a verification-mail link and countdown) and a stacked change-email dialog on backend U26: the caller's proof, the new address with Verify (code mailed to it, countdown that outlives an address edit), the 6-digit code, Update email ("Add email" for a phone-only account); `useEmailChangeCode`, `useChangeEmail` (re-reads the profile and patches `authStore` through the new `patchUser`), `useEmailVerification`. Refusals: a taken address clears the new-address code and closes the code step, Re-send empties the proof, other refusals keep the inputs, and one shared 503 "try again later" line (`SERVICE_UNAVAILABLE` reworded) now serves the change-email, change-password and deactivate dialogs. Backend touch: `errorParams.purpose` on `VERIFICATION_CODE_*`. 28-case client mutation check (3 survivors fixed), full `:server:test` green, e2e `account-change-email.spec.ts` (17); `auth-journey` flaked in the full runs (see the ticket). Accepted for now (owner): refused addresses are not counted against the 10-a-day new-address allowance, so the 409 can still be used to probe addresses. The `account-settings-default` baselines stay identical (the shot never reaches the email row); AUTH-19 added an email-row state and its three baselines (2026-10-22).
- **AUTH-17 DONE (2026-10-21, client, `client/docs/MVP/AUTH-17_REPLACE_WATERMARKED_EARTH_IMAGE.md`):** the watermarked `earth.png` (a Vecteezy stock preview with a baked-in checkerboard) is replaced by an original globe from Claude Design, built from public-domain Natural Earth 1:50m land polygons (source in the ticket), 640 x 640 RGBA with a transparent sea so the container's sphere shading shows through; person circles 32 px and group circles 44 px (centres kept), the globe centred on the hub; design-reference files updated. `CommunityIllustration` +5 tests and `earthAsset.test.ts`, 9-breakage mutation check all killed, full `e2e` 189 passed (one parallel-load flake). Observation left to the owner: the coral bike and purple barbell icons sit on dark continents. The `auth-theme-*` baselines (81 in the end) were created by AUTH-19.
- **AUTH-19 DONE (2026-10-22, client, `client/docs/MVP/AUTH-19_UPDATE_BASELINES_FOR_THE_KEYCLOAK_AND_SOCIAL_LOGIN_TOPIC.md`):** one pass for the visual baselines of the whole Keycloak and social-login topic: the `update-baselines` artifact was classified by SHA-256 and exactly 90 files applied (81 new `auth-theme-*`, 3 new `account-settings-email-*`, the 6 changed ACCOUNT-6 dialogs), the other 153 byte-identical. The expectation had two gaps, found at the first artifact and fixed in the specs before the dispatch that counted: `account-settings-default-*` never reaches the email row (new `email row` state, ACCOUNT-7's baselines), and `post-modal-empty-*` drew a browser focus ring since AUTH-14's redirect sign-in (the spec blurs, clicks, and guards `:focus-visible`; held on Linux at all three widths). The count was 81, not 60. The `visual-regression` job has not run against the new baselines yet. Follow-up in the same ticket, done: the `link-account` theme stories show `jordan@example.com` instead of a personal address (their 21 baselines applied from a fourth dispatch, the other 222 byte-identical), and the register Tab test that had failed since A27 is fixed.
- **A37 DONE (2026-11-09, auth, `modules/auth/docs/MVP/A37_ROLES_FROM_KEYCLOAK_TOKEN.md`):** roles come from the Keycloak access token (`realm_access.roles`, only USER and ADMIN) instead of our `user_roles` table. `JwtAuthenticationFilter` builds the authorities with `TokenRoles` after the database gate has checked `isActive` (a deactivated user is still refused, even with an ADMIN token); the session, refresh and `/me` responses return the token roles; the Redis entry is just the active flag (the old form is still read for 60 s); provisioning attaches no role. Realm: `realm-roles.mjs` (api and file), `apply-realm-roles.sh` (also gives USER to local users that lack it) and `verify-realm-roles.mjs`; Keycloak 26.4 imports the default role only when it is both a `roles.realm` entry with its members and a `defaultRole` pointer (found and tested). The tables stay until U27. Server, auth, user and notification tests green (697 server tests); `test-realm-roles-dev.sh` 31 passed; mutation checked. Production rollout order (box `0.1.4` and INFRA-25 first, ADMIN granted, then the server) is in `documentation/release-notes/SERVER.md`; not run in production. **In production since 2026-11-09 (server `0.2.0`, with U27; box `0.2.0` ran the realm roles step, INFRA-25, DONE):** ADMIN opens `/admin`, a plain user is redirected, ADMIN without USER gets 403 (owner's word); the old server ignored the roles, so the same account still worked before the deploy.
- **U27 DONE (2026-11-09, user, `modules/user/user-impl/docs/MVP/U27_DROP_ROLES_AND_USER_ROLES_TABLES.md`):** `V084` drops the `roles` and `user_roles` tables; `Role`, `RoleRepository`, `User.roles` and `UserService.getUserRoles` are removed. It ships in the same server release as A37 (owner's decision), so rolling back needs the pre-deploy dump named in `SERVER.md`; the guide's section 16 records the exception. Migration tested on a throwaway PostGIS (`infra/scripts/test-drop-roles-tables.sh`, 10 checks, mutation-checked); `:server:test` has the same 6 `SessionEventsConsumerIntegrationTest` failures as `master`. Not run on the box. **Deployed 2026-11-09 with A37:** `Rows affected: 1`, the server started, both tables gone (owner's pasted outputs).
- **SESSION-46 DONE (2026-11-11, session, `modules/session/docs/MVP/SESSION-46_SESSION_SLOTS_MOOD_FEE_NOTE_AND_PREPARING_EDIT_SCHEDULE.md`):** sessions gain `maleSlots`/`femaleSlots` (informational, `male + female <= capacity - initialSlot`, 400 `SESSION_GENDER_SLOTS_EXCEED_OPEN`), `gameMood` (1-10, required on create, default 5), `feeNote` and an optional title (migrations `V085`-`V087`). `PREPARING` is now a real draft: a session starts `PREPARING` unless location, fee **and** duration are set; every field but sport and group is editable while `PREPARING`; `PUT` on any other status is 409 `SESSION_NOT_PREPARING`; the automatic flip is gone and the host leaves the draft with the new `POST /api/sessions/{id}/schedule` (400 `SESSION_NOT_READY` lists what is missing). A start-only edit moves the end with it. `SessionServiceImplSpec` 252 module tests green, mutation-checked (7 rules); new `SessionPreparingLifecycleIntegrationTest`, updated error-code and attributes ITs. Server and client must ship together (CLIENT-SESSION-34); release notes in `SERVER.md` § Unreleased. Discover filters for the new fields are SESSION-47.
- **CLIENT-SESSION-34 DONE (2026-11-11, client, `client/docs/MVP/CLIENT-SESSION-34_SESSION_FORM_SECTIONS_SLOTS_MOOD_EDIT_AND_READINESS.md`):** the create form is five collapsible sections (Overview, When, Where, Who, Cost) plus the sport's Session detail; end time follows duration (one-minute pickers), "Who can join" (Anyone / By gender, male and female slots), game mood slider (1-10, 5 default, green to red tokens), fee note, optional title and duration, description removed; auto approve and Create ask for confirmation ("Are you ready?"). The detail modal shows the same sections, collapsed with a `field: value` summary; a Preparing session shows a banner to everyone and the host edits per section (Edit, Save, Discard in the header) and leaves the draft with "Mark it scheduled" (`POST /schedule`), whose confirmation opens by itself when the last missing field is saved. Cards show the mood and the gender split. UI draft: `client/design-reference/design-reference-session-form.html`. Filed SESSION-48 (remove description server side). Follow-ups already filed: CLIENT-SESSION-35, GRP-12.
- **SESSION-49 DONE (2026-11-11, session, `modules/session/docs/MVP/SESSION-49_NULL_SESSION_TITLE_BREAKS_NOTIFICATION_LIST.md`):** the notification list 500'd when a referenced session had no title (`Collectors.toMap` on a null); the title is required again (`V088` backfills `Session #<id>` and sets `NOT NULL`, `SESSION_TITLE_REQUIRED` on create/update, group-generated sessions titled after the group in the owner's language via a new batch `UserService.findPreferredLanguageCodes`), the client pre-fills it from the first name, `getSessionTitlesByIds` stays null-safe. Follow-ups: auth A38, client ACCOUNT-8.
- **CLIENT-NOTIF-6 DONE (2026-11-12, client, `client/docs/MVP/CLIENT-NOTIF-6_LIVE_SOCKET_RECONNECTS_WITH_A_STALE_TOKEN.md`):** the live notification socket sent the token it had at mount, so its automatic reconnects were refused with an expired token (and the chat socket reconnected with a stale store token it never refreshed); both now read the store on every connect and, after a refused connection, refresh once through one shared `refreshSession()` (same in-flight call as the REST 401 handler), stopping on a definite 4xx and retrying with backoff on a 5xx or no response; a failed refresh clears the session only if the store still holds the token it started from, so concurrent refreshes cannot sign the user out; 90 Vitest and 11 scoped e2e green.
- **CLIENT-SESSION-37 DONE (2026-11-12, client, `client/docs/MVP/CLIENT-SESSION-37_SESSION_DETAIL_READ_ONLY_MODE.md`):** the session detail modal has a read-only mode for everyone who cannot edit (not the host, or not `PREPARING`): one collapsed "Session information" section (flat `field: value` summary, one row per field when opened) and a collapsed "Players" section (`Players: <avatars>`), on the same bordered card and border flick as the other modes; a system cancel reads "Auto-cancelled on <time>" with client copy for the reason instead of "Cancelled by unknown"; the session status is drawn in upper case on the card and in the modal header; the static `collapsible={false}` branch of `SessionFormSection` is gone. 375 Vitest in the session components and 5 requirement mutations killed; scoped e2e green (three timing failures under parallel load passed on rerun).
- **C13 slice 1 of 7 DONE (2026-12-03, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`):** every `LocalDateTime` the API writes is now a UTC instant (`...Z`), through one Jackson customizer (`JacksonTimeConfig`), so a post made just now no longer shows 7 hours old in UTC+7; no migration, columns unchanged. First browser test outside UTC (`timestamps-time-zone.spec.ts`), a Vitest contract case, and an integration test that also proves the Redis comment-preview cache reads entries written before and after. Slices 2 to 7 (the real `timestamptz` + `Instant` change per domain, existing rows converted as UTC) follow; the ticket stays IN PROGRESS.
- **C13 slice 2 of 7 DONE (2026-12-03, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`; full `./gradlew build` passed, full `e2e` 276 of 277 with the one failure a pre-existing flake filed as client HF-27):** posts and comments are real instants: migration `V117` turns 14 columns of 9 tables into `timestamptz` (existing rows read as UTC), entities and DTOs to `Instant`, `broadcastEndTime` on a request needs a zone, the comment preview cache moves to `post:{id}:comments:preview:v2`. Proven on a copy of the dev database on real PostgreSQL, with the previous code also running against the migrated copy (no reverse migration needed for a rollback). Slices 3 to 7 follow.
- **C13 slice 3 of 7 DONE (2026-12-03, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`):** notification times are real instants: migration `V118` turns `notifications.created_at`, `notifications.updated_at` and `processed_messages.processed_at` into `timestamptz` (existing rows read as UTC), the two entities and `NotificationResponse` to `Instant`. Proven on a copy of the dev database on real PostgreSQL. Slices 4 to 7 follow.
- **C13 slice 4 of 7 DONE (2026-12-03, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`):** session times are real instants: migration `V119` turns 16 columns of 7 tables (`sessions`, `session_participants`, the group-session queue, recurrences and settings, and both outbox tables, which share one `common` base class) into `timestamptz` (existing rows read as UTC); five entities, three DTOs, `OutboxEvent` and `OutboxRelay` to `Instant`. Proven on a copy of the dev database on real PostgreSQL. A `group-settings` e2e flake found on the way is filed as client HF-28. Slices 5 to 7 follow.
- **C13 slice 5 of 7 DONE (2026-12-03, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`):** group times are real instants: migration `V120` turns 14 columns of 8 group tables into `timestamptz` (existing rows read as UTC); eight entities, eight DTOs and `GroupServiceImpl` to `Instant`. Proven on a copy of the dev database on real PostgreSQL. Slices 6 and 7 follow.
- **C13 slice 6 of 7 DONE (2026-12-03, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`):** user times are real instants: migration `V121` turns 16 columns of 7 user tables (including the entity-less `social_accounts`, `user_sessions` and `user_blocks`) into `timestamptz` (existing rows read as UTC); four entities, three DTOs and `UserServiceImpl` to `Instant`. Proven on a copy of the dev database on real PostgreSQL. Slice 7 follows.
- **C13 slice 7 of 7 DONE and C13 CLOSED (2026-12-04, common, `modules/common/docs/MVP/C13_TIMESTAMPS_AS_INSTANT_WITH_TIMEZONE_ACROSS_THE_API.md`):** the last 8 columns of 5 tables (`V122`: sports, facility types, sport profiles, locations) are `timestamptz`; `ApiResponse.timestamp`, the health endpoint and the record filter are `Instant`; the slice 1 stop-gap serializer is removed; the security entry point's own mapper writes the envelope's `timestamp` as an ISO string (it was a JSON array); and `NoLocalDateTimeInTheApiTest` fails if a `LocalDateTime` field returns to an entity or an API DTO. Proven on a copy of the dev database on real PostgreSQL: `V117` to `V122` applied in order, 71 columns identical value by value, none left zone-less. Full `./gradlew build` passed (1,227 server integration tests), full Vitest 4,348, full `e2e` 273 of 277 (the 4 failures pass alone, filed as client HF-29). Across the seven slices: a post, comment, notification, session or group time is shown as the moment it is in any viewer zone, and every application time is stored as an instant.
- **B26 DONE (2026-12-04, group, `modules/social/group-impl/docs/MVP/B26_SUGGESTED_PUBLIC_GROUPS_WITH_THEIR_NEWEST_BROADCAST.md`; full `./gradlew build` green, 1,240 tests):** `GET /api/groups/suggested?keyword=&sportIds=&countryId=&regionId=&page=&size=` is the one endpoint for the Groups page's "Groups you may want to join" and the Join Group dialog's search: public, active, not-full groups the caller is not in (no pending request or `pending_user` invitation, also when searching by name), each with the text of its newest active broadcast (no author, time, description or creator); the place is filtered in the SQL, the narrower wins and is never widened (`regionId`, else `countryId`; the client sends the user's own, the server never defaults it); groups with a broadcast first (newest broadcast first, then newest group first) over **every** eligible group, no cap by group age; post-api gains `getActiveBroadcastCreatedAt` (light, chunked) and `getActiveBroadcastContents` (page only), both guarded by `GroupService.getPublicActiveGroupIds`; `GET /api/posts/{id}`, the group feed and the comments stay members-only. `GET /api/groups/public` is now unused (removal filed as B27). Feeds `CLIENT-GROUP-DISCOVERY-1`.
- **CLIENT-GROUP-DISCOVERY-1 DONE (2026-12-04, client, `client/docs/MVP/CLIENT-GROUP-DISCOVERY-1_SUGGESTED_GROUPS_IN_ALL_GROUPS.md`; Groups unit folder 78 files / 886 tests passed, full `e2e` 287 passed with 1 cold-start flake that passes alone; the final-behaviour mutation check was not run):** the Groups page's All groups state ends with a centered hint "Groups you may want to join" and 10 suggested cards at a time (name, "country - region", member count with Ask to join on one line, the broadcast text only; the sport pill and the user's own region, else country, never widened; Load more; hidden when empty), and the Join Group dialog is rebuilt on the same endpoint: as wide as the post dialog, opens on the suggestions, name search, one filter row (a Sport dropdown of every active sport, Country, Region prefilled from the profile). **Ask to join** first opens the add-sport window (no profile) or the reactivate window (deactivated profile) and sends the request when that succeeds. en and vi. Baselines `groups-discovery-*` recorded in `BASELINE-UPDATE-1`.
- **BASELINE-UPDATE-1 DONE (2026-12-04, client, `client/docs/MVP/BASELINE-UPDATE-1_VISUAL_BASELINES_FOR_THIS_RELEASE.md`):** the release's visual baselines regenerated (196 changed, 21 new, 47 identical); six visual specs adjusted (four could not finish their steps, three states drew the real date); the `client-visual` diff run passed (owner's word). BASELINE-UPDATE-2 filed.
- **Release server 0.3.0 and client 0.2.0 deployed (2026-12-05, `documentation/md/RELEASE_AND_DEPLOYMENT_PLAN_SERVER_0.3.0_CLIENT_0.2.0.md`):** PR #492, promoted and deployed; chat and the box unchanged. `release-notes.sh` false failures on large blocks fixed on the way (PR #491).
- **Planned: group members who did not join can be named in games (2026-12-05, `modules/session/docs/MVP/SESSION-94_GROUP_MEMBERS_WHO_DID_NOT_JOIN_CAN_BE_NAMED_IN_GAMES.md`):** plan approved by the owner, filed as SESSION-94 (server) then CLIENT-SESSION-75 (client). SESSION-94 and CLIENT-SESSION-75 built 2026-12-05 (not merged, not released).
- **Session status jobs run more often (2026-12-05, SESSION-95):** start every minute, close and auto-cancel every 5 minutes; not merged, not released.
- **C11 + FEED-14 DONE (2026-12-06, post-impl `modules/social/post-impl/docs/MVP/C11_MIGRATE_POST_IDS_TO_SNOWFLAKE_IDS.md`, client `client/docs/MVP/FEED-14_POST_IDS_ARE_STRINGS.md`):** posts get Snowflake ids (`common/id/SnowflakeIds`, `@SnowflakeId`), every response writes a post id as a JSON string, the client treats post ids as strings; one release for both; first step of the feed chain (next: B8 + FEED-15); not committed yet.
- **B8 + FEED-15 DONE (2026-12-06, `modules/social/post-impl/docs/MVP/B8_HOME_FEED_BY_CREATION_ORDER_WITH_A_NEWEST_AND_OLDER_CURSOR.md`, `client/docs/MVP/FEED-15_HOME_FEED_LOADS_BY_A_NEWEST_AND_OLDER_CURSOR.md`):** the home feed is ordered by creation (post id) and loaded by a `topId`/`bottomId` cursor with an optional `sportId`; a friend's private post no longer shows; the client keeps one feed per sport. Server and client release together; not committed yet.
- **B9 DONE (2026-12-06, server only, `modules/social/post-impl/docs/MVP/B9_PUBLIC_POSTS_AIMED_AT_A_COUNTRY_OR_REGION.md`):** a public sport-tagged post can be aimed at a country or region (`posts.target_country_id`/`target_region_id`, V123 with a partial index shown by the benchmark to matter for empty communities), a post that names a sport needs the author's active profile (`POST_SPORT_PROFILE_REQUIRED`), and `GET /api/posts/feed` takes `countryId`/`regionId` for the community source. Review gate: waiting for the owner before FEED-13 / FEED-16.
- **FEED-13 + FEED-16 DONE (2026-12-06, client, `client/docs/MVP/FEED-13_POSTS_WITH_NO_SPORT_AND_THE_SPORT_PILL.md`, `client/docs/MVP/FEED-16_AIM_A_POST_AT_A_COMMUNITY_AND_CHOOSE_THE_COMMUNITY_FEED.md`):** the post box's Tag sport and Location are chips (sport icon and name, "{country}-{region}", red cross to clear, options on click), defaulting from the Home pill and the profile; the Home feed has the same location chip and asks for that community's posts; the group post box loses both buttons. One release with B9.
- **A20 DONE (2026-12-06, `modules/social/post-impl/docs/MVP/A20_HOME_FEED_QUERY_PLAN_CHECK_AND_INDEX.md`):** the B8 feed queries measured on PostgreSQL at 500,000 posts (heavy, medium and light readers, baseline and both candidate indexes): all under 2 ms, the indexes change nothing, so none was added and `idx_posts_feed` stays (the hashtag feed reads it). Re-runnable with `infra/scripts/bench-home-feed-plan.sh`.
- **B10 + FEED-17 DONE (2026-12-07, `modules/social/post-impl/docs/MVP/B10_GROUP_POSTS_AND_PROFILE_POSTS_BY_A_NEWEST_AND_OLDER_CURSOR.md`, `client/docs/MVP/FEED-17_GROUP_POSTS_AND_PROFILE_POSTS_LOAD_BY_A_NEWEST_AND_OLDER_CURSOR.md`):** a group's posts (`GET /api/posts/group/{groupId}`) and the caller's own posts (`GET /api/posts/mine`) load by the same newest/older id cursor as the Home feed (`topId`, `bottomId`, `size`; no `page`), through one shared `loadCursorPage` that the B8 feed now uses too; the client hooks `useGroupFeed` and `useMyPosts` send the markers on load more. The access rules are unchanged (member-only groups, `USER_FEED`-only `/mine`); the profile sport pill still filters on the client. The ticket text had named a `/user/{userId}` endpoint that does not exist; corrected to `/mine`. Not committed, not released; server and client ship together (breaking: the old client sends `page`).

- **B7 + NTF-9 + SESSION-96 + CLIENT-NOTIF-8 DONE (2026-12-07, `modules/social/post-impl/docs/MVP/B7_NOTIFICATION_OUTBOX_WIRING.md`, `modules/notification/docs/MVP/NTF-9_POST_EVENTS_CONSUMER_AND_LIKE_AGGREGATION.md`, `modules/session/docs/MVP/SESSION-96_NOTIFY_ON_A_SESSION_LIKE_AND_A_SESSION_COMMENT_LIKE.md`, `client/docs/MVP/CLIENT-NOTIF-8_NOTIFICATION_TEXT_FOR_POST_AND_SESSION_LIKES_AND_COMMENTS.md`):** a like, a comment, a reply and a comment like on a post now notify the person concerned, and a like on a session or on a session comment notifies its creator or author. post-impl writes `post_outbox_events` (V124) in the action's own transaction (`post.like.created/removed`, `post.comment.created`, `post.comment.replied`, `post.comment_like.created/removed`; silent for one's own action, `GROUP_SYSTEM` posts and the session bypass methods) and `PostOutboxRelayJob` publishes them; notification-impl binds `notification.events.post` (`post.*.*`), resolves the thread audience at consume time, skips deactivated recipients with one batch lookup, and aggregates likes on one row per target for good (V125 unique partial index; insert-if-absent, row lock, reopen when read, an unlike counts down without moving the row and the last one deletes it). session-impl writes the four session like events, and `CommentService.likeSessionComment`/`unlikeSessionComment` now return the comment author. The client shows en/vi text for the six new types (likes count with `actorCount`). Proven with Spock, H2 ITs through MockMvc and real RabbitMQ, and a PostgreSQL test of the two-likes-at-once guard (mutation-checked); the relay publish and two real instances are not run. Not committed, not released; server and client ship together, and the delivered outbox rows are never deleted (common C17).
- **CLIENT-NOTIF-9 DONE (2026-12-07, `client/docs/MVP/CLIENT-NOTIF-9_OPEN_THE_POST_FROM_A_POST_NOTIFICATION.md`):** clicking a post notification in the bell (`entityType: 'POST'`) closes the bell, marks it read and goes to `/posts/<id>` (the FEED-12 deep-link route; the Snowflake id stays a string). `useNotificationBellData` gained a third callback `onViewPost`, wired in `AppShell`. Unit test (id unchanged, mutation-checked) and a Playwright journey; 18 scoped e2e passed, the full `e2e` project runs in `client-ci`. No baseline change. Not committed, not released.
- **CLIENT-BRAND-1 DONE (2026-12-07, `client/docs/MVP/CLIENT-BRAND-1_RENAME_SPORTHUB_TO_YOURSPORT.md`):** the app is YourSport on screen (TopBar, login pages, tab title, en/vi strings, Keycloak login theme, README and CLAUDE.md). A Santa hat sits on the app-header name from 1 December to 6 January (`BrandWordmark`; plain name is the base and rollback, `VITE_BRAND_DECORATION=off` forces it); the header name is 1.5x, the login page keeps its size and shows no hat. New earth favicon, and the tab icon follows the active sport on Home and Groups (`useActiveSportFavicon`, the sport's own `iconUrl`). Emails stay SportConnect until INFRA-29 and A39. 292 e2e passed in the full run, affected specs re-run on the final code; 10 mutants killed; baselines recorded in BASELINE-UPDATE-2. Not run: Safari, the Keycloak theme build. Not committed, not released.
- **CLIENT-MOBILE-SUPPORT-2 DONE (2026-12-07, `client/docs/MVP/CLIENT-MOBILE-SUPPORT-2_MOBILE_TOPBAR_SPORT_SWITCHER_FRIENDS_LAYOUT_AND_SAFARI_ZOOM.md`):** below 768px the sport pill row (Home, Groups, Profile, Matches) is an icon-only dropdown beside the app name in the TopBar (`SportDropdown`, portalled into a slot `AppShell` owns; each page keeps its own active sport), the Friends page is one searchable picker (`FriendPicker` around the unchanged rail) with Achievements and the right-rail cards hidden and the chat composer at the bottom of the screen, and `maximum-scale=1` stops the Safari input zoom (pinch-zoom off for everyone, owner's choice). Client only. New component tests, stories and a 375px e2e; 8 mutants killed; two older specs that clicked the pill at narrow widths were updated; baselines recorded in BASELINE-UPDATE-2. Not run: real iOS Safari and keyboard, the full e2e project (CI). Not committed, not released.
- **CLIENT-MOBILE-SUPPORT-3 DONE (2026-12-16, `client/docs/MVP/CLIENT-MOBILE-SUPPORT-3_SMALL_SCREEN_HEADERS_TAB_ROWS_AND_PROFILE_IN_THE_ACCOUNT_MENU.md`):** below 768px the TopBar and main nav are pinned, the profile and group headers have a 80px avatar with the info under it and an icon-only Edit profile, the group pills and both tab rows are one scrolling line with the selected one in sight, and the group Chat tab drops the right rail and the Next session shortcut and fills the `dvh` height; every viewport gets a Profile item in the Account menu. 375px baselines go to BASELINE-UPDATE-7.
- **A38 DONE (2026-12-16, `modules/auth/docs/MVP/A38_REQUIRE_FIRST_NAME_AT_REGISTRATION.md`):** the first name is required in the Keycloak realm user profile for the `user` role (register page, "Update Account Information", account console; the admin API is not bound): `infra/scripts/realm-first-name-required.mjs` (dev API + realm file), `infra/oracle/scripts/set-realm-first-name-required.sh` through `apply-realm-production.sh` (**not run on the box yet**), live check `verify-first-name-required.mjs` (14 checks, 6 failed before the change). An existing account with no first name is stopped once at its next sign-in (`VERIFY_PROFILE`); `provisionExternalUser` unchanged; phone-only out of scope. Pairs with client ACCOUNT-8.
- **U32 + ACCOUNT-8 DONE (2026-12-16, `modules/user/user-impl/docs/MVP/U32_REJECT_AN_EMPTY_FIRST_NAME_ON_PROFILE_UPDATE.md`, `client/docs/MVP/ACCOUNT-8_REQUIRE_FIRST_NAME_IN_ACCOUNT_SETTINGS.md`):** `PUT /api/users/{id}/profile` refuses a sent-but-blank `firstName` with `400 FIRST_NAME_REQUIRED` (absent = unchanged); Account settings refuses it on Save with an inline error, marks the field required and caps it at 100 characters; en/vi copy; full `:server:test` green; 6 `account-settings` baselines recorded in BASELINE-UPDATE-7.
- **U33 DONE (2026-12-16, `modules/user/user-impl/docs/MVP/U33_TRIM_NAME_USERNAME_AND_PHONE_ON_PROFILE_UPDATE.md`):** `PUT /api/users/{id}/profile` stores the first name, last name and username trimmed; a username under 3 characters once trimmed is `400 VALIDATION_FAILED`; no backfill; Keycloak-side trimming is A41's.
- **U34 DONE (2026-12-16, `modules/user/user-impl/docs/MVP/U34_REFUSE_A_PHONE_THAT_DOES_NOT_PARSE_ON_PROFILE_UPDATE.md`):** `PUT /api/users/{id}/profile` refuses a changed unparseable phone with `400 INVALID_PHONE_NUMBER` (nothing saved); a legacy stored `INVALID` phone re-sent unchanged passes; MSW mirror and e2e updated; Keycloak side is A41.
- **A41 DONE (2026-12-16, `modules/auth/docs/MVP/A41_REFUSE_A_PHONE_THAT_DOES_NOT_PARSE_AT_REGISTRATION.md`):** new Keycloak validator `sc-valid-phone` refuses a phone that does not parse (register page, update-profile, admin API); the unique check skips it; verified live against a throwaway Keycloak; box steps (JAR, restart, `apply-realm-phone-rules.sh`, pre-release count) not run.
- **A42 DONE (2026-12-16, `modules/auth/docs/MVP/A42_REGISTRATION_USERNAME_ALWAYS_FROM_THE_IDENTIFIER_AND_RETRY_AFTER_A_REFUSAL.md`):** the Keycloak registration action always derives the username from the email, else the phone (a retry used to post back the old email and fail `username_in_use`, so a phone-only retry just reloaded the page); the register button is no longer blocked by a server error mark after a refusal; unit, live check (`verify-phone-rules.mjs` 4b) and redirect e2e (17 passed); box: the A41 JAR step covers it.
- **U35 DONE (2026-12-16, `modules/user/user-impl/docs/MVP/U35_CLEAR_THE_COUNTRY_ON_PROFILE_UPDATE.md`):** `PUT /api/users/{id}/profile` takes `clearCountry: true` to clear the country, region and location (`400 COUNTRY_CHANGE_CONFLICT` with a country, region or location); Account settings sends it when the country is emptied (Save enables, no false leave prompt, the complete-profile prompt is skipped for the session); Spock, integration and Vitest tests (mutation-checked), account-settings e2e; full e2e and wide Vitest not run yet.
- **U36 DONE (2026-12-21, `modules/user/user-impl/docs/MVP/U36_RELATIONSHIP_LOOKUP_FOR_ANOTHER_USER.md`):** `GET /api/users/{userId}/relationship` returns the caller's friendship status with a user plus the pending `requestId` (point lookups, self and a deactivated target `NONE`, unknown target 404), for the FRIEND-4 user info card; 9 new Spock cases, `UserRelationshipIntegrationTest` (10), 6 mutations killed.
- **FRIEND-4 DONE (2026-12-21, client, `client/docs/MVP/FRIEND-4_USER_INFO_CARD_ON_EVERY_USER_NAME.md`):** every user name (post and comment authors, @mention chips, session rosters, records and scoreboards, group members, leaderboards, statistics) is a `UserName` button that opens a user info card at the pointer on a click, the keyboard or a 1 s mouse hover (centered below `md`); one card at a time, scroll closes it; actions from U36's relationship (Add friend, Cancel request, Accept / Decline, Chat to `/friends`). Plain text when signed out, so public pages are unchanged. Known delta: a deactivated user's card still offers Add friend. Vitest 4424 pass in the touched folders, new e2e `user-info-card.spec.ts`; FRIEND-5 (notification actor names) filed.
- **BASELINE-UPDATE-2 DONE (2026-12-08, client, `client/docs/MVP/BASELINE-UPDATE-2_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md`):** the release's visual baselines regenerated by CI (144 changed, 120 identical; 143 net); the visual specs work at 375px with the sport dropdown, every dialog is centered below 768px, and the multi-date focus-ring race is fixed; the `client-visual` diff run on `master` is green (owner's word). BASELINE-UPDATE-3 filed.
- **B11 DONE (2026-12-08, post-impl, `modules/social/post-impl/docs/MVP/B11_PUBLIC_READ_OF_A_POST_AND_ITS_COMMENTS.md`):** a signed-out visitor can read a public post and its comments (`GET /api/posts/{postId}` and `.../comments`, exactly those two numeric paths in `SecurityConfig`): only a public `USER_FEED` post, no exact coordinates, a signed-out caller gets the newest 10 comments only (no later page), a signed-in caller's page size is at most 50; `PostGate` unchanged. Spock 53 + 129 and ITs 27 + 11 passed (9 new cases), three mutations killed; full suite not run. Owner's review of the public surface is open before SESSION-97 and the client work.
- **SESSION-97 DONE (2026-12-08, session, `modules/session/docs/MVP/SESSION-97_PUBLIC_READ_OF_A_STANDALONE_SESSION_AND_THE_REGION_AND_COUNTRY_BOARDS.md`):** a signed-out visitor can read a public standalone session, its player list, and the region and country leaderboards (four numeric-id GET paths in `SecurityConfig`); `SessionDetailGate` lets a null viewer see only a public session (`isPublic`, any type); `me` and `callerParticipation` are empty for them; thread, records, group and season boards and every write stay authenticated. Spock gate spec and ITs passed (6 new cases), three mutations killed; full suite not run. Owner review of the public surface (with B11) is open before B12 and the client work.
- **B12 DONE (2026-12-08, post-impl, `modules/social/post-impl/docs/MVP/B12_SHARE_PREVIEW_PAGE_FOR_A_POST.md`):** `GET /api/share/posts/{postId}` (public, one numeric path in `SecurityConfig`) returns the link-preview HTML for crawlers: a public post gets its author's name and the first 200 characters, everything else (unknown, deleted, friends-only, private, group, session) the identical generic YourSport card, always `200`; the image is `/earth.png` (no media is persisted), all text escaped. New setting `PUBLIC_BASE_URL` (required in production, no default); shared shape in `common/share`. Spock 9 and ITs 5 (+ 11 re-run) passed, two mutations killed; full suite not run; real crawlers not tested. Brand image: CLIENT-SHARE-3.
- **SESSION-98 DONE (2026-12-08, session, `modules/session/docs/MVP/SESSION-98_SHARE_PREVIEW_PAGES_FOR_A_SESSION_AND_THE_BOARDS.md`):** link-preview pages for a shared session and a region or country board (`GET /api/share/sessions/{id}`, `/api/share/leaderboards/{regions|countries}/{id}?sportId=`, public numeric paths): the card of a public standalone session (title, sport, local time, place, free spots) or of a board with its top 3 names; anything not public is B12's identical generic card (`SharePreviewHtml.genericCard`); the services call the stranger's own reads with no caller, so no rule is repeated. Image `/earth.png`. Spock 5, ITs +4 passed, two mutations killed; full suite not run; real crawlers not tested.
- **INFRA-31 DONE (2026-12-08, infra, `infra/documentation/MVP/INFRA-31_CADDY_CRAWLER_ROUTE_FOR_SHARE_PREVIEWS.md`):** the production Caddyfile sends preview crawlers (Facebook/Messenger, WhatsApp, Telegram, Slack, Discord, Twitter, LinkedIn, Skype, a guessed Zalo pattern) asking for `/posts/<id>`, `/sessions/<id>` or `/leaderboards/regions|countries/<id>?sportId=` to `/api/share{uri}` on the server; people and search bots still get the client. `infra/scripts/test-caddy-share-route.sh` (real `caddy:2-alpine`, 18 cases, three mutations killed); `BOX.md`, the production guide section and history row (box steps not run yet). Needs B12/SESSION-98 on the server and `PUBLIC_BASE_URL`; Zalo's agent unverified.
- **INFRA-32 filed (2026-12-14, infra, `infra/documentation/MVP/INFRA-32_FREEZE_MERGES_TO_MASTER_DURING_A_RELEASE.md`):** freeze merges to `master` between cutting a release and merging it, because the release PR skips CI and the release image is built from `master`, so the last CI run on `master` is the source of trust; pull-request builds stay unblocked. Owner decision, to be built later.
- **BASELINE-UPDATE-3 DONE (2026-12-09, client, `client/docs/MVP/BASELINE-UPDATE-3_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md`):** the release's visual baselines regenerated by CI: 24 of 264 changed (the Copy link icon on post cards, in the post window and in the board window), 238 identical; `session-detail-preparing` differed by 1px and was not applied; the `seedAuthenticatedSession` helper now signs in before opening a shared link; the diff run is green and merged (owner's word). BASELINE-UPDATE-4 filed.
- **CLIENT-SHARE-1 DONE (2026-12-08, client, `client/docs/MVP/CLIENT-SHARE-1_PUBLIC_VIEW_OF_A_SHARED_POST_SESSION_AND_BOARD.md`):** a shared post, session or region/country board link opens without signing in: `SharedItemRoute` (public shell for a stranger, `AppShell` with the item over Home when signed in), read-only windows fed only by the public reads, every action behind one "Login required" dialog (`useAuthGate`, **Got it** goes to `/login` and back to the link), a neutral not-available page for 403/404, en/vi `share` namespace. Vitest and Playwright added/rewritten, two mutations killed; full e2e left to CI; baselines for the new states listed in BASELINE-UPDATE-3.
- **CLIENT-SHARE-2 DONE (2026-12-08, client, `client/docs/MVP/CLIENT-SHARE-2_COPY_LINK_AND_OPEN_APP_LINKS_IN_THE_APP.md`):** Copy link on the post card, the post window, the board window and in the session Share button, which is now a menu (Share with friends or Share with crew by session kind, Copy link); the system share sheet on touch devices, the clipboard with a toast elsewhere; our own post, session and board links typed in posts, comments and chat messages open in the app through the router. Vitest +15, Playwright `copy-link.spec.ts` (4) and `session-share.spec.ts` adapted; origin-check mutation killed; share sheet untested on a real phone; baselines listed in BASELINE-UPDATE-3.
- **B28 DONE (2026-12-09, group + post + client, `modules/social/group-impl/docs/MVP/B28_SHOW_GROUP_SYSTEM_POSTS_IN_THE_GROUP_FEED.md`):** the server stamps the group's sport on `GROUP_POST`, `GROUP_BROADCAST` and `GROUP_SYSTEM` posts (`GroupService.getGroupSportId`; V126 corrects existing rows) and ignores a sent `sportId`, so a group's system posts show in its Posts tab under a sport pill; the client stops sending the group's sport and mirrors `GROUP_SYSTEM`. Spock + `GroupPostSportIntegrationTest`, three mutations killed; e2e and baselines not run.
- **SESSION-100 DONE (2026-12-09, session + post, `modules/session/docs/MVP/SESSION-100_ANNOUNCE_A_PUBLIC_SESSION_WITH_A_REGION_AND_SPORT_SYSTEM_POST.md`):** a standalone public session that becomes `SCHEDULED` is announced by a `SESSION_ANNOUNCEMENT` post (aimed at the location's region, else the host's, and the session's sport; V127 adds `posts.source_session_id` with a unique key and the new type), made after commit by an `@Async` handler that re-checks the rule and swallows every failure (no outbox, no retry, owner's choice); the Home feed's community branch returns it; it cannot be created, edited or deleted through the posts API. Spock, `SessionAnnouncementIntegrationTest` (a race of eight threads gives one post), three mutations killed; the client card is CLIENT-SESSION-78.
- **CLIENT-SESSION-78 DONE (2026-12-10, client, `client/docs/MVP/CLIENT-SESSION-78_RENDER_THE_SESSION_ANNOUNCEMENT_POST_IN_THE_HOME_FEED.md`):** the Home feed renders a `SESSION_ANNOUNCEMENT` post as `SessionAnnouncementCard` (PostCard layout, no options, like or comment, copy-link kept, title only, en/vi) and a click opens the session detail; Home only (`Feed.onOpenSession`). Vitest, one Playwright flow, six mutations killed; the card details are CLIENT-SESSION-80 with the server batch read SESSION-102.
- **CLIENT-SESSION-79 DONE (2026-12-10, client, `client/docs/MVP/CLIENT-SESSION-79_SESSION_DIALOG_ENHANCEMENTS_COLLECTOR.md`):** the session detail dialog collector, 13 items, client only: runs of system comments collapse ("... (+N)", any scroll collapses), a Result row's actions are in a three-dot menu (centred players block), the collapsed ONGOING scoreboard lists only players with a counted game, no scoreboard in a SCHEDULED session, composer scroll to the middle, 80vh and 10% wider (768 to 1280 px) session and post modals, a header location line, Information open by default unless JOINED, a proposal dialog as wide as the record dialog, replies as one block with merged same-person replies, no disabled Edit item. Row menu on the dialog-friendly popover (a Radix dropdown fought the dialogs' focus). New flake filed as HF-30.
- **BASELINE-UPDATE-4 DONE (2026-12-10, client, `client/docs/MVP/BASELINE-UPDATE-4_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md`):** the release's visual baselines regenerated by CI: 39 of 264 changed (session detail x24, session results x6, post modal x9, all from CLIENT-SESSION-79), 225 identical; the `app-session-results` spec no longer waits for a summary a joined viewer no longer sees; the diff run is green (owner's word). BASELINE-UPDATE-5 filed.
- **BASELINE-UPDATE-5 DONE (2026-12-14, client, `client/docs/MVP/BASELINE-UPDATE-5_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md`):** the group-fund release's visual baselines regenerated by CI: 28 of 264 changed (the Fund tab and the collapsed "Group fund" Settings section on 8 group surfaces x 3 widths = 24; the session detail modal's `approval-queue` 375 and `preparing` x 3 = 4), the other 236 byte-identical, each artifact checked by SHA-256 against the predicted set (a first artifact held 3 unpredicted session-detail differences that were left unapplied, then explained and fixed in the spec). Spec fixes: hidden season dates pinned to a fixed text, the `preparing` body waits for the participants and scrolls to the top, and the owner's Fund tab is no longer asserted absent (`group-fund.spec.ts` race). The run without the box and CI are green (owner's word). BASELINE-UPDATE-6 filed.
- **BASELINE-UPDATE-6 DONE (2026-12-16, client, `client/docs/MVP/BASELINE-UPDATE-6_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md`):** the media release's visual baselines regenerated by CI: 52 of 264 changed, the other 212 byte-identical, each artifact checked by SHA-256 against the predicted set. 42 were predicted (the profile header and edit dialog from CLIENT-MEDIA-1 = 18; the group banner on 8 group surfaces and the Pictures block in Settings from CLIENT-MEDIA-2 = 24); 10 were not (`account-settings-default` and `-email`, `sport-status-confirm-deactivate` and `-reactivate`, `profile-place-board`, 2 or 3 widths each): no source change behind them, likely CI runner drift, applied on the owner's decision and listed apart in the commit. The local dry run found that the `app-profile` edit-modal spec waited for the removed Avatar URL field (it could never finish, so CI would have uploaded no artifact); fixed. The run without the box and the merge are done (owner's word, PR #545). BASELINE-UPDATE-7 filed.
- **NTF-7 DONE (2026-12-10, notification, `modules/notification/docs/MVP/NTF-7_FLAKY_SESSION_EVENTS_CONSUMER_IT.md`):** the like-order case of `SessionEventsConsumerIntegrationTest` (third CI flake, on the server 0.6.0 release PR: `actorIds` came back `[A, B]`) now publishes the second like after the first is stored, so it no longer depends on delivery order; test only, 5 runs green; the earlier dedup-race and timeout hypotheses were not reproduced, the cause of the first failed attempt is unknown.
- **CLIENT-SESSION-81 DONE (2026-12-10, client, `client/docs/MVP/CLIENT-SESSION-81_GROUP_SESSION_DETAIL_AFTER_A_TOKEN_REFRESH_AND_ADD_COMMAND_WITHOUT_AT_AND_MANY_GAMES.md`):** production bugs and record-command enhancements, client only. A group session detail opened as the token expired no longer stays on "You don't have access" (an expired token is renewed before a request leaves, and a failed session or players read is read again when a new token is held). `:add`/`:upd` open the players list for the word after the command without `@`, `:add` takes several games in one message (Shift+Enter or `;`, the list resets per game, invalid games dropped silently, one change-set of at most 50), and a word that matches nobody shows a "Not found" row (en/vi). Baselines: none expected (BASELINE-UPDATE-5).
- **B29 DONE (2026-12-10, group, `modules/social/group-impl/docs/MVP/B29_GROUP_FUND_SETTINGS_AND_DATA_MODEL_SUMMARY.md`):** the group fund's foundation, server only. V128 adds `group_funds` and `group_fund_tasks`; `GET /api/groups/{id}/fund` (state), `PUT` (on/off, owner or admin; the first enable names a Treasurer and an opening balance) and `PUT /fund/treasurer` (owner or admin, the old Treasurer's `OPEN` and `DONE` tasks move in the same transaction); `leaveMember` and `removeMember` refuse the Treasurer and a member with an open task (`GROUP_FUND_*`, 409). The Treasurer change and the guard share a lock on the member's row. Spock 26 + 4, `GroupFundIntegrationTest` 20 including a two-thread race, four mutations killed, V128 checked on PostgreSQL in a rolled-back transaction, `:server:test` 1,360 green; PostgreSQL's own lock and two instances not run. Review gate before B30; client work CLIENT-GROUP-FUND-1 to 3.
- **B30 DONE (2026-12-11, group, `modules/social/group-impl/docs/MVP/B30_GROUP_FUND_TASKS_SUMMARY.md`):** the group fund's money flow, server only, no migration. `POST /inflows` (Treasurer, one task per assignee, the Treasurer may be one), `/outflows` (any member, assignee is the Treasurer), `/expenses` (direct, verified at once), `POST /tasks/{id}/{done|decline|verify|reject|cancel|remind}`, `PUT /tasks/{id}` (author edit: amount and message only while `OPEN`, deadline any time, no reset; owner 2026-12-11), `GET /tasks?as=` and `GET /history`. Every transition is one compare-and-set native update (SQL constants on `GroupFundTaskRepository`), a verify moves the stored balance by an atomic `balance = balance + delta` in the same transaction, a task is visible only to its author and assignee. Tests: `GroupFundTaskRulesSpec`, `GroupFundTaskIntegrationTest` (26, three two-thread races), `GroupFundTaskPostgresRaceTest` (5, real PostgreSQL running the exact SQL), mutation-checked.
- **B31 DONE (2026-12-11, group + notification, `modules/social/group-impl/docs/MVP/B31_GROUP_FUND_NOTIFICATIONS_AND_THE_GROUP_OUTBOX_SUMMARY.md`):** the group fund tells the other person at every step, server only. V129 `group_outbox_events` (the group outbox, B21 reuses it), `GroupOutboxWriter` writing in the caller's transaction, `GroupOutboxRelayJob` (10 s, 50 rows), eight keys `group.fund.task.{assigned,done,declined,verified,rejected,cancelled,reminded,transferred}` (an edit tells nobody; instead the amount and the message freeze once the task is not `OPEN`, `GROUP_FUND_TASK_EDIT_NOT_ALLOWED`), and a consumer in notification-impl (queue `notification.events.group`, one notification row per group and type, deactivated recipients skipped, dedup by message id). A Treasurer change now also moves `DECLINED` tasks and tells the new Treasurer. Tests: `GroupFundTaskOutboxIntegrationTest` (5), `GroupEventsConsumerIntegrationTest` (2, real RabbitMQ), `GroupFundIntegrationTest` (21), three Spock specs, mutation-checked (the outbox, the consumer and the edit rule).
- **B21 DONE (2026-12-11, group + notification, `modules/social/group-impl/docs/MVP/B21_NOTIFICATION_OUTBOX_WIRING_SUMMARY.md`):** the join request and invitation flow tells the people involved, server only, on B31's group outbox (no migration, no new table). Eight keys `group.join_request.{created,approved,rejected}` and `group.invitation.{created,pending_approval,accepted,declined,declined_by_owner}` (the last two beyond the original six): a new request and a member's invitation waiting for approval go to the owner and every admin, a decision to the requester, a sent invitation to the invitee, an answer to every inviter (the invitee's reason rides as the message); the four auto-accept paths tell the requester too; cancels, a repeated co-invite and the actor's own action tell nobody. `GroupMembershipEventPublisher` holds the recipient rules; `notification.events.group` gets two more bindings; notification rows on a GROUP carry the group name as `entityTitle` (`GroupService.getGroupNamesByIds`, one batch call). Tests: `GroupMembershipOutboxIntegrationTest` (15), `GroupEventsConsumerIntegrationTest` (+4, real RabbitMQ), Spock specs; 11 of 11 mutations killed. Client: CLIENT-GROUP-NOTIF-1 filed.
- **B29/B31 follow-up (2026-12-11, group + notification, found at the CLIENT-GROUP-FUND-1 review):** the new Treasurer is told when made Treasurer (`group.fund.treasurer.assigned`: first enable, or a change that moved no task) and the fund's switch and Treasurer change post `GROUP_FUND_ON/OFF/TREASURER_CHANGED` in the group; client en/vi texts for the three post codes added with CLIENT-GROUP-FUND-1; notification text added to CLIENT-GROUP-FUND-3.
- **CLIENT-GROUP-FUND-1 DONE (2026-12-11, client, `client/docs/MVP/CLIENT-GROUP-FUND-1_FUND_TAB_AND_SETTINGS_SECTION.md`):** the group Fund tab (every member while the fund is on, owner or admin while off) and the Settings "Group fund" section (switch with a confirmation, a Treasurer dropdown with typed search, opening balance with a "₫" suffix, Change Treasurer). en/vi, client 10/10 and server 6/6 mutations killed, `group-fund.spec.ts`, 24 baseline images in BASELINE-UPDATE-5. Next in the chain: CLIENT-GROUP-FUND-2.
- **CLIENT-GROUP-FUND-2 DONE (2026-12-12, client + group B30 follow-up, `client/docs/MVP/CLIENT-GROUP-FUND-2_FUND_TASKS_HISTORY_AND_DIALOGS.md`):** the Fund tab's history dialog (money in `+` green, out `-` red, by day), the Treasurer's Create InFlow and Record expense, a member's contribution and request, "Your tasks" and "Your requests" with the other person's last response, a green check and a red cross with confirmations, and the waiting note. Server rules changed first (V130): cancel and amount edit only before the assignee answers, a declined task the author accepts ends CANCELLED, the new CONTRIBUTION kind, a Treasurer's own task done is done + verified. en/vi, client 15/15 and server 14/14 mutations killed, Vitest 474 files, full e2e 312/312. Next in the chain: CLIENT-GROUP-FUND-3.
- **CLIENT-GROUP-FUND-3 DONE (2026-12-13, client, `client/docs/MVP/CLIENT-GROUP-FUND-3_FUND_NOTIFICATIONS_AND_LEAVE_REMOVE_ERRORS.md`):** nine `group.fund.*` notification types read "{group} - …" (bold group, fixed sentence, no actor or amount), en/vi; a click opens the group's Fund tab (sport from the user's groups list, new `useOpenGroupFromNotification`); the leave dialog shows the two Treasurer refusals, the removal code has copy and no consumer. No server change. 15/15 mutations killed, Vitest 475 files, full e2e 313/314 (the one failure is the known flake HF-30, 12/12 alone). Next in the chain: CLIENT-GROUP-NOTIF-1, CLIENT-GROUP-FUND-4, B32 + CLIENT-GROUP-FUND-5.
- **Group third-party API key PLANNED (2026-12-13, group + auth + session + client, `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`):** a third party reads one group's fund summary, statistics and leaderboard with a per-group secret key (no Keycloak change: Keycloak has no non-expiring static key). One SHA-256-hashed key per group in `group_api_keys` (V131), managed by an ADMIN (create, rotate, label, revoke, raw key shown once), checked by an `/api/external/**` filter chain; read-only, no rate limit, a deactivated owner does not stop it. Tickets B33 (review gate after it), A40, B34, SESSION-103, CLIENT-ADMIN-GROUP-KEY-1; nothing built yet.
- **B36 DONE (2026-12-17, group, `modules/social/group-impl/docs/MVP/B36_OPTIONAL_REASON_WHEN_DECLINING_A_JOIN_REQUEST_SUMMARY.md`):** `PUT /api/groups/join-requests/{id}/decline` takes an optional `{ reason }` (body optional, max 500, trimmed, blank is none), sent as the `message` of the `group.join_request.rejected` notification (an approval carries none, nothing stored on the request). Spock 225 + 8, ITs 39 + 18 + 8, 5 of 5 mutants killed; client halves CLIENT-GROUP-NOTIF-1 (text) and CLIENT-GROUP-NOTIF-2 (dialog) filed.
- **CLIENT-GROUP-NOTIF-2 DONE (2026-12-17, client, `client/docs/MVP/CLIENT-GROUP-NOTIF-2_ASK_FOR_AN_OPTIONAL_REASON_WHEN_DECLINING_A_JOIN_REQUEST_SUMMARY.md`):** Decline on a join request in the Members tab opens `DeclineJoinRequestDialog` with an optional reason (500 characters) sent to the server as `{ reason }` (B36), no body when blank; an invitation waiting for approval still declines at once. en/vi. 11 of 11 mutants killed.
- **CLIENT-GROUP-NOTIF-1 DONE (2026-12-17, client, `client/docs/MVP/CLIENT-GROUP-NOTIF-1_JOIN_REQUEST_AND_INVITATION_NOTIFICATIONS_SUMMARY.md`):** the eight `group.join_request.*` / `group.invitation.*` notifications read as sentences naming the group (en and vi), the refusals show their reason (with B36), and a click opens the Members tab, the group, or the Groups "All" view; a group the user no longer belongs to now clears the open group. 192 Vitest, e2e `notification-bell` 10, 10 of 10 mutants killed, no baseline change expected.
- **Client 0.9.0 RELEASED (2026-12-18, client, `documentation/md/POST_RELEASE_CHECKLIST.md`):** phone chat as a dialog (CLIENT-MOBILE-SUPPORT-4, `client-v0.9.0`), `BASELINE-UPDATE-8` closed and `BASELINE-UPDATE-9` filed; the post-release steps (verify the tag, cleanup, deployment-guide row, loose ends) are written down in the new checklist.
- **SESSION-105 DONE (2026-12-18, session, `modules/session/docs/MVP/SESSION-105_GROUP_LEADERBOARD_RESET_FROM_A_PAST_DATE.md`):** a group owner or admin restarts the group's all-time leaderboard from a past date: `PUT /api/sessions/group/{groupId}/stats-reset`. `group_member_stats.current_stats` (V134) holds the games from the date and the group's statistics and board read it; all-time statistics, head-to-head, seasons and the other boards are untouched. A background recount (the date range counted again from the job results, added or taken out on the cheaper side, idempotent per member by a token) runs behind `group_stats_reset`, the row that is also the lock: the request takes it `FOR UPDATE`, the engine `FOR SHARE`, so no count interleaves with a recount; while it runs the reads answer `resetState: PENDING` with no data. 20 Spock and 12 integration cases, 10 mutations killed; not run: PostgreSQL's `FOR SHARE` and two real instances. Design and every reset-date case: `modules/session/docs/GROUP_LEADERBOARD_RESET_DESIGN.md`. Follow-ups: SESSION-106 (sessions counted while the group's switch was off), notes in SESSION-77 and SESSION-99, client pair CLIENT-SESSION-82.
- **CLIENT-SESSION-82 DONE (2026-12-18, client, `client/docs/MVP/CLIENT-SESSION-82_GROUP_LEADERBOARD_RESET_DATE_PICKER.md`):** the group Settings tab has a leaderboard-reset row (owner/admin: date limited to creation day..today in the group's timezone, confirm dialog, Clear; members read-only; off while PENDING/FAILED). The member statistics, member detail and Leaderboard show a "Rebuilding the numbers" notice with Refresh while the server recounts (no polling) and "Counting from {date}" once applied; the `GROUP_STATS_RESET` post and two error codes in en/vi. SESSION-105 also now rebuilds the group board itself as the recount's last step.
- **SESSION-107 DONE (2026-12-22, session, `modules/session/docs/MVP/SESSION-107_KEEP_THE_10_LATEST_RANKED_GAMES_OF_EACH_PAIR_PER_REGION_AND_LIST_THEM.md`):** the statistics job keeps the record ids of the 10 latest ranking games of each pair per region (`pairGames` on the player's `REGION` scope entry, newest first) and `GET /api/stats/players/{userId}/region-games` lists them (any signed-in user; `total`, `truncated`). Only the `scopes` column is read. No migration. Tested with Spock, H2 ITs, a real-PostgreSQL projection test and 10 killed mutants; full session-impl and server suites green. Follow-ups: CLIENT-SESSION-83, SESSION-74 (visibility), SESSION-77/99 (rebuild, re-open).
- **CLIENT-SESSION-83 DONE (2026-12-22, client, `client/docs/MVP/CLIENT-SESSION-83_BOARD_AND_RANKING_LABELS_PLAYERS_AND_PAIRS_NOT_SINGLE.md`):** the board pills, the season rule and the group ranking settings say "Players" / "Player" and "Pairs" instead of "Single" (vi: "Người chơi" and "Đôi"); copy only, values and API unchanged. Vitest 673 passed, affected e2e 25 passed, six leaderboard baselines expected to change (`BASELINE-UPDATE-9`).
- **CLIENT-GROUP-UI-2 DONE (2026-12-22, client, `client/docs/MVP/CLIENT-GROUP-UI-2_PRODUCTION_UI_ENHANCEMENTS_COLLECTOR.md`):** two group Sessions tab points: History lists only the dates that have a finished session (no zero rows, the empty-month hint stays) and Today's default filter includes Completed; client only, one dead locale key removed. Vitest 1,434 in the touched folders, mutation 9 of 9 killed, affected e2e 16 passed, no baseline change expected.
- **FEEDBACK-1 DONE (2026-12-22, feedback, `modules/feedback/docs/MVP/FEEDBACK-1_FEEDBACK_MODULE_SUBMIT_AND_ADMIN_LIST.md`):** new module `modules/feedback`: table `feedback` (`V135`, immutable rows, nothing deletes), `POST /api/feedback` (message trimmed 1 to 2000, 5 per user per rolling hour, `201 {id}`) and ADMIN-only `GET /api/admin/feedback` (newest first, 20 per page, 50 at most, names in one batch call, deactivated senders keep their name); codes `FEEDBACK_MESSAGE_REQUIRED`, `FEEDBACK_MESSAGE_TOO_LONG`, `FEEDBACK_RATE_LIMITED`; deactivated caller 401. Tests: Spock 20, `FeedbackIntegrationTest` 9, 8 mutations killed. The two-at-once race is accepted. Client tickets CLIENT-FEEDBACK-1 and -2 filed (they were named as filed but were missing). Design: `modules/feedback/docs/FEEDBACK_DESIGN.md`. **Review gate before the client tickets.**
- **CLIENT-FEEDBACK-1 DONE (2026-12-22, client, `client/docs/MVP/CLIENT-FEEDBACK-1_HEADER_FEEDBACK_ENTRY_AND_DIALOG.md`):** a "Feedback" button at the right end of the nav row (md and up) or an icon in the TopBar beside the sport slot (below md, one rendered at a time) opens `FeedbackDialog`: one message box with a counter against 2000 (counted after trimming), Send and Cancel, an inline coded error that keeps the text (en/vi for the three `FEEDBACK_*` codes), and an inline thank-you. `useSubmitFeedback` posts `{message, pagePath}`; MSW handler and `feedback.spec.ts` (3 tests); 9 mutations killed (one survived until a vacuous 375 px assertion was fixed). Full e2e 345 of 346 (1 unrelated parallel-load flake, passes alone). Baselines: 51 files in BASELINE-UPDATE-9. Server real-endpoint check not run.
- **CLIENT-FEEDBACK-2 DONE (2026-12-22, client, `client/docs/MVP/CLIENT-FEEDBACK-2_ADMIN_FEEDBACK_PAGE.md`):** `/admin/feedback` lists every feedback message newest first, 20 per page, with the sender's avatar and name ("Unknown user" when gone), the message with its line breaks, the page path as plain text and an absolute date and time; Previous / Next with the page in the URL (`?page=`), loading, empty and error-with-Retry states; plain English like the rest of `/admin`. `useAdminFeedback` keeps the previous rows while the next page loads; MSW handler (45 rows) and `admin-feedback.spec.ts` (2 tests); 13 mutations killed (two survived until a Previous click test and a formatted-date assertion were added). Full e2e 348 of 348. No baseline change. Real-server check not run.
- **GROUP FUND PAYMENT DETAILS FILED (2026-12-23, `/feature group`, `modules/social/group-impl/docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`):** the Treasurer attaches a bank QR picture, bank name, account number, holder and note to the fund; members read them. Chain, one PR: MEDIA-4 (`GROUP_FUND_QR` purpose: private, whole picture, 800 px, V136), B37 (V137 columns on `group_funds`, `PUT /fund/payment-info`, `PUT/DELETE /fund/payment-info/qr`, `paymentInfo` in the fund state; **review gate after it**), CLIENT-MEDIA-3 (no-crop upload), CLIENT-GROUP-FUND-6 (Fund tab card and Treasurer dialog). Owner: details stay when the Treasurer changes, guarded by a stored setter and a client warning. Notification candidate logged in `NOTIFICATION_USE_CASES.md`.
- **MEDIA-4 DONE (2026-12-23, media, `modules/media/docs/MVP/MEDIA-4_GROUP_FUND_QR_PICTURE_PURPOSE.md`):** purpose `GROUP_FUND_QR` (private bucket, the whole picture, longest side 800 / thumb 240, never cropped): `MediaPurpose` gets a `Shape` (`AVATAR`/`COVER`/`FIT`), `MediaProperties.Variants` `qrFull`/`qrThumb`, `V136` widens `chk_media_purpose`. Spock 74, `MediaIntegrationTest` 17 (a 1600x800 QR confirms as 800x400, private only), 4 mutations killed. A real banking-app scan of the stored QR is not run.
- **B37 DONE (2026-12-23, group, `modules/social/group-impl/docs/MVP/B37_GROUP_FUND_PAYMENT_DETAILS_QR_AND_BANK_ACCOUNT.md`):** the group fund Treasurer's payment details: V137 seven nullable `payment_*` columns on `group_funds`; `PUT /fund/payment-info` (four text fields, 100/50/100/500), `PUT/DELETE /fund/payment-info/qr` (a `GROUP_FUND_QR` picture, previous one released); **Treasurer only** (fund row lock, Treasurer re-checked under it, explicit active check); `paymentInfo` in the fund state (signed `qrUrl`, setter and time; members when enabled, the Treasurer only that while disabled); details stay on a Treasurer change; codes `GROUP_FUND_TREASURER_ONLY`, `GROUP_FUND_PAYMENT_FIELD_TOO_LONG`. Tests: Spock 21 new, `GroupFundPaymentInfoIntegrationTest` 12 (incl. a two-thread race against `changeTreasurer`), 16 mutations killed. Not run: PostgreSQL two-instance lock, a real banking-app QR scan. **Review gate before CLIENT-MEDIA-3 and CLIENT-GROUP-FUND-6.**
- **CLIENT-MEDIA-3 DONE (2026-12-23, client, `client/docs/MVP/CLIENT-MEDIA-3_FUND_QR_UPLOAD_WITHOUT_CROP.md`):** the shared image code takes a whole picture: `MediaPurpose` gains `GROUP_FUND_QR`, `ImageKind` gains `fit` (longest side 800, never cropped; `CropKind` keeps it out of the crop dialog), `imageKindFor` maps the QR purpose to it; `useImageUpload` unchanged. Vitest +11 (30 in the two files), 5 mutations killed, scoped e2e 19 of 19. Full e2e deferred to the end of CLIENT-GROUP-FUND-6 (it touches `src/shared/**` and the MSW handlers).
- **CLIENT-GROUP-FUND-6 DONE (2026-12-23, client, `client/docs/MVP/CLIENT-GROUP-FUND-6_PAYMENT_DETAILS_ON_THE_FUND_TAB.md`):** the Fund tab's payment card (QR tap-to-enlarge, bank, copyable account number, holder, plain-text note, "Set by" line, previous-Treasurer warning) and the Treasurer's dialog (four fields with counters, QR applied at once, no crop); the Treasurer also sees the tab while the fund is off. en/vi copy, 2 error codes, I18N-4 row, MSW mirroring B37. Vitest +9, e2e +3 in `group-fund.spec.ts`, 2 mutations killed. Not run: real server, 375 px pass, banking-app scan.
- **QR crop (2026-12-23, owner request, CLIENT-MEDIA-3 / CLIENT-GROUP-FUND-6):** the fund QR upload now has a 1:1 crop frame (kind `qr`, at most 800 px) instead of keeping the whole picture; the `fit` kind is removed; the payment dialog opens the crop dialog after the pick and uploads on "Use this crop". Server unchanged. Vitest +1 file, e2e crop step, 3 mutations killed. Details: the scope-change section of the CLIENT-MEDIA-3 ticket.
- **Dev phone testing: picture uploads over Tailscale (2026-12-23, `infra/documentation/DEV_PHONE_TESTING_TAILSCALE.md`):** the Tailscale setup did not include MinIO, so a phone's upload went to `localhost:9000`. Fixed in the client only, no server or compose change (owner: MinIO only locally, nothing overridable): `devStorageUrl.ts` rewrites `http://localhost:9000/...` in `/api` answers to `/dev-storage/...` when the dev page is not on localhost, and Vite proxies `/dev-storage` to MinIO keeping the Host so the presigned signature still matches. Vitest `devStorageUrl.test.ts` + `apiClientDevStorage.test.ts`, 3 mutations killed, real MinIO signature check through a Vite proxy (404 accepted, 403 for a wrong host). Not run on a real phone.
- **SESSION-110 DONE (2026-12-23, session, `modules/session/docs/MVP/SESSION-110_SESSION_REMINDERS_TABLE_ENDPOINTS_AND_PRUNE_JOB.md`):** a player keeps session reminders: `POST/GET /api/session-reminders` and `DELETE /api/session-reminders/{id}` (a sport with an active profile, a saved venue or the profile region, a time range as instants in the zone it was set in with its mode window, before or after (the server fills the open end of before and after); at most 10 active, soft; owner-only delete), table `session_reminders` (V138), six `SESSION_REMINDER_*` error codes, and `SessionReminderPruneJob` at 00:10 Vietnam time deleting the app zone's reminders whose range has ended. Nothing notifies yet (SESSION-111, then CLIENT-SESSION-84 and 85). Spock 42, new `SessionReminderIntegrationTest` 12, mutation 17 of 17 killed; not run: the native delete on PostgreSQL, two instances, the full `:server:test`.
- **SESSION-111 DONE (2026-12-24, session, `modules/session/docs/MVP/SESSION-111_MATCH_A_NEWLY_SCHEDULED_PUBLIC_SESSION_AGAINST_REMINDERS_AND_NOTIFY.md`):** a public session that becomes `SCHEDULED` is matched after commit, on the `@Async` pool, against the players' reminders (sport, venue or profile region, the mode's range test on the session's start and end) and one `session.reminder.matched` notification is written per player (host and deactivated skipped, chunks of 500, at most 200 chunks, no retry, no `created_at` test). New `UserService.getRegionIdsByUserIds`. Client text is CLIENT-SESSION-84.
- **CLIENT-SESSION-84 DONE (2026-12-24, client, `client/docs/MVP/CLIENT-SESSION-84_NOTIFICATION_TEXT_FOR_A_MATCHED_SESSION_REMINDER.md`):** the bell shows `session.reminder.matched` as the fixed sentence "A session match with your reminder" (en and vi, nothing bold, no actor or title) and a click opens the session; client pair of SESSION-111, release before or with it. 4 new tests, 4 of 4 mutations killed.
- **CLIENT-SESSION-85 DONE (2026-12-24, client, `client/docs/MVP/CLIENT-SESSION-85_SESSION_REMINDERS_DIALOG.md`):** the Play page has a reminders dialog: a list (sport, place, "On Thu, Dec 24, 18:00 – 20:00" / "From … to …" / "Before …" / "After …") with a three-dot menu (Detail, Delete), and an add form (active sport, "Your region" or a venue through the create form's picker, a range with From and To, before or after time (radios), browser zone sent, ten at most); two "Remind me" entry points (a pill beside "Create session", and a button with "Not found? Set a reminder." in the footer of the "Join a match" Discover dialog). Client pair of SESSION-110; Edit, "+2" dropped, "Other region" filed as SESSION-112 and CLIENT-SESSION-86. 17 of 17 mutations killed; baselines recorded in BASELINE-UPDATE-9.
- **SESSION-113 DONE (2026-12-24, session, `modules/session/docs/MVP/SESSION-113_REMOVE_THE_ANNOUNCEMENT_POST_WHEN_A_SESSION_GOES_ONGOING_OR_IS_CANCELLED.md`):** a session's `SESSION_ANNOUNCEMENT` feed post is removed (soft delete, one batch `post-api` call) after the commit when the session becomes `ONGOING`, is cancelled or is completed (also a `SCHEDULED` one closed without ever being `ONGOING`); idempotent, no retry, the comment-thread post stays; changes SESSION-100's "the post stays" rule. No migration. 7 of 7 mutations killed; IT +5.
- **A26 DONE (2026-12-24, sport, `modules/sport/sport-impl/docs/MVP/A26_REGION_COMMUNITY_COUNT.md`):** the size of a sport's community in a region. `user_sport_profiles.region_id` (V139: backfilled from `users.region_id` for every existing row, index `(sport_id, region_id)`) copies the owner's region onto the profile row; `UserServiceImpl.applyGeoSelection` rewrites it in the same transaction when the region changes, and a new profile reads it under the user's row lock (`UserService.getRegionIdForUpdate`; `updateProfile` now takes that lock for any geo change), so a create and a region change run one after the other. New `GET /api/sports/profiles/region-count?sportId=&regionId=` (any signed-in user; deactivated profiles and accounts count; live, no cache). Found while building: a real `@Lazy` bean cycle (`UserServiceImpl` <-> `UserSportProfileServiceImpl`) and that `updateProfile` locked the row only for picture changes. Green: sport-impl 117, user-impl 446, `:server:test` 1622 incl. `RegionCommunityCountIntegrationTest` (9, H2) and `RegionCommunityPostgresTest` (5, real PostgreSQL: the real V139 file, the index, both lock orders); 8 of 8 mutation checks killed. Client half: SPORT-20 (TODO).
- **SPORT-20 DONE (2026-12-24, client, `client/docs/MVP/SPORT-20_REGION_COMMUNITY_LINE_UNDER_THE_WORDMARK.md`):** the top bar shows an italic `📍 Country – Region · N players` under the wordmark (badminton: shuttlers; vi: người chơi / lông thủ), N being the live count from A26's `GET /api/sports/profiles/region-count` for the page's active sport in the user's region; hidden without a region, a sport selector, or on error. `SportSwitcher` mirrors its sport to `topBarSportStore`; `TopBar` takes a `regionLine` slot. Green: regionCommunity + TopBar + SportSwitcher Vitest, e2e `region-community-line` + `smoke`.
- **MEDIA-5 DONE (2026-12-25, media, `modules/media/docs/MVP/MEDIA-5_POST_PICTURE_PURPOSES_CAP_PER_PURPOSE_AND_BUCKET_MOVE.md`):** post picture purposes `POST_PUBLIC` (public bucket) / `POST_PRIVATE` (private bucket), HD 1280 / 480 px, never cropped or enlarged; the unused-upload cap counted per owner and purpose; `MediaService.changeBucket(mediaId, ownerId, toPublic)` moves a confirmed picture between buckets (get and put, compare-and-set, old bucket kept in `cleanup_bucket`, the sweep deletes the old objects after a 15 min grace; suspends the caller's transaction); V140. Needed by post B13 and CLIENT-MEDIA-4 (Delta notes added). Verified: media-impl 103, media ITs and real-PostgreSQL race tests 35, full `:server:test` 1633, all green; 14 mutations killed. Not proven: R2, Cloudflare cache, two instances.
- **B13 DONE (2026-12-25, post, `modules/social/post-impl/docs/MVP/B13_PICTURES_ON_POSTS.md`):** pictures on posts, server side: `mediaIds` (max 10, ordered) on create and edit; public bucket for a `USER_FEED` post with a sport, private for a sportless user post and a group post (the bucket follows the sport only), the server moves a picture to the bucket the post needs; private pictures shown only to the author, the author's friends or the group's members, others get the post with empty `media`; one batched URL read per page; `createPost` and `updatePost` are orchestrators (moves first, body in a `TransactionTemplate`), an edit locks the post row and answers `409 POST_CHANGED_RETRY` on a stale base; delete releases the pictures. V141 `post_media.media_id`, `MediaService.claim` overload with a set of purposes, codes `POST_MEDIA_LIMIT`, `POST_MEDIA_NOT_ALLOWED`, `POST_CHANGED_RETRY`. Proven: Spock, 13 MockMvc ITs on real MinIO, 2 real-PostgreSQL races, 6 mutations killed, full `:server:test` 1648 green; not proven: R2, two real instances. Next: A21, CLIENT-MEDIA-4.
- **A21 DONE (2026-12-25, post, `modules/social/post-impl/docs/MVP/A21_PUBLIC_SPORTLESS_POST_READABLE_ONLY_BY_AUTHOR_AND_FRIENDS.md`):** `PostGate` now lets only the author and an accepted friend read a `USER_FEED` post with no sport, whatever its `visibility` says; a stranger or an anonymous reader gets 403 `POST_FORBIDDEN` on the post and its comments (B11) and the generic card (B12). A post with a sport is unchanged; no migration. New `PostSportlessVisibilityIntegrationTest` (8), `PostGateSpec` +6, three mutations killed; fixtures of three existing ITs got a sport. Client follow-up filed: CLIENT-SHARE-4 (copy-link on such posts).
- **CLIENT-MEDIA-4 DONE (2026-12-25, client, `client/docs/MVP/CLIENT-MEDIA-4_PICTURES_IN_THE_POST_COMPOSER_AND_ON_POST_CARDS.md`):** the post box Photo button picks up to 10 pictures (1280 px, each uploaded on its own with progress, public with a sport and private without, move, remove, retry; Post waits for them and sends `mediaIds`); post cards and the post window show a grid with a viewer. en/vi, MSW, a story per layout, 11 of 11 mutations killed, new e2e flow green, affected e2e: 36 of 38 in one batch (2 not reproduced on re-run). Release with server B13, MEDIA-5 and A21. CLIENT-SHARE-4 (copy-link for a post with no sport) is next.
- **B13 delta (2026-12-26, post + client):** a post may have pictures and no text (`POST_CONTENT_REQUIRED` 400 when neither; stored as an empty string, no migration); the composer's Post button follows. Details in `B13_PICTURES_ON_POSTS.md` § Delta.
- **MEDIA-6 DONE (2026-12-26, media + client, `modules/media/docs/MVP/MEDIA-6_RELEASE_AN_UNUSED_UPLOAD_AND_CLEAN_UP_AT_A_FRESH_START.md`):** `DELETE /api/media/{id}` releases the owner's unused upload and `upload-url` takes `releaseUnused`; the post composer releases a removed picture and cleans up with the first picture of an empty box (fixes `MEDIA_EXPIRED` after repeated picks). Media ITs and 5 of 5 client mutations killed; full `:server:test` green after it (2026-12-26).
- **CLIENT-PWA-1 DONE (2026-12-26, client, `client/docs/MVP/CLIENT-PWA-1_INSTALLABLE_APP.md`), PWA chain 1/3 (then NTF-10 server web push, CLIENT-PWA-2 subscription; NOTIF-20 open):** YourSport is an installable app. A hand-written manifest and three icons rendered from the favicon, a service worker (`src/sw.ts`, `vite-plugin-pwa`) that only shows a branded offline page (en/vi) when a page load fails offline and caches nothing else, registered in the production build only, and a download button next to the bell that uses the browser's `beforeinstallprompt`. No server or box change. Vitest and 9 of 9 mutations killed; affected e2e specs (`pwa-install` new, `notification-bell`, `mobile-support-3`, `locale`, `a11y`) 50 passed, full e2e in CI; production build checked by hand on localhost (worker registered, offline page shown, only the offline page cached). Not proven: a real install on a phone, Lighthouse, the manifest's content type behind the box's Caddy. No baseline change expected.
- **U37 DONE (2026-12-28, `modules/user/user-impl/docs/MVP/U37_FIRST_NAME_ONLY_DISPLAY_NAME.md`):** a person with a first name and no last name shows that first name, not their email: every name builder required both parts and fell back to the username (the email); one rule `DisplayName.ofNames` on the server and `displayNameOf` replacing 14 client template strings. No endpoint, DTO or column change.
- **CLIENT-PWA-2 DONE (2026-12-27, client, `client/docs/MVP/CLIENT-PWA-2_WEB_PUSH_SUBSCRIPTION_AND_NOTIFICATION_CLICK.md`), PWA chain 3/3:** web push works in the app. A Notifications switch in Account settings subscribes this device through NTF-10's API (asks permission only from the switch; renewed silently on load and on a language change; removed on sign-out; a second account on the same browser is never registered silently), the service worker shows each push as the bell's own sentence in en or vi and always shows something (an unreadable push gets a generic notification), and a tap opens the target through the same routing as a bell click (`routeNotificationTarget`, extracted; an open window is messaged, a closed app opens on `/?pushOpen=`). Hidden where push cannot work; an iPhone tab gets an "add to Home Screen first" hint; en/vi, 2 new error codes, I18N-4 row. 11 of 11 mutations killed; Vitest, `tsc -b`, ESLint clean; new e2e `account-push-notifications` (6) plus the affected specs; the real bundled worker was fed four pushes through DevTools on a production build and showed the right text. Not run: a real FCM/Mozilla/Apple push, a real tap, an installed iPhone, the box (first device test: `DEV_PHONE_TESTING_TAILSCALE.md`). No baseline change expected.
- **NTF-10 DONE (2026-12-27, notification, `modules/notification/docs/MVP/NTF-10_WEB_PUSH_DELIVERY.md`, PWA chain 2/3):** the server side of web push. Table `web_push_subscriptions` (`V142`), `GET /api/notifications/push/public-key`, `PUT` and `DELETE /api/notifications/push-subscriptions` (endpoint allow-list of push hosts, at most 10 per user, a known endpoint moves to the latest caller), and `WebPushDispatcher`: an after-commit `@Async` sender on its own bounded pool, VAPID-signed and encrypted by the `web-push` library but sent with `java.net.http` and timeouts, only when the notification `becameUnread`, the user is active and has no live socket; 404/410 delete the subscription; no retry. Owner decision NOTIF-20: every notification pushes. Off unless `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` are set (`infra/scripts/generate-vapid-keys.mjs`). 16 mutants killed; two and eight concurrent registers on real PostgreSQL end in one row. Not run: a real push service and browser (CLIENT-PWA-2's first device test), the box. Next in the chain: CLIENT-PWA-2.
- **SESSION-114 DONE (2026-12-29, session, `modules/session/docs/MVP/SESSION-114_STANDALONE_SESSION_CANCEL_ONLY_WHILE_NO_ONE_ELSE_HAS_JOINED.md`):** the host of a standalone session can cancel it in `PREPARING` or `SCHEDULED` while no other user is `JOINED` (409 `SESSION_CANCEL_HAS_PARTICIPANTS` otherwise; `ONGOING` gives `SESSION_NOT_CANCELLABLE`; group sessions unchanged); join, approve and cancel lock the session row. 10 of 10 mutants killed, `StandaloneSessionCancelIntegrationTest` (8, two races). Client side CLIENT-SESSION-87 open.
- **CLIENT-SESSION-87 DONE (2026-12-29, client, `client/docs/MVP/CLIENT-SESSION-87_STANDALONE_SESSION_CANCEL_BUTTON_FOR_THE_HOST.md`):** the host of a standalone session sees "Cancel session" in `PREPARING` or `SCHEDULED` while nobody else has joined; a refused cancel shows its coded copy (`SESSION_CANCEL_HAS_PARTICIPANTS`, en and vi) and `SESSION_NOT_CANCELLABLE` is reworded. Works with server SESSION-114; 6 of 6 mutants killed; baselines recorded in BASELINE-UPDATE-10.
- **CLIENT-UI-2 DONE (2026-12-30, client, `client/docs/MVP/CLIENT-UI-2_CLICKABLE_URLS_IN_POSTS_COMMENTS_SESSION_THREADS_AND_CHAT.md`):** an `http(s)://` or `www.` address in a post, comment, session thread message or chat message is a link that opens in a new tab (cut at 50 characters, full address as tooltip and `href`); own app links unchanged. Also: names in the group approval queue and sent invitations open the user info card. 12 of 13 mutants killed; baselines recorded in BASELINE-UPDATE-10.
- **CLIENT-UI-3 DONE (2026-12-30, client, `client/docs/MVP/CLIENT-UI-3_YOUTUBE_VIDEO_FRAME_UNDER_A_YOUTUBE_LINK.md`):** a YouTube link in a post, comment, session thread message or chat message gets a Hide / Show button and a centered privacy-enhanced YouTube frame under its line (shown by default); one video plays at a time; the edit field stays raw text. 11 of 11 mutants killed; the real player messages are not proven here (no browser against YouTube).
- **BASELINE-UPDATE-10 DONE (2026-12-31, client, `client/docs/MVP/BASELINE-UPDATE-10_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md`):** 9 baselines regenerated in two `client-visual` batches (CLIENT-MEDIA-4, CLIENT-SESSION-87), the rest byte-identical; the Discover popover specs now wait for the "My sessions" panel (a 525 or 688 px height race at 1280); the diff run passed (PR #604). `BASELINE-UPDATE-11` filed.
