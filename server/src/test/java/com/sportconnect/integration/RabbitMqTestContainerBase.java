package com.sportconnect.integration;

import java.time.Duration;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * Real-RabbitMQ setup for the (currently few) integration tests that need a reachable broker —
 * same container-lifecycle shape as {@link RedisTestContainerBase} (a plain static field started
 * once per test JVM run, not the {@code @Testcontainers}/{@code @Container} JUnit5 extension), but
 * deliberately positioned differently: this extends {@link BaseIT} (getting Redis, MockMvc, and
 * the auth helpers for free), rather than {@code BaseIT} extending this. A test extends this class
 * specifically — not {@code BaseIT} directly — when it needs real RabbitMQ. Keeping this out of
 * {@code BaseIT}'s own hierarchy matters because a {@code @DynamicPropertySource} method only runs
 * once its declaring class is loaded: if this container lived in {@code BaseIT}'s ancestry, every
 * IT test in the suite would force-load it and start a broker most of them never use.
 */
public abstract class RabbitMqTestContainerBase extends BaseIT {

    private static final GenericContainer<?> RABBITMQ =
            new GenericContainer<>(DockerImageName.parse("rabbitmq:3-management-alpine"))
                    .withExposedPorts(5672)
                    // Wait for the broker itself, not for the port. The default wait only probes the mapped port, and Docker's port
                    // proxy accepts a connection before RabbitMQ is up: a connection made right after start() can fail in the AMQP
                    // handshake (IOException / "connection error"). A class that publishes at once then fails every test, all together
                    // (CI: 13 failures in SessionEventsConsumerIntegrationTest). Reproduced with a throwaway test: the default wait
                    // failed the first connect in 1 of 3 starts, this wait in none. Same reason, and same wait, as
                    // RabbitMqStompTestContainerBase.
                    .waitingFor(Wait.forLogMessage(".*Server startup complete.*", 1))
                    .withStartupTimeout(Duration.ofSeconds(120));

    static {
        RABBITMQ.start();
    }

    @DynamicPropertySource
    static void rabbitMqProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.rabbitmq.host", RABBITMQ::getHost);
        registry.add("spring.rabbitmq.port", () -> RABBITMQ.getMappedPort(5672));
    }
}
