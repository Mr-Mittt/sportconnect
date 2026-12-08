# INFRA-30 · A release PR skips CI and the PR image build when only versions, notes and docs changed

**Status:** `IN PROGRESS` (written and tried locally; proven by the first release PR after it merges, not run yet)
**Type:** Enhancement (CI cost)
**Depends on:** none
**Filed:** 2026-12-08, from the release of box 0.3.0, server 0.4.0 and client 0.3.0 (PR #507): the PR ran the full `client-ci` (lint, tsc, unit, e2e, Keycloak e2e) and the amd64 image builds of the server and the client for a diff that held only version files, release notes and docs, and `client-ci` ran again on the master push after the merge.

A release PR changes `gradle.properties`, `client/package.json`, `infra/box/BOX_VERSION`, the release notes and some docs; the code in the release was tested and built in the PRs that brought it. `infra/scripts/version-only-change.sh <base> <head>` prints `true` only when every changed file is documentation, a version file that holds nothing else, or `client/package.json` / `gradle.properties` with only the version line changed. Anything else (a source file, a dependency, a workflow, an empty diff, an unreadable or all-zero base) prints `false` and everything runs as before.

- **`client-ci`:** a new first job `scope` (checkout with full history, runs the script on the PR base or the push `before` commit); `test` and `keycloak-e2e` need it and are skipped when it says `true` (a skipped job counts as passed for a required check). A manual run always runs everything.
- **`server-image` and `client-image`:** on a **pull request** only, the buildx and Build steps are skipped when the diff is version-only (`Check the version` still runs). A push to master is never skipped: a release must still build both architectures and publish.
- **`server-ci`:** unchanged; `gradle.properties` is not in its paths, so a release PR never started it.
- **Tests:** `infra/scripts/test-version-only-change.sh` (11 cases on a throwaway repo; removing the dependency rule fails 3 of them).

**Not proven here:** the workflows themselves (a GitHub-only check, like INFRA-15). Check on the first release PR after the merge: the `scope` job says `version_only=true`, `test` and `keycloak-e2e` show as skipped, the image workflows' Summary says "version-only PR skipped: true", and the merge to master still publishes `:X.Y.Z`. If a normal PR or a dependency bump ever skips CI, the script is wrong: set the ticket back and fix it.

**Out of scope:** the Gradle CI for a code change, the cost of the master-push image build of a release (it publishes, so it must run), `chat-image` and `box-image` (same idea, left until this is proven).
