# HF-27 · e2e flake: `locale.spec.ts` "LocationPicker renders Vietnamese copy under a stored vi locale" times out clicking the "Chọn địa điểm…" menu item (it is detached from the DOM and the click retries until the 30 s timeout)

**Status:** `TODO`
**Type:** Bug fix (e2e test, cause not found)
**Depends on:** none (related, not a duplicate: HF-25 fixed this same test's stale names and an intercepted click; this is a different failure of the same test)
**Filed:** 2026-12-03, found in the full `e2e` run of C13 slice 2 (276 passed, 1 failed, 17.5 minutes, two workers), then measured alone.

`e2e/flows/locale.spec.ts:187` fails at line 200, `page.getByRole('menuitem', { name: 'Chọn địa điểm…' }).click()`: Playwright resolves the menu item, waits for it to be stable, and the log says "element was detached from the DOM, retrying" until the 30 000 ms test timeout. It is intermittent and **not caused by C13**: run alone with `--workers=1 --retries=0 --repeat-each`, sport-19 without any C13 change failed 2 of 12 (an earlier 6 of 6 was luck), the C13 branch 6 of 15 (slice 1 alone 2 of 6, the full branch 3 of 6 and 1 of 3). The gap between the two (about 11% against 40%) is too small to show that C13 changes the rate, and not small enough to rule it out; it is worth re-measuring with more runs once the cause is known.

A guess, not verified: the create-session dialog's dropdown re-renders (a parent update remounts the menu) between Playwright finding the item and clicking it, so the element it holds is replaced; HF-26 (`friends-journey`, a list that re-renders after a debounced search) looks like the same family.

**Out of scope:** the other flaky specs (HF-21, HF-26 are their own tickets).

**Tests:** the spec green 20 of 20 alone with `--retries=0 --repeat-each=20`.
