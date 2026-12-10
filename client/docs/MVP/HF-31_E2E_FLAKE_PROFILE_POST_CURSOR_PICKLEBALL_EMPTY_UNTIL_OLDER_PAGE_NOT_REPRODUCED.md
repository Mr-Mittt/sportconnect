# HF-31 · e2e flake (fixed): `profile-post-cursor.spec.ts` step "Pickleball: empty until the older page is loaded by cursor" failed once in CI (not reproduced)

**Status:** `DONE` (2026-12-10)
**Type:** Bug fix (e2e test, investigation)
**Depends on:** none
**Filed:** 2026-12-10, from the `client-ci` run of the CLIENT-SESSION-79 PR (the owner's report named only the failed step; the error text was not copied).

`e2e/flows/profile-post-cursor.spec.ts:11` ("Profile posts: Load more reads the next cursor page (B10/FEED-17)"), step 2 ("Pickleball: empty until the older page is loaded by cursor") failed in CI. The step clicks the Pickleball pill, then loops (`toPass`, 15 s) clicking "Load more" while it is visible and waiting for "Pickup game this weekend"; its own comment says the scroll sentinel fires the same fetch and can win the race.

Not related to CLIENT-SESSION-79 by inspection: the spec opens only the profile Posts tab; no session, comment or dialog code the ticket changed is rendered. Run locally on the ticket's branch, `--workers=1 --repeat-each=6`: **6 passed**.

**Do now:** nothing. **At the next failure:** copy the error and the call log (which of `Load more`, the pill click or the final `toHaveCount(1)` timed out), run it alone with `--repeat-each=10`, and compare the CI machine's speed (the sentinel race is timing-based).

**Out of scope:** the other flaky specs (HF-21, HF-26 to HF-30 are their own tickets).

**Tests:** the spec green in `--repeat-each=10` on CI.

## Cause and fix (2026-12-10)

CI then gave the error: line 21 (`'Pickup game this weekend'` `not.toBeVisible()`) failed on the first run and both retries, "visible". The Pickleball pill filters on the client, so its view is empty, which puts the scroll sentinel on screen; the sentinel fetches the older page at once, and on a fast machine the answer arrives before the "still empty" check. The spec's own comment knew the race for the later click but not for this check. Not related to CLIENT-SESSION-79 (profile Posts tab only).

Fix, in the spec only: `page.route` holds the older page's request (the one with `bottomId`) until the empty check has passed, then releases it. Local `--repeat-each=5`: 5 passed; with the release removed the spec fails, so the hold is what the test relies on.
