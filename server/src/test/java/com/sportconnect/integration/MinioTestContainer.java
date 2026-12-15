package com.sportconnect.integration;

import java.time.Duration;
import java.util.List;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * One MinIO (S3) container for every media integration test in the JVM. Each test class used to start its own that nobody
 * stopped; after the U30 merge the full CI run lost the server mid-class (a 503 from confirm, then resets and broken pipes
 * on the next uploads), so the suite now holds one instead of one per class. The public bucket is readable without a signature
 * (production: the cdn. domain; dev: the compose minio-init). Its log goes to the test output when a request to it fails.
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
                    .waitingFor(Wait.forHttp("/minio/health/live").forPort(9000).forStatusCode(200)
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
