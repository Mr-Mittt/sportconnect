package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * MEDIA-3 (CI failure of the group picture IT): the shared MinIO must be the REAL server, not the temporary one the Bitnami entrypoint
 * runs while it configures itself. The log reads "Starting MinIO in background", "Stopping MinIO", then "** Starting MinIO **"; the
 * health endpoint answers 200 from the temporary server about five seconds before that, so a health-only wait handed the tests a
 * server that was about to be stopped. Right after the holder is initialised the real start must already be in the log, after the stop.
 */
class MinioTestContainerTest {

    @Test
    void theContainerIsReadyOnlyAfterTheTemporarySetupServerWasStoppedAndTheRealOneStarted() {
        String log = MinioTestContainer.diagnostics();

        int stopped = log.indexOf("Stopping MinIO");
        int realStart = log.indexOf("** Starting MinIO **");

        assertThat(stopped).as("the setup phase's stop is in the log").isNotNegative();
        assertThat(realStart).as("the real server's start is in the log by the time the holder is ready").isGreaterThan(stopped);
        assertThat(log).startsWith("MinIO running=true");
    }
}
