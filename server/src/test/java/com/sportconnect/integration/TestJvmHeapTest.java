package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import static org.junit.jupiter.api.Assumptions.assumeFalse;

import org.junit.jupiter.api.Test;

/**
 * The integration suite builds about fifty distinct Spring contexts and Spring caches them all in one JVM. With Gradle's default
 * 512 MB test heap CI failed with {@code Java heap space} while building a context ({@code jvmInfoMetrics}); Spring then refuses every
 * later test of that context ("ApplicationContext failure threshold (1) exceeded"), so the failure showed up in a different, unrelated
 * class each run (Swagger, RabbitMQ consumers, share, backfill...). {@code maxHeapSize} in server/build.gradle fixes it; this pins it.
 * Not a Spring test on purpose: it must not need a context to report the heap. A run with {@code -PtestHeap=...} (a local experiment on a
 * machine short of memory) sets {@code test.heap.overridden} and the check steps aside: it pins the default CI relies on.
 */
class TestJvmHeapTest {

    @Test
    void theTestJvmHasRoomForTheSpringContextCache() {
        assumeFalse(Boolean.getBoolean("test.heap.overridden"), "a local -PtestHeap override");
        long maxMb = Runtime.getRuntime().maxMemory() / (1024 * 1024);
        assertThat(maxMb).as("max heap of the test JVM in MB (server/build.gradle maxHeapSize)").isGreaterThanOrEqualTo(1500);
    }
}
