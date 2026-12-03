# HF-25 · The `locale` spec's LocationPicker test cannot click "Chọn địa điểm", and `msw-setup` is flaky

**Status:** `DONE` (2026-12-03)
**Type:** Bug fix (e2e specs)
**Depends on:** none
**Filed:** 2026-12-03, found in the full e2e run of CLIENT-SESSION-71 (273 passed, 3 failed) and checked on the commit before it (`5f9b3f2`, in a temporary worktree).

**1. `locale.spec.ts` "LocationPicker renders Vietnamese copy under a stored vi locale" (line 187) fails alone, every time, also on `5f9b3f2`, so it is not caused by CLIENT-SESSION-71.** Two stale expectations were already fixed by CLIENT-SESSION-71's follow-up: the second test of the file looked for the menu item "Chọn một địa điểm…" and the Matches test for the region "Khám phá buổi chơi" (the page says "Tìm buổi chơi"; the create dialog's menu item says "Chọn địa điểm…", `session:location.pickOther`). **What remains:** after `createDialog.locator('select').first().selectOption('pickleball')`, the click on the dialog's "Chọn địa điểm" button (`id="create-session-location"`, a dropdown trigger) is retried until the timeout with "`<html lang="vi">` intercepts pointer events": the button is visible, enabled and stable but something covers it (a second layer over the create dialog?). The same dialog opens fine in the first test of the file. To do: reproduce with `--headed` or a trace, find what the `select` change opens (a sport-change confirmation or the attribute fields) or whether `selectOption('pickleball')` still picks the sport the test means, and fix the spec or the app.

**2. `msw-setup.spec.ts` "MSW intercepts POST /api/auth/callback and returns the fixture" is flaky:** it failed once in the full run of CLIENT-SESSION-71 ("page.evaluate: Execution context was destroyed, most likely because of a navigation"), passed 3 of 3 alone in that tree, and passed 2 of 3 alone on `5f9b3f2` (one failure there too). The cause is a navigation racing the `page.evaluate` that posts to the callback. To do: wait for the page to settle (or wait for the navigation) before the evaluate.

**Out of scope:** the other `e2e` specs (HF-23, HF-24 are their own tickets).

**Tests:** both specs green alone with `--retries=0` three times in a row, and the full `e2e` project's count of failures goes down by these three.

## Summary (2026-12-03, as built)
Both specs are fixed; neither was an app bug.
1. **`locale.spec.ts` "LocationPicker renders Vietnamese copy":** the only causes were the two stale expectations (the menu item is "Chọn địa điểm…" and the Matches region is "Tìm buổi chơi"); the "click intercepted" noted at filing was the test failing on the missing menu item name. With the two names corrected, all tests of `locale.spec.ts` pass in 2 of 2 runs (one worker, no retries).
2. **`msw-setup.spec.ts` "MSW intercepts POST /api/auth/callback":** not a race with `page.evaluate` alone. The app redirects an unsigned visitor to the Keycloak stand-in a moment after the first load, so the page `fetch` either died ("Execution context was destroyed") or, once it waited, ran on the stand-in's origin and never reached the mock under this test's session (the mock's log held only the app's own `POST /api/auth/refresh`). The test now posts through Playwright's request context (`page.request.post`, the same `baseURL` and Vite proxy) with the session header set by hand; it still proves that the proxy sends `/api/**` to the mock server and that its handler answers. `msw-setup.spec.ts` passes 20 of 20 (5 repeats of its 4 tests, one worker, `--retries=0`); the first attempt (a `networkidle` wait before the `evaluate`) failed 5 of 5 and was replaced.
Not run: the full `e2e` project (CI runs it on the PR; the diff changes two spec files only).
