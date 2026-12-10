# NTF-7 · Find and fix the flaky SessionEventsConsumerIntegrationTest

**Status:** `DONE` (2026-12-10) · **Type:** Testing (flaky test), low priority · **Depends on:** none

**Filed:** 2026-10-23, from the A29 PR (#362) CI run. `SessionEventsConsumerIntegrationTest > redeliveredMessage_isDedupedAndDoesNotDoubleCountTheAggregation()` failed, together with some of the cases after it, and was green on re-run. A29 touches no Spring module, so it was unrelated. This is the second time: `documentation/md/IT_OVERVIEW.md` already lists the class as locally flaky (SESSION-22), and NTF-3 saw an unrelated failure in it. The owner chose to file this rather than keep re-running.

## What

Find the root cause and fix it, so the class stops failing intermittently in CI. Two hypotheses, neither tested, from reading the test:

1. **Dedup race.** The test publishes the same `messageId` twice. If the listener runs more than one consumer, both copies might get past the dedup check before either marker row is written, which would give 2 notifications or `actorCount == 2`. NTF-2 replaced the dedup with `ProcessedMessageRepository.insertIfAbsent`, which should make this safe. Check that it really is, with concurrent consumers.
2. **Timeout.** Every case waits at most 10 s. The first message into a freshly started RabbitMQ container on a loaded runner may take longer, and the cases after it fail on the backlog.

Pickup starts by getting the real assertion text from a failing CI log. `Expecting actual: []` points at hypothesis 2, and a size or `actorCount` of 2 points at hypothesis 1. Then explain the root cause and get sign-off before changing anything. A fix may live in the test (wait for the listener to be ready, a longer or readiness-based await) or in the consumer, depending on the cause.

## Occurrence 3 (2026-12-10, scope change)

The server + client 0.6.0 / 0.5.0 release PR failed in CI on `sessionLikeEvents_aggregateOnOneRow_reopenWhenRead_andCountDownOnUnlike()`: two likes published back to back (A, then B) and `actorIds` asserted `[B, A]`; CI got `[A, B]` (row, count and dedup all fine). The release changed no like code, and the same code was green before. A third kind of failure, not covered by the two hypotheses above:

3. **Redelivery reorders the two events.** The listener is a single consumer, so order only flips if A's first attempt fails and Spring AMQP requeues it behind B (already delivered). The test asserts the newest-first list, which depends on that order. Untested: what made A fail the first time (the CI log line `Execution of Rabbit message listener failed` would show it).

Test-side fix planned: publish A, await `actorCount == 1`, then publish B. The two earlier hypotheses are still open. Priority raised from low (three occurrences) and picked up for the next release.

## Out of scope

Other flaky ITs; changing the dedup design beyond what the root cause needs; the RabbitMQ container base class for other tests, unless the root cause is there.

**Tests:** the class itself is the test. Prove the fix by running it repeatedly (for example 20 times in a loop) and check the result XML, and mutation-check the fix if it is a consumer change.

## Implementation summary (2026-12-10)

**Design (approved plan):** test-side fix only, for the third kind of failure (occurrence 3). In `sessionLikeEvents_aggregateOnOneRow_reopenWhenRead_andCountDownOnUnlike` the second like is published only after the first one's row shows `actorCount == 1`, so the newest-first `[B, A]` assertion no longer depends on the order two back-to-back messages are consumed in. No production code changed: the product has no ordering guarantee between two different people's likes.

**What was built:** 7 lines in `SessionEventsConsumerIntegrationTest.java` (an `await` between the two `publish` calls, with a comment saying why). No server release note (test only).

**Verification:** the class run 5 times in a row (`cleanTest` + `test --tests`), each 15 tests, 0 failures, 0 errors (result XML read, five distinct start times). **Not proven:** that the race is gone. It fails rarely (3 times in months), and 5 green runs cannot show that; the old test could not be made to fail on demand either, so a mutation check of the wait (remove it, see red) was not possible. What the fix guarantees is by construction: B is published after A is stored, so no redelivery of A can come after B.

**Not reproduced, still open:** hypotheses 1 (dedup race with concurrent consumers) and 2 (10 s timeout on a cold broker) are untouched; the root cause of A's failed first attempt in occurrence 3 is unknown (the CI log was not available). If this class fails again with a different assertion, reopen this ticket with the log line `Execution of Rabbit message listener failed`.
