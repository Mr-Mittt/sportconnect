# Post-release checklist

What to do after a release PR (`/release`) is merged and the owner has deployed it. Written after client 0.9.0 (2026-12-18), the first release that followed a `BASELINE-UPDATE-<n>` close. The release itself is `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` § 15; this list is only what comes after it.

## 1. Verify the release landed (Claude, on "it's merged")

1. `git fetch origin --prune`; `git branch -r --contains <release commit>` must list `origin/master`.
2. The tag exists on the remote: `git ls-remote --tags origin <component>-v<X.Y.Z>`.
3. Cleanup (CLAUDE.md § "When the user says a ticket/PR is merged"): `git checkout master`, `git merge --ff-only origin/master`, `git branch -d <release branch>` (lowercase `-d`). Leave other branches alone.

## 2. Owner: deploy and report

Promote each released image (Actions, promote), then run `sportconnect-deploy` (server, chat, client) or `sportconnect-setup` (box) on the box, doing the release's "Manual actions on the box" first. Check the image run's Summary says `release: true`. Tell Claude the result in words ("deployment is good"); that sentence is the source for the next step, and the guide says it is the owner's word, not a check Claude ran.

## 3. Record it in the deployment guide

Add one row to the **Change history** table of `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` (newest at the bottom): date, `Release: <components and versions>`, the PR number, the tags and the commit they point at, "deployed (owner's word: …)", and every manual step that was **not** reported as run, marked "not run yet as far as this guide knows". Then `grep` the guide for the old version numbers (rule 2 of the guide's maintenance rules) and fix any sentence that still states them.

## 4. Close the loose ends

- **Baseline ticket:** the release's `BASELINE-UPDATE-<n>` is closed (a `client-visual` run without `update-baselines` was green) and `BASELINE-UPDATE-<n+1>` is filed. A client ticket merged after the release adds its row to the new one.
- **INFRA-15:** the first real runs of the pipelines are recorded there; add the result of this one if it is still open.
- **Tickets waiting for a device check** (for example a phone-only fix): close them on the owner's word, with the date, as the ticket's `Status` line.
- **Stashes and scratch branches** kept "for reference" during the work (a shelved variant, for example): drop them once the release is out, after asking.

## 5. What a release does not do

`/release` never merges, never touches `master` and never creates a tag; the image workflow tags on merge. A hand step on the box (OCI console, DNS, Keycloak realm scripts) is recorded in the guide in the same change as the step, not here.
