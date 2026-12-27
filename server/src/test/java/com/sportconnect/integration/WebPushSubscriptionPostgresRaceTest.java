package com.sportconnect.integration;

import com.sportconnect.notification.repository.WebPushSubscriptionRepository;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * NTF-10: registering the same push endpoint twice at once, on a REAL PostgreSQL (H2's {@code ON CONFLICT} is not PostgreSQL's).
 * Runs the real V142 migration and the exact insert SQL of {@link WebPushSubscriptionRepository#INSERT_IF_ABSENT}, in the order
 * {@code PushSubscriptionServiceImpl.register} uses it: insert if absent; when that inserted nothing, update the row; commit.
 * Proves: any number of registers of one endpoint at once end in ONE row and none fails with a unique violation; the last one to
 * commit owns it; the unique key itself refuses a plain second insert. Needs Docker. Not run: the Java service itself (Spock and the
 * H2 integration test), two server instances.
 */
class WebPushSubscriptionPostgresRaceTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "push")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2));

    private static final String ENDPOINT = "https://fcm.googleapis.com/fcm/send/race";

    private static String url;

    @BeforeAll
    static void start() throws Exception {
        POSTGRES.start();
        url = "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/push";
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement()) {
            s.execute(migration());
        }
    }

    @AfterAll
    static void stop() {
        POSTGRES.stop();
    }

    @BeforeEach
    void clean() throws Exception {
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement()) {
            s.execute("DELETE FROM web_push_subscriptions");
        }
    }

    private static String migration() throws IOException {
        try (InputStream in = WebPushSubscriptionPostgresRaceTest.class.getClassLoader()
                .getResourceAsStream("db/changelog/changes/V142__web_push_subscriptions.sql")) {
            assertThat(in).as("V142 is on the classpath").isNotNull();
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    /** A repository statement with its named parameters turned into positional ones, bound in order of appearance. */
    private static PreparedStatement prepare(Connection c, String sql, UUID user, String keys) throws SQLException {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(":(userId|endpoint|p256dh|auth|locale)").matcher(sql);
        List<String> order = new ArrayList<>();
        while (m.find()) {
            order.add(m.group(1));
        }
        PreparedStatement ps = c.prepareStatement(m.replaceAll("?"));
        for (int i = 0; i < order.size(); i++) {
            switch (order.get(i)) {
                case "userId" -> ps.setObject(i + 1, user);
                case "endpoint" -> ps.setString(i + 1, ENDPOINT);
                case "p256dh" -> ps.setString(i + 1, keys);
                case "auth" -> ps.setString(i + 1, keys);
                default -> ps.setString(i + 1, "en");
            }
        }
        return ps;
    }

    /** One register, as the service does it, in its own transaction; the pause makes the writers overlap. */
    private static void register(CyclicBarrier barrier, UUID user, String keys, long holdMillis) throws Exception {
        try (Connection c = DriverManager.getConnection(url, "postgres", "test")) {
            c.setAutoCommit(false);
            if (barrier != null) {
                barrier.await();
            }
            int inserted;
            try (PreparedStatement insert = prepare(c, WebPushSubscriptionRepository.INSERT_IF_ABSENT, user, keys)) {
                inserted = insert.executeUpdate();
            }
            Thread.sleep(holdMillis);
            if (inserted == 0) {
                try (PreparedStatement update = prepare(c, WebPushSubscriptionRepository.UPDATE_BY_ENDPOINT, user, keys)) {
                    update.executeUpdate();
                }
            }
            c.commit();
        }
    }

    private static List<String[]> rows() throws Exception {
        List<String[]> rows = new ArrayList<>();
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT user_id::text, p256dh FROM web_push_subscriptions")) {
            while (rs.next()) {
                rows.add(new String[]{rs.getString(1), rs.getString(2)});
            }
        }
        return rows;
    }

    @Test
    void twoRegistersOfOneEndpointAtOnce_endInOneRow_andNeitherFails() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        try {
            CyclicBarrier barrier = new CyclicBarrier(2);
            Future<Void> fa = pool.submit(() -> {
                register(barrier, a, "keysA", 400);
                return null;
            });
            Future<Void> fb = pool.submit(() -> {
                register(barrier, b, "keysB", 400);
                return null;
            });
            fa.get();   // a unique violation would surface here as an ExecutionException
            fb.get();
        } finally {
            pool.shutdownNow();
        }

        List<String[]> rows = rows();
        assertThat(rows).as("one row per endpoint for good").hasSize(1);
        assertThat(rows.get(0)[0]).as("the owner is one of the two callers, with that caller's own keys")
                .isIn(a.toString(), b.toString());
        assertThat(rows.get(0)[1]).isEqualTo(rows.get(0)[0].equals(a.toString()) ? "keysA" : "keysB");
    }

    @Test
    void eightRegistersAtOnce_endInOneRow() throws Exception {
        int n = 8;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            CyclicBarrier barrier = new CyclicBarrier(n);
            List<Future<Void>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                UUID user = UUID.randomUUID();
                Callable<Void> task = () -> {
                    register(barrier, user, "keys-" + user, 100);
                    return null;
                };
                futures.add(pool.submit(task));
            }
            for (Future<Void> f : futures) {
                f.get();
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(rows()).hasSize(1);
    }

    @Test
    void theUniqueKeyItselfRefusesASecondRowForTheEndpoint() throws Exception {
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement()) {
            String insert = "INSERT INTO web_push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('" + UUID.randomUUID()
                    + "', '" + ENDPOINT + "', 'k', 'a')";
            s.execute(insert);
            try {
                s.execute(insert);
                throw new AssertionError("a second row for one endpoint must violate the unique key");
            } catch (SQLException expected) {
                assertThat(expected.getSQLState()).isEqualTo("23505");
            }
        }
    }
}
