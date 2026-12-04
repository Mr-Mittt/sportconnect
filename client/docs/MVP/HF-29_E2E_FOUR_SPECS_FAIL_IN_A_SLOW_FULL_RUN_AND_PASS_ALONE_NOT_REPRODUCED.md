# HF-29 · e2e: four specs failed in a slow full run (28.6 minutes) and pass alone (17 of 17): find the cause if it happens again (not reproduced)

**Status:** `TODO`
**Type:** Bug fix (e2e test, investigation)
**Depends on:** none
**Filed:** 2026-12-04, found in the full `e2e` run of C13 slice 7 (277 specs, two workers, no retries: **273 passed, 4 failed in 28.6 minutes**; the usual full run takes about 17 minutes).

The four failures, each in a different place and none about times:
- `group-errors.spec.ts:79` ("the same failure in vi"): `Test timeout of 30000ms exceeded` waiting for the Pickleball pill in the "Bộ lọc môn thể thao" group.
- `group-errors.spec.ts:105` ("Invite friend shows the member-invites-disabled error ..."): `page.unroute: Target page, context or browser has been closed` at `e2e/mocks/keycloakStub.ts:107` (the `finally` of a stub after its test had already timed out).
- `session-results.spec.ts:11` step 1: the "Results (0)" button of the "Sunday pickup run" dialog not found within 5 s.
- `session-ranked-games.spec.ts:10` step 1: the "Results (3)" button of the same dialog not found within 5 s.

The same three spec files run alone, one worker, no retries, right afterwards: **17 passed in 2.4 minutes**. The run that failed was slow (28.6 against about 17 minutes): the machine was short of memory (Claude Code had killed two background runs for it earlier the same session), so the likeliest cause is the load, a 30 s test timeout and a 5 s expectation missed on a starved machine. Not verified, and the fixtures build "today" from the host clock, so a date or time-of-day dependence (the run was at 07:17 to 07:45 local, just after midnight UTC) is the other thing to rule out (compare HF-23).

Do now: nothing. At the next failure, note the time of day and the machine's load, run the spec alone with `--repeat-each=10`, and compare with the same run after changing the machine clock.

**Out of scope:** the other flaky specs (HF-21, HF-26, HF-27, HF-28 are their own tickets).

**Tests:** the three spec files green in a full two-worker run on an idle machine.
