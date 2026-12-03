# INFRA-28 · The `:server:test` worker runs out of memory on a full local run

**Status:** `TODO`
**Type:** Bug Fix (tooling)
**Depends on:** none
**Filed:** 2026-12-02, found while closing SESSION-91: a full `./gradlew :server:test` on the dev machine (Windows) stopped producing output after about 1,120 tests; the log filled with `java.lang.OutOfMemoryError thrown from the UncaughtExceptionHandler` (RabbitMQ listener and `HttpClient` selector threads), the test worker sat at about 1.2 GB and the build never finished (it was stopped by hand after an hour). One test had also failed with an outbox count of 3 instead of 1 (`SessionShareIntegrationTest.aGroupSession_isShareableInAnyStatus`); the class passes when run alone, so that failure came from the broken run. The same suite passed in 6 minutes with the test worker's heap raised to 3 GB through a temporary Gradle init script (1,200 tests, no failure).

**What it is.** `server/build.gradle` sets no `maxHeapSize` for the `Test` task, so the worker uses Gradle's default (512 MB). The suite keeps many Spring contexts, Testcontainers clients and H2 databases alive in one worker, and a full run now needs more than that. This is the "local run hangs for tens of minutes" the root `CLAUDE.md` § Testing describes; that note blames stale daemon state and says `./gradlew --stop`, but an out of memory worker is a second cause that a stop does not fix.

**To decide at pickup.** Set `maxHeapSize` (about 2g to 3g) on the `Test` task, or `forkEvery` / context cache limits, and check what the `server-ci` workflow does today (its own heap, whether it has ever hit this). Add the out of memory cause to the Testing note and to `documentation/md/IT_OVERVIEW.md`. Check the heap actually used after the change so the number is not guessed.

**Out of scope:** reducing the number of integration test contexts, or splitting the suite.

**Tests:** a full `./gradlew :server:test` on the dev machine ends by itself with no `OutOfMemoryError` in the log.
