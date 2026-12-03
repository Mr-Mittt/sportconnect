# HF-26 · e2e flake: `friends-journey.spec.ts` step 4 cannot find "Send a friend request" after clicking a directory result

**Status:** `TODO`
**Type:** Bug fix (e2e test, cause not found)
**Depends on:** none
**Filed:** 2026-12-03, found in the full `e2e` run of CLIENT-SESSION-56 (275 passed, 1 failed, 18.2 minutes, two workers).

`e2e/flows/friends-journey.spec.ts:13` ("Friends page — rail sections, search, directory search + send request, accept an incoming request") failed in step 4, at `page.getByRole('button', { name: 'Send a friend request' })` (`toBeVisible`, 5 s: "element(s) not found") after `page.getByText('Owen Clarke').click()` on the directory result. **Alone it is flaky too:** 1 passed and 1 failed in a run of two, then 4 of 4 passed, so 5 of 6. The CLIENT-SESSION-56 diff does not touch the Friends page, its mocks or anything it renders, so it is not caused by it; it was **not** compared against the commit before (a worktree run was not done).

A guess, not verified: the click on the result text lands while the directory list is still re-rendering after the debounced search (the list shows the "Matches for" heading before the result row is stable), so the click misses and the friend card never opens. To do: reproduce with `--repeat-each=10 --workers=1 --retries=0`, look at the trace of a failure, then wait for the opened card (not only the heading) before asserting.

**Out of scope:** the other e2e specs (HF-21, HF-23, HF-24 are their own tickets).

**Tests:** the spec green 10 of 10 alone with `--retries=0`.
