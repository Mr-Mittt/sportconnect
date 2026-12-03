You are implementing an approved feature plan for SportConnect. Work through the phases below in order. Do not skip steps or reopen design decisions — those were settled in `/feature`.

---

## Phase 0 — Branch check

Before touching any files:

1. Run `git branch --show-current`.
2. If the current branch is `master`: create and check out a new branch for this feature (e.g.
   `feature/<short-slug>` — match the naming already used in this repo's merged PRs).
3. If the current branch is anything else: **stop and ask the user which branch to work on.**
   Don't assume the current branch is the right one to build on, and don't silently create a new
   branch either — let the user decide (stay on this branch, branch off it, or switch elsewhere)
   before proceeding to Phase 1.

---

## Phase 1 — Confirm the plan

Ask the user to paste or summarize the approved plan from `/feature` if it is not already in context.

Before writing any code, restate:
- **What** is being built
- **Which files/modules** will be touched
- **What is explicitly out of scope**

Wait for the user to confirm before proceeding.

---

## Phase 2 — Implement

Execute in this order to keep the codebase in a compilable state at every step:

1. **Liquibase migration** (`server/src/main/resources/db/changelog/changes/`) — schema first; register the new file in `db.changelog-master.xml`
2. **Entity** — in the relevant `*-impl` module under `domain/entity/`
3. **Repository** — interface extending `JpaRepository`, in `*-impl`
4. **Service interface + DTOs** — in `*-api` (this is the cross-domain contract)
5. **Service implementation** — in `*-impl`, implementing the `-api` interface
6. **Controller** — in `*-impl`; all responses wrapped in `ApiResponse<T>` from `modules/common`
7. **Security config** — add new public/protected endpoint mappings in `auth-impl` if needed
8. **Frontend** — API call in `client/src/utils/api.js` or a dedicated service file → state/context update → component or page
9. **Spock tests** — `src/test/groovy/` in the relevant `*-impl` module; use `Mock()` for dependencies, `@Subject` on the class under test

Enforce these constraints at every step — do not let them slip:
- Never import a concrete class from another domain's `-impl`
- Cross-domain references are IDs only — no JPA `@ManyToOne` across domain boundaries
- DB tables are domain-scoped — no cross-domain foreign keys at the DB level
- Always depend on the `-api` interface, not the `-impl` class
- Deactivated users get no further interaction — any new authenticated endpoint or service method
  must explicitly reject a caller whose `isActive` is `false`, unless it's read-only data already
  public without auth; don't assume the JWT filter already excludes them — it doesn't (CLAUDE.md's
  Account lifecycle rule)

---

## Phase 3 — Verify

After implementation:

1. Check for N+1 queries: scan any new/changed mapper or response-building method for a repository/service
   call inside a `.map()` over a `Page`/`List` or inside a `for` loop. If found, batch it (e.g. collect ids
   up front, call a `getXByIds(List<UUID>)`-style method once, then resolve each item from the returned map)
   before moving on.
2. Run the backend and confirm the new endpoint responds correctly:
   ```
   ./gradlew :server:bootRun
   ```
3. Run the affected module's tests:
   ```
   ./gradlew :<module>:<module>-impl:test
   ```
4. **Always run `./gradlew :server:test` too — never skip this, even if step 3 is green.**
   Module-level Spock specs mock every dependency, so they can't catch a missing table in the test
   profile's H2 `schema.sql`, a Spring wiring issue from a new constructor dependency, or a real
   MockMvc mismatch — only a real `@SpringBootTest` context surfaces those. If any
   `*IntegrationTest`/`*IT` class touches what changed, a green module-test run alone does not mean
   verification is done.
5. If frontend was changed, start the dev server and walk the happy path manually:
   ```
   cd client && npm start
   ```
6. If any `client/e2e/**` spec file was added, removed, or had a test added/removed/materially
   changed, run the **affected** Playwright specs (`pnpm exec playwright test --project=e2e <specs> --workers=1`; the full
   project runs in CI, and locally only when the diff touches shared infrastructure, see `/workon` Phase 5
   step 3; `pnpm test:visual` is not run here, visual regression is on demand through `client-visual`) and **update
   `client/docs/E2E_OVERVIEW.md`'s catalog to match** (directory listing in §3, per-file test table in
   §6) before calling this done — that doc is the living reference for every e2e test case and easily
   goes stale silently otherwise.
7. If the diff touches `client/**` (components, locales, `client/e2e/mocks/**`, tokens), whatever the module,
   derive which visual baselines can change from the diff and record them in the open `BASELINE-UPDATE-<n>`
   ticket (see `/workon` Phase 5 step 4). Re-derive after any later fix (an e2e or mock edit, a review or CI
   fix) and once more right before the commit.

Report what was tested and whether it passed. Flag any failures before moving on.

---

## Phase 4 — Document

Per the project's documentation convention (required, not optional):

1. Write/update the Javadoc for every new or changed public method, in both `-api` interfaces and `-impl` classes. Cover: purpose (what it does, one line), flow (the steps it takes, especially any cross-domain calls or batching), and highlight anything non-obvious (exception vs. fallback behavior, nullability, ordering guarantees, why it exists). Skip private helpers unless the logic is genuinely surprising.
2. Write a module-scoped implementation summary at `modules/<domain>/docs/<FEATURE_NAME>.md` covering the approved design (restated, not just a link back to chat), what was built, key decisions, and any non-obvious constraints. If what was built diverged from the approved design, say so explicitly rather than silently updating the design to match the outcome
3. Add a one-line summary to `PROGRESS.md` under the relevant section
   **Release notes (INFRA-24):** if the change alters what a released image does or what the owner must run (server, client, chat, or the box config image), add its lines under `## Unreleased` in `documentation/release-notes/<COMPONENT>.md` in this same change (Changes, Applied automatically, Manual actions on the box, Rollback, Depends on). A change that touches no image adds nothing.
