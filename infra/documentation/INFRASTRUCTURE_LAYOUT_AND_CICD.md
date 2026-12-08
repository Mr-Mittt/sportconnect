# Infrastructure — layout convention & CI/CD platform decision

**Date:** 2026-07-08
**Status:** Agreed (discussion between repo owner + Claude during the HF-9/HF-12 closeout)
**Location note:** infrastructure decisions live here (`infra/documentation/`), not in
`documentation/md/` — deliberate amendment to the repo's docs-placement rule: product and
architecture decisions stay in `documentation/md/`, ops/infra decisions live with the infra.

---

## 1. Decision: where infrastructure files live

**Hybrid layout** — the same split the repo already uses for documentation (central for
cross-cutting, module-local for module-specific):

| Kind | Lives in | Examples | Why |
|---|---|---|---|
| **Artifact-scoped** (builds/runs ONE deployable) | `client/`, `server/` | future `server/Dockerfile`, `client/Dockerfile` or nginx config, `application*.yml`, Liquibase migrations, Vite/Playwright configs | Versions atomically with the code it packages; honors "monolith-first, microservice-ready" — an extracted service takes its build/runtime definition with it as a unit |
| **Environment-scoped** (spans deployables) | `infra/` | `docker-compose.dev.yml` (PostGIS + Redis + server + client), reverse-proxy config, k8s manifests / Terraform when hosting is scoped, monitoring, seed/backup scripts, `infra/scripts/` called by workflows | No single app owns "the environment"; one reviewable place (+ future `CODEOWNERS` line) for anything that can take production down |
| **Workflows** (GitHub constraint) | `.github/workflows/` | `client-ci.yml` (exists), future `server-ci.yml`, `deploy.yml` | GitHub only reads this exact path — cannot move. Keep YAML thin; put logic in `infra/scripts/` |

**Rule of thumb:** don't pre-create empty structure. `infra/` starts earning residents with the
first cross-cutting artifact (the dev docker-compose is the natural first one — the
PostgreSQL+PostGIS/Redis dev setup is currently manual).

## 2. Decision: GitHub Actions for CI/CD — no Jenkins

For this project's scale, GitHub Actions covers the entire build-and-deploy pipeline:

- **CI** — (INFRA-30: a release PR whose diff is only versions, release notes and docs skips `client-ci` and the PR image builds; `infra/scripts/version-only-change.sh`.) `client-ci.yml` already runs lint/typecheck/unit/e2e/visual on PRs touching
  `client/**`. Backend equivalent: `./gradlew build` on JDK 21 with Gradle caching
  (`actions/setup-java`) and **service containers** (`postgis/postgis`, `redis`) if/where
  integration tests need real infrastructure.
- **Artifacts/registry** — build the Boot jar or Docker image in the workflow, push to **GHCR**
  (free with the repo, same credentials). No Nexus/Artifactory to operate.
  **Server image and versioning (INFRA-4):** `server/Dockerfile` (build context = repo root), `.github/workflows/server-image.yml`,
  logic in `infra/scripts/{server-image-plan,server-version,prune-ghcr-versions}.sh`. One monolith version in the root `gradle.properties`;
  a release is a merged PR that raised it (`server-version.sh bump`), which pushes `:X.Y.Z` and `:latest` and creates the tag `server-vX.Y.Z`; every other
  server-affecting merge pushes `:sha-<short>` and `:edge`. `chat` reuses the scheme with its own version and tag prefix (INFRA-8).
  **Chat image (INFRA-8):** `services/chat/Dockerfile` (context = `services/chat/`; a static Go binary in a distroless `nonroot` image, the Go version of the build stage passed from `go.mod`), `.github/workflows/chat-image.yml`, `infra/scripts/{chat-image-plan,chat-version}.sh` (retention reuses `prune-ghcr-versions.sh`). The chat service's own version is `services/chat/VERSION`, tags `chat-vX.Y.Z`, package `ghcr.io/mr-mittt/sportconnect-chat`; same release and retention rules as the server and the client. The version is stamped into the binary (`-X main.version`).
  **Client image (INFRA-5):** `client/Dockerfile` (context = `client/`; a data-only image holding the static build, no web server; running it copies the files into `/srv`), `.github/workflows/client-image.yml`, `infra/scripts/{client-image-plan,client-version}.sh` (retention reuses `prune-ghcr-versions.sh`). The client's own version is `version` in `client/package.json`, tags `client-vX.Y.Z`, package `ghcr.io/mr-mittt/sportconnect-client`; same release and retention rules as the server. `VITE_KEYCLOAK_URL=https://auth.yoursport.vn` is baked in at build time.
