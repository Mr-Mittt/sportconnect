# HF-23 · The group Sessions tab e2e breaks on the 2nd of every month

**Status:** `TODO`
**Type:** Bug fix (test only)
**Depends on:** none
**Filed:** 2026-12-02, found in the full e2e run of CLIENT-GROUP-GEO-1: `group-sessions-tab.spec.ts` step 5 passed on 2026-12-01 on the same code and failed on 2026-12-02, alone and in the suite, with a diff that never touches the Sessions tab.

Step 5 ("History: opens on yesterday's month ...") expects a History row for every day of yesterday's month up to yesterday, with at least one **zero** day to expand (`getByRole('button', { name: /^Expand .*\(0\)$/ }).first().click()`). On the **2nd** of a month yesterday is the 1st, so the month has one row and no zero day: the click waits until the 30 s timeout. The test computes its dates from the real clock (`daysAgo`, `lastDayShown`), so it also depends on the day of the week through `lastWeekShown`. It will fail again on the 2nd of every month.

Fix: make the zero-day part conditional the way `lastWeekShown` already is (skip it when yesterday is the 1st), or pin the clock for this spec (the mock clock helpers in `src/shared/lib/mockClock.ts`). Check the same spec's other steps for the same assumption.

**Out of scope:** the app's History behaviour (it is right: one row on the 1st).
