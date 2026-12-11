package com.sportconnect.integration;

import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupFundTaskRepository;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * B30 - the compare-and-set updates and the balance update on a REAL PostgreSQL (the project's dev image), with two connections racing
 * behind a barrier. The H2 integration test cannot show how PostgreSQL's row locks and its re-check of {@code WHERE} after a wait
 * (READ COMMITTED) behave, and that is the whole guard here. It runs the real migration V128 and then the very SQL constants of
 * {@link GroupFundTaskRepository} and {@link GroupFundRepository} (named parameters turned into {@code ?}), each racing pair in
 * its own transaction like the service's {@code @Transactional} methods: status update, then (for a verify) the balance update, commit.
 * Needs Docker. Not proven: two real server instances.
 */
class GroupFundTaskPostgresRaceTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "fundrace")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2));

    private static final long GROUP = 1L;
    private static final UUID AUTHOR = UUID.randomUUID();
    private static final UUID ASSIGNEE = UUID.randomUUID();
    private static final Pattern NAMED = Pattern.compile(":([a-zA-Z]+)");

    private static String url;

    @BeforeAll
    static void startDatabase() throws Exception {
        POSTGRES.start();
        url = "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/fundrace";
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute(new String(GroupFundTaskPostgresRaceTest.class.getClassLoader()
                    .getResourceAsStream("db/changelog/changes/V128__group_fund_tables.sql").readAllBytes(), StandardCharsets.UTF_8));
        }
    }

    @AfterAll
    static void stopDatabase() {
        POSTGRES.stop();
    }

    @BeforeEach
    void resetRows() throws Exception {
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute("DELETE FROM group_fund_tasks");
            s.execute("DELETE FROM group_funds");
            s.execute("INSERT INTO group_funds (group_id, enabled, treasurer_id, opening_balance, balance) VALUES (" + GROUP + ", TRUE, '" + AUTHOR + "', 1000, 1000)");
        }
    }

    private static Connection connect() throws SQLException {
        return DriverManager.getConnection(url, "postgres", "test");
    }

    private long insertTask(String status) throws SQLException {
        try (Connection c = connect(); PreparedStatement p = c.prepareStatement(
                "INSERT INTO group_fund_tasks (group_id, kind, author_id, assignee_id, amount, status) VALUES (?, 'IN', ?, ?, 100, ?) RETURNING id")) {
            p.setLong(1, GROUP);
            p.setObject(2, AUTHOR);
            p.setObject(3, ASSIGNEE);
            p.setString(4, status);
            try (ResultSet rs = p.executeQuery()) {
                rs.next();
                return rs.getLong(1);
            }
        }
    }

    private static long balance() throws SQLException {
        return scalar("SELECT balance FROM group_funds WHERE group_id = " + GROUP);
    }

    private static long scalar(String sql) throws SQLException {
        try (Connection c = connect(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
            rs.next();
            return rs.getLong(1);
        }
    }

    private static String statusOf(long id) throws SQLException {
        try (Connection c = connect(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT status FROM group_fund_tasks WHERE id = " + id)) {
            rs.next();
            return rs.getString(1);
        }
    }

    /** Runs a repository SQL constant with named parameters on the given connection; returns the rows updated. */
    private static int run(Connection c, String sql, Map<String, Object> params) throws SQLException {
        List<Object> ordered = new ArrayList<>();
        Matcher m = NAMED.matcher(sql);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            ordered.add(params.get(m.group(1)));
            m.appendReplacement(out, "?");
        }
        m.appendTail(out);
        try (PreparedStatement p = c.prepareStatement(out.toString())) {
            for (int i = 0; i < ordered.size(); i++) {
                Object v = ordered.get(i);
                if (v == null) {
                    p.setNull(i + 1, Types.NULL);
                } else if (v instanceof Instant instant) {
                    p.setObject(i + 1, instant.atOffset(ZoneOffset.UTC));
                } else {
                    p.setObject(i + 1, v);
                }
            }
            return p.executeUpdate();
        }
    }

    private static Map<String, Object> params(Object... kv) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            map.put((String) kv[i], kv[i + 1]);
        }
        return map;
    }

    /** A verify exactly as the service does it: the status update and, when it won, the balance update, in one transaction. */
    private static Callable<Integer> verify(long id, String expected, long amount) {
        return () -> {
            try (Connection c = connect()) {
                c.setAutoCommit(false);
                int rows = run(c, GroupFundTaskRepository.VERIFY_SQL, params("id", id, "groupId", GROUP, "expected", expected, "amount", amount,
                        "assignee", ASSIGNEE, "actor", AUTHOR, "action", "VERIFIED", "comment", null, "now", Instant.now()));
                if (rows == 1) {
                    run(c, GroupFundRepository.ADD_TO_BALANCE_SQL, params("groupId", GROUP, "delta", amount, "now", Instant.now()));
                }
                c.commit();
                return rows;
            }
        };
    }

    private static Callable<Integer> cancel(long id, String expected) {
        return () -> {
            try (Connection c = connect()) {
                c.setAutoCommit(false);
                int rows = run(c, GroupFundTaskRepository.CANCEL_SQL, params("id", id, "groupId", GROUP, "expected", expected, "actor", AUTHOR,
                        "comment", null, "now", Instant.now()));
                c.commit();
                return rows;
            }
        };
    }

    private static Callable<Integer> editAmount(long id, String expected, long amount) {
        return () -> {
            try (Connection c = connect()) {
                c.setAutoCommit(false);
                int rows = run(c, GroupFundTaskRepository.EDIT_SQL, params("id", id, "groupId", GROUP, "expected", expected, "actor", AUTHOR,
                        "amount", amount, "deadline", null, "setMessage", 0, "message", null, "now", Instant.now()));
                c.commit();
                return rows;
            }
        };
    }

    private static Callable<Integer> editDeadline(long id, String expected) {
        return () -> {
            try (Connection c = connect()) {
                c.setAutoCommit(false);
                int rows = run(c, GroupFundTaskRepository.EDIT_SQL, params("id", id, "groupId", GROUP, "expected", expected, "actor", AUTHOR,
                        "amount", null, "deadline", Instant.now().plusSeconds(86_400), "setMessage", 0, "message", null, "now", Instant.now()));
                c.commit();
                return rows;
            }
        };
    }

    private static Callable<Integer> assigneeDone(long id) {
        return () -> {
            try (Connection c = connect()) {
                c.setAutoCommit(false);
                int rows = run(c, GroupFundTaskRepository.ASSIGNEE_ACT_SQL, params("id", id, "groupId", GROUP, "actor", ASSIGNEE,
                        "toStatus", "DONE", "action", "DONE", "comment", null, "now", Instant.now()));
                c.commit();
                return rows;
            }
        };
    }

    private static List<Integer> race(Callable<Integer> a, Callable<Integer> b) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CyclicBarrier barrier = new CyclicBarrier(2);
            List<Future<Integer>> futures = new ArrayList<>();
            for (Callable<Integer> job : List.of(a, b)) {
                futures.add(pool.submit(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    return job.call();
                }));
            }
            List<Integer> rows = new ArrayList<>();
            for (Future<Integer> f : futures) {
                rows.add(f.get(30, TimeUnit.SECONDS));
            }
            return rows;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void twoVerifiesOfTheSameTaskCountItOnce() throws Exception {
        for (int round = 0; round < 40; round++) {
            long before = balance();
            long id = insertTask("DONE");
            List<Integer> rows = race(verify(id, "DONE", 100), verify(id, "DONE", 100));
            assertThat(rows).containsExactlyInAnyOrder(1, 0);
            assertThat(balance()).isEqualTo(before + 100);
            assertThat(statusOf(id)).isEqualTo("VERIFIED");
        }
    }

    @Test
    void verifyAndCancelLeaveExactlyOneOutcome() throws Exception {
        for (int round = 0; round < 40; round++) {
            long before = balance();
            long id = insertTask("DONE");
            List<Integer> rows = race(verify(id, "DONE", 100), cancel(id, "DONE"));
            assertThat(rows).containsExactlyInAnyOrder(1, 0);
            assertThat(balance()).isEqualTo("VERIFIED".equals(statusOf(id)) ? before + 100 : before);
        }
    }

    @Test
    void aDeadlineEditAndAVerifyOfADoneTaskLeaveOneOutcome_andTheAmountNeverChanges() throws Exception {
        for (int round = 0; round < 40; round++) {
            long before = balance();
            long id = insertTask("DONE");
            // owner 2026-12-11: a DONE task's amount is frozen (the service refuses it), the deadline still moves; the edit expects DONE,
            // so once the verify wins its update matches nothing, and the task is verified with the amount it always had
            List<Integer> rows = race(verify(id, "DONE", 100), editDeadline(id, "DONE"));
            assertThat(rows.get(0)).isEqualTo(1);
            assertThat(statusOf(id)).isEqualTo("VERIFIED");
            assertThat(scalar("SELECT amount FROM group_fund_tasks WHERE id = " + id)).isEqualTo(100);
            assertThat(balance()).isEqualTo(before + 100);
        }
    }

    @Test
    void anOpenInflowVerifiedWhileItsAmountIsEditedNeverMovesTheBalanceByAStaleAmount() throws Exception {
        for (int round = 0; round < 40; round++) {
            long before = balance();
            long id = insertTask("OPEN");
            // the verify read amount 100 in status OPEN; a plain amount edit keeps the status OPEN, so only the amount guard separates them
            race(verify(id, "OPEN", 100), editAmount(id, "OPEN", 777));
            long amount = scalar("SELECT amount FROM group_fund_tasks WHERE id = " + id);
            if ("VERIFIED".equals(statusOf(id))) {
                assertThat(balance()).as("the balance moved by the amount the verify read").isEqualTo(before + 100);
                assertThat(amount).as("and that is the amount the task ended with").isEqualTo(100);
            } else {
                assertThat(balance()).isEqualTo(before);
                assertThat(amount).isEqualTo(777);
            }
        }
    }

    @Test
    void theAssigneesDoneAndTheAuthorsCancelLeaveExactlyOneOutcome() throws Exception {
        for (int round = 0; round < 40; round++) {
            long id = insertTask("OPEN");
            List<Integer> rows = race(assigneeDone(id), cancel(id, "OPEN"));
            // either order is legal: done then the cancel (which expected OPEN) misses, or the cancel first and the done misses
            assertThat(rows).containsExactlyInAnyOrder(1, 0);
            assertThat(statusOf(id)).isIn("DONE", "CANCELLED");
        }
    }

    @Test
    void theBalanceUpdateRefusesADisabledFund() throws Exception {
        try (Connection c = connect(); Statement s = c.createStatement()) {
            s.execute("UPDATE group_funds SET enabled = FALSE WHERE group_id = " + GROUP);
            assertThat(run(c, GroupFundRepository.ADD_TO_BALANCE_SQL, params("groupId", GROUP, "delta", 50L, "now", Instant.now()))).isZero();
            long id = insertTask("DONE");
            assertThat(run(c, GroupFundTaskRepository.VERIFY_SQL, params("id", id, "groupId", GROUP, "expected", "DONE", "amount", 100L,
                    "assignee", ASSIGNEE, "actor", AUTHOR, "action", "VERIFIED", "comment", null, "now", Instant.now()))).isZero();
        }
        assertThat(balance()).isEqualTo(1000L);
    }
}
