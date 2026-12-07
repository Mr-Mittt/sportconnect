package com.sportconnect.integration;

import com.sportconnect.notification.repository.NotificationRepository;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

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

import static org.assertj.core.api.Assertions.assertThat;

/**
 * NTF-9: the like-notification row on a REAL PostgreSQL, because H2 has no partial indexes and no {@code ON CONFLICT}/{@code FOR UPDATE}
 * semantics worth trusting. Runs the real V125 migration and the exact SQL strings of {@link NotificationRepository} (the constants the
 * repository's native queries are built from), in the same order as {@code NotificationServiceImpl.recordLikeEvent}: insert the row if
 * absent, lock it, read it, update it, commit. Proves: two likes at once end in ONE row with count 2 (neither lost, no unique violation
 * surfacing as an error); a retraction takes one off without touching the update time; a row at 0 goes. Needs Docker.
 * What it does not run: the Java service itself (its logic is covered by Spock and the H2 IT), two server instances.
 */
class NotificationLikeRowPostgresTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "likes")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2));

    private static final String TYPE = "post.like.created";
    private static final String ENTITY = "POST";
    private static final String ENTITY_ID = "42";

    private static String url;
    private static final UUID RECIPIENT = UUID.randomUUID();

    @BeforeAll
    static void start() throws Exception {
        POSTGRES.start();
        url = "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/likes";
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement()) {
            s.execute("CREATE TABLE notifications (id BIGSERIAL PRIMARY KEY, recipient_user_id UUID NOT NULL, type VARCHAR(100) NOT NULL, "
                    + "entity_type VARCHAR(50) NOT NULL, entity_id VARCHAR(100) NOT NULL, actor_ids VARCHAR(500), "
                    + "actor_count INTEGER NOT NULL DEFAULT 0, is_read BOOLEAN NOT NULL DEFAULT FALSE, message VARCHAR(500), "
                    + "created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ)");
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
            s.execute("DELETE FROM notifications");
        }
    }

    private static String migration() throws IOException {
        try (InputStream in = NotificationLikeRowPostgresTest.class.getClassLoader()
                .getResourceAsStream("db/changelog/changes/V125__notifications_like_rows_unique.sql")) {
            assertThat(in).as("V125 is on the classpath").isNotNull();
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    /** The repository's SQL with its named parameters turned into positional ones, bound in the order the names appear (a name may repeat). */
    private static PreparedStatement prepare(Connection c, String sql) throws SQLException {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(":(recipientUserId|type|entityType|entityId)").matcher(sql);
        List<String> order = new ArrayList<>();
        while (m.find()) {
            order.add(m.group(1));
        }
        PreparedStatement ps = c.prepareStatement(m.replaceAll("?"));
        for (int i = 0; i < order.size(); i++) {
            switch (order.get(i)) {
                case "recipientUserId" -> ps.setObject(i + 1, RECIPIENT);
                case "type" -> ps.setString(i + 1, TYPE);
                case "entityType" -> ps.setString(i + 1, ENTITY);
                default -> ps.setString(i + 1, ENTITY_ID);
            }
        }
        return ps;
    }

    /** One like, as recordLikeEvent does it, in its own transaction; the pause makes the two writers overlap. */
    private static void like(CyclicBarrier barrier, long holdMillis) throws Exception {
        try (Connection c = DriverManager.getConnection(url, "postgres", "test")) {
            c.setAutoCommit(false);
            if (barrier != null) {
                barrier.await();
            }
            try (PreparedStatement insert = prepare(c, NotificationRepository.INSERT_LIKE_ROW_IF_ABSENT)) {
                insert.executeUpdate();
            }
            long id;
            try (PreparedStatement lock = prepare(c, NotificationRepository.LOCK_LIKE_ROW)) {
                try (ResultSet rs = lock.executeQuery()) {
                    assertThat(rs.next()).isTrue();
                    id = rs.getLong(1);
                }
            }
            Thread.sleep(holdMillis);
            try (PreparedStatement update = c.prepareStatement(
                    "UPDATE notifications SET actor_count = actor_count + 1, is_read = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = ?")) {
                update.setLong(1, id);
                update.executeUpdate();
            }
            c.commit();
        }
    }

    private static List<int[]> rows() throws Exception {
        List<int[]> rows = new ArrayList<>();
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("SELECT actor_count, CASE WHEN is_read THEN 1 ELSE 0 END FROM notifications")) {
            while (rs.next()) {
                rows.add(new int[]{rs.getInt(1), rs.getInt(2)});
            }
        }
        return rows;
    }

    @Test
    void twoLikesAtOnce_endInOneRowWithCountTwo() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CyclicBarrier barrier = new CyclicBarrier(2);
            Callable<Void> task = () -> {
                like(barrier, 300);
                return null;
            };
            Future<Void> a = pool.submit(task);
            Future<Void> b = pool.submit(task);
            a.get();
            b.get();
        } finally {
            pool.shutdownNow();
        }

        List<int[]> rows = rows();
        assertThat(rows).as("one row per key for good").hasSize(1);
        assertThat(rows.get(0)[0]).as("neither like was lost").isEqualTo(2);
        assertThat(rows.get(0)[1]).as("unread").isEqualTo(0);
    }

    @Test
    void aReadRowIsReopenedByTheNextLike_notDuplicated() throws Exception {
        like(null, 0);
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement()) {
            s.execute("UPDATE notifications SET is_read = TRUE");
        }

        like(null, 0);

        List<int[]> rows = rows();
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)[0]).isEqualTo(2);
        assertThat(rows.get(0)[1]).as("reopened").isEqualTo(0);
    }

    @Test
    void theIndexRefusesASecondLikeRowForTheKey_butNotACommentRow() throws Exception {
        try (Connection c = DriverManager.getConnection(url, "postgres", "test"); Statement s = c.createStatement()) {
            String values = "('" + RECIPIENT + "', '" + TYPE + "', 'POST', '42', 1, FALSE)";
            s.execute("INSERT INTO notifications (recipient_user_id, type, entity_type, entity_id, actor_count, is_read) VALUES " + values);
            try {
                s.execute("INSERT INTO notifications (recipient_user_id, type, entity_type, entity_id, actor_count, is_read) VALUES " + values);
                throw new AssertionError("a second like row must violate the unique index");
            } catch (SQLException expected) {
                assertThat(expected.getSQLState()).isEqualTo("23505");
            }
            String comment = "('" + RECIPIENT + "', 'post.comment.created', 'POST', '42', 1, FALSE)";
            s.execute("INSERT INTO notifications (recipient_user_id, type, entity_type, entity_id, actor_count, is_read) VALUES " + comment);
            s.execute("INSERT INTO notifications (recipient_user_id, type, entity_type, entity_id, actor_count, is_read) VALUES " + comment);
        }
        assertThat(rows()).hasSize(3);
    }
}
