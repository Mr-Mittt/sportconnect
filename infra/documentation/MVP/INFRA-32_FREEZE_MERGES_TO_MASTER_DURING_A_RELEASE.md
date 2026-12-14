# INFRA-32 · Freeze merges to `master` between cutting a release and merging it

**Status:** `TODO`
**Type:** Process / repository settings
**Depends on:** none (related: INFRA-30, INFRA-24)
**Filed:** 2026-12-14, owner decision while cutting server 0.7.0 and client 0.6.0.

## Why

A release PR changes only versions, notes and docs, so `server-ci` and `client-ci` skip it (INFRA-30), and `server-ci` never matches a version-only diff at all. The image is built from the merge commit of `master`, and its quality rests on **the last CI run on `master`**. If another PR lands on `master` between the release branch being cut and the release merge, the release ships code that no CI run on `master` has finished or passed yet.

## Decision (owner, 2026-12-14)

- Keep the last CI on `master` as the source of trust for a release; do not add a test run to the release PR.
- **Freeze merging to `master`** for the window between cutting the release branch and merging the release PR.
- **Pull-request builds must not be blocked**: a PR still builds and tests while the freeze is on; only the merge is held.
- Not wanted: disabling `server-ci` / `client-ci`, or a variable that skips CI. Manual runs (`workflow_dispatch`) stay possible.

## What to build (to be scoped when picked up)

1. A way to turn the freeze on and off that does not stop PR checks: a repository ruleset or branch protection setting that blocks merging (for example a required status check that only the release flow can satisfy, or a toggle of the merge button), chosen after checking what the repository plan offers. Record who can toggle it.
2. The `/release` flow and `PRODUCTION_DEPLOYMENT_GUIDE.md` § 15 say when to turn it on (when the release branch is pushed) and off (after the release merge and the image runs, or when the release is abandoned), and what to check before the merge: the latest `server-ci` and `client-ci` runs on `master` are green and finished.
3. Optional, decide then: a check in the image workflows that refuses to publish a release when the latest CI run on `master` for a code commit is red or still running.

## Out of scope

Blocking pull-request CI; rate limits; changing what CI runs on a release PR (INFRA-30).

**Tests:** the setting cannot be proven from the repo; prove it by trying to merge a throwaway PR while the freeze is on and again after it is off, and record the result (owner's word or a pasted screen) in the production guide.
