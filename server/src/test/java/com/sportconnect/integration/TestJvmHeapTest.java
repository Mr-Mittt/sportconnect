package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * The integration suite builds about fifty distinct Spring contexts and Spring caches them all in one JVM. With Gradle's default
 * 512 MB test heap CI failed with {@code Java heap space} while building a context ({@code jvmInfoMetrics}); Spring then refuses every
 * later test of that context ("ApplicationContext failure threshold (1) exceeded"), so the failure showed up in a different, unrelated
 * class each run (Swagger, RabbitMQ consumers, share, backfill...). {@code maxHeapSize} in server/build.gradle fixes it; this pins it.
 * Not a Spring test on purpose: it must not need a context to report the heap.
 */
class TestJvmHeapTest {

    @Test
    void theTestJvmHasRoomForTheSpringContextCache() {
        long maxMb = Runtime.getRuntime().maxMemory() / (1024 * 1024);
        assertThat(maxMb).as("max heap of the test JVM in MB (server/build.gradle maxHeapSize)").isGreaterThanOrEqualTo(1500);
    }
}