- **Promote and deploy (INFRA-6):** `.github/workflows/promote.yml` (a manual run: component and version) checks the image, the CI result of its code and that it is not older than what `prod` runs (`infra/scripts/promote-check.sh`), waits for the owner's approval in the `production` Environment, then retags the image as `prod` (`infra/scripts/promote-apply.sh`; nothing is rebuilt). The box runs `sportconnect-deploy` (`infra/oracle/scripts/sportconnect-deploy.sh`) by hand: it compares what `prod` points at with what runs, pulls, restarts server then chat then the client files, and puts everything back if any step fails. No timer, no inbound port, no deploy key in GitHub. Down-version promotes are blocked until INFRA-17. Steps: `PRODUCTION_DEPLOYMENT_GUIDE.md` section 16.
- **CD** — GitHub Environments (`dev`/`staging`/`production`) with per-environment secrets and
  **required-reviewer approval gates** for prod; **OIDC federation** to AWS/GCP/Azure would give deploy
  jobs short-lived cloud credentials, but hosting is Oracle (2026-10-27) with a **pull-based** deploy through GHCR instead (INFRA-6), so GitHub holds no cloud credentials; triggers on tag/release/
  merge/`workflow_dispatch`; rollback = re-run an older tag's workflow.
- **Cost** — private-repo free tier is 2,000 min/month; ample here. Escape hatch if ever needed:
  a self-hosted runner (also the answer for deploy targets inside a private network) — still no
  Jenkins server to patch, secure, and babysit.

**When Jenkins would be reconsidered** (none apply today): years of bespoke plugin-based pipeline
logic, or a hard on-prem/air-gapped CI requirement.

**What GitHub does NOT provide:** the hosting itself. The hosting decision (and its
Terraform/compose) is what eventually populates `infra/` for real.

## 3. Current state & gaps (as of 2026-07-08)

| Piece | Status |
|---|---|
| `client-ci.yml` | ✅ Exists (HF-10b) and **live/green** — bootstrap closed out via client backlog **HF-12** (Linux baselines committed; red checks block merges by convention only, since branch protection is unavailable on this repo) |
| PR template | ✅ `.github/PULL_REQUEST_TEMPLATE.md` (HF-10b) |
| Backend CI | ✅ `server-ci.yml` exists (INFRA-1, 2026-07-08) and **green on its first run** (PR #4) — no baseline-bootstrap step needed, unlike `client-ci`. No service containers: all integration tests run against H2, and `BaseIT`'s Testcontainers-managed Redis (A8) self-provisions via the Docker daemon already on `ubuntu-latest` runners |
| Dev environment compose | ✅ `infra/docker-compose.dev.yml` (INFRA-2, 2026-07-08) — deps-only (Postgres+PostGIS, Redis); verified end-to-end via a full `./gradlew :server:bootRun` against it, not just `docker compose up` |
| Deployment workflow / hosting | ✅ Hosting decision amended 2026-10-27 (`INFRA-3_HOSTING_DECISION.md`): **Oracle Cloud, one x86 VM** running Docker Compose (the 2026-07-08 AWS choice is superseded), pull-based deploy through GHCR, split into INFRA-3..6. The INFRA-12 sandbox runs the stack today (`infra/oracle/`); the production build-out is INFRA-3 (in progress); `promote.yml` and the box's `sportconnect-deploy` exist (INFRA-6); their first real runs are INFRA-15 conditionals |

## 3b. Known deployment-relevant fix: JDBC session timezone (2026-09-23)

`server/`'s database connections used to silently pick up the **host OS's own timezone** instead
of UTC (a `pgjdbc` driver behavior — it syncs the Postgres session's timezone to the JVM's default
right after connecting), which broke any query reading a stored timestamp's hour/date components
directly. Fixed at the JVM level (`TimeZone.setDefault(UTC)` in `SportConnectApplication.main()`),
**not** via a JDBC-URL/container-timezone setting — full incident, root cause, and why the
URL-parameter approach doesn't work against this driver:
`documentation/md/JDBC_SESSION_TIMEZONE_FIX.md`.

**Relevant to INFRA-3..6 (the Oracle VM work):** this fix is host-independent —
once implemented, the app's own DB session timezone is UTC regardless of the deployment
container/VM's OS timezone, so standing up the real deployment target does not need a separate
"ensure the host OS is UTC" step. Nothing further to do here; noted so it isn't rediscovered from
scratch during that work.

## 4. Tickets

Tracked in `infra/documentation/BACKLOG_MVP.md` (pick up via `/workon infra mvp`):
**INFRA-1** backend CI workflow · **INFRA-2** dev docker-compose · **INFRA-3** Oracle foundation
(the production VM built from the runbook, nightly backups) · **INFRA-4** server Dockerfile + GHCR publish ·
**INFRA-5** client static build served by Caddy · **INFRA-6** pull-based deploy through GHCR.
Hosting decision recorded in `infra/documentation/MVP/INFRA-3_HOSTING_DECISION.md`. The client-ci
bootstrap remains client backlog **HF-12**.
