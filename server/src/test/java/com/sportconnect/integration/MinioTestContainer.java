package com.sportconnect.integration;

import java.time.Duration;
import java.util.List;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.containers.wait.strategy.WaitAllStrategy;
import org.testcontainers.utility.DockerImageName;

/**
 * One MinIO (S3) container for every media integration test in the JVM. Each test class used to start its own that nobody
 * stopped; after the U30 merge the full CI run lost the server mid-class (a 503 from confirm, then resets and broken pipes
 * on the next uploads), so the suite now holds one instead of one per class. The public bucket is readable without a signature
 * (production: the cdn. domain; dev: the compose minio-init). Its log goes to the test output when a request to it fails.
 *
 * <p>The wait is two conditions, not one. The Bitnami entrypoint first starts a TEMPORARY MinIO, configures it, stops it and only
 * then starts the real one (the log reads "Starting MinIO in background", "Stopping MinIO", then "** Starting MinIO **"). The health
 * endpoint answers 200 from the temporary one, about five seconds before the swap (measured 2026-12-15: 200 after 0.4 s, "Stopping
 * MinIO" 5 s later), so a health wait alone lets the tests start inside the swap: on a loaded CI runner the first confirm got a 503 and
 * the next uploads were reset (the U30 and MEDIA-3 CI failures). The log line of the real start comes first, then the health check.
 */
final class MinioTestContainer {

    static final String PUBLIC_BUCKET = "sc-media-public";
    static final String PRIVATE_BUCKET = "sc-media-private";

    private static final String MC = "/opt/bitnami/minio-client/bin/mc alias set local http://localhost:9000 minioadmin minioadmin "
            + ">/dev/null && /opt/bitnami/minio-client/bin/mc ";

    private static final GenericContainer<?> MINIO =
            new GenericContainer<>(DockerImageName.parse("bitnamilegacy/minio:2025.7.23-debian-12-r5"))
                    .withEnv("MINIO_ROOT_USER", "minioadmin")
                    .withEnv("MINIO_ROOT_PASSWORD", "minioadmin")
                    .withExposedPorts(9000)
                    .waitingFor(new WaitAllStrategy()
                            .withStrategy(Wait.forLogMessage(".*\\*\\* Starting MinIO \\*\\*.*\\s", 1))
                            .withStrategy(Wait.forHttp("/minio/health/live").forPort(9000).forStatusCode(200))
                            .withStartupTimeout(Duration.ofSeconds(120)));

    static {
        MINIO.start();
        try {
            for (String bucket : List.of(PUBLIC_BUCKET, PRIVATE_BUCKET)) {
                MINIO.execInContainer("sh", "-c", MC + "mb --ignore-existing local/" + bucket);
            }
            MINIO.execInContainer("sh", "-c", MC + "anonymous set download local/" + PUBLIC_BUCKET);
        } catch (Exception e) {
            throw new IllegalStateException("Could not create the test buckets", e);
        }
    }

    private MinioTestContainer() {
    }

    static String endpoint() {
        return "http://" + MINIO.getHost() + ":" + MINIO.getMappedPort(9000);
    }

    /** What the container says and whether it is still running: attach to a failure so a dead server is told from a bad request. */
    static String diagnostics() {
        return "MinIO running=" + MINIO.isRunning() + "\n" + MINIO.getLogs();
    }
}
