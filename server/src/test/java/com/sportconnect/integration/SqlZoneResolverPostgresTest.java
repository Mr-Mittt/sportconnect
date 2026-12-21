package com.sportconnect.integration;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.service.SqlZoneResolver;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.data.jpa.repository.Query;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Production, 2026-12-21: a viewer whose browser reports {@code Asia/Saigon} got a 500 from {@code GET /api/sessions/group/{id}/history/dates}
 * ({@code ERROR: time zone "Asia/Saigon" not recognized}). Java accepts the old zone names, the Debian 13 PostgreSQL does not. H2 accepts
 * every name Java does, so no other test can see this. This one runs against a REAL PostgreSQL (the project's dev image, which is Debian 13):
 * <ol>
 *   <li>the control: the database really rejects {@code Asia/Saigon} (if a later image knows it, the test says so and stops, the bug is gone at the source);</li>
 *   <li>{@link SqlZoneResolver} turns it into a name the database knows, and the exact SQL of {@code SessionRepository.findGroupHistoryDateCounts}
 *       (taken from its {@code @Query}) runs with that name and buckets a session by the viewer's local date;</li>
 *   <li>every zone id the JDK accepts either resolves to a name that works in {@code AT TIME ZONE}, or is refused with a 400 (never a real region
 *       name; the 400 itself is proven by {@code SqlZoneResolverSpec}). Without the resolver 120 of the JDK's 604 names fail on this image
 *       (measured 2026-12-21). The JDK's tz data version differs between machines, so the exact set of refusals is not asserted;</li>
 *   <li>a fixed offset ({@code +07:00}) is bucketed forwards: PostgreSQL reads that spelling as a POSIX zone, backwards.</li>
 * </ol>
 * Needs Docker, like the other container-based tests in this folder.
 */
class SqlZoneResolverPostgresTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "zones")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2));

    private static JdbcTemplate jdbc;

    @BeforeAll
    static void startDatabase() {
        POSTGRES.start();
        jdbc = new JdbcTemplate(new DriverManagerDataSource(
                "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/zones", "postgres", "test"));
        // The columns the history-dates query reads.
        jdbc.execute("CREATE TABLE sessions (id BIGSERIAL PRIMARY KEY, group_id BIGINT, status VARCHAR(20), "
                + "scheduled_start TIMESTAMPTZ NOT NULL, scheduled_end_at TIMESTAMPTZ)");
    }

    @AfterAll
    static void stopDatabase() {
        POSTGRES.stop();
    }

    private static boolean databaseKnows(String zone) {
        try {
            jdbc.queryForObject("SELECT now() AT TIME ZONE ?", Object.class, zone);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    @Test
    void theControlTheDatabaseRejectsTheLegacyName() {
        assertThat(databaseKnows("Asia/Ho_Chi_Minh")).isTrue();
        assertThat(databaseKnows("Asia/Saigon"))
                .as("if this is true the image now knows the legacy names and the resolver is no longer needed for them")
                .isFalse();
    }

    @Test
    void theRealHistoryDatesQueryBucketsASaigonViewerByHisLocalDate() throws Exception {
        // 2026-12-20 18:30 UTC is 2026-12-21 01:30 in Vietnam (UTC+7): the viewer's date is the 21st, not the 20th.
        jdbc.update("INSERT INTO sessions (group_id, status, scheduled_start, scheduled_end_at) VALUES (7, 'COMPLETED', "
                + "'2026-12-20T18:00:00Z', '2026-12-20T18:30:00Z')");

        SqlZoneResolver resolver = new SqlZoneResolver(jdbc);
        String zone = resolver.toSqlZone(ZoneId.of("Asia/Saigon")).getId();
        assertThat(databaseKnows(zone)).as("the resolved name %s", zone).isTrue();

        // The exact SQL the repository runs, with its named parameters turned into ? in order of appearance.
        String sql = SessionRepository.class
                .getMethod("findGroupHistoryDateCounts", Long.class, List.class, String.class, java.time.Instant.class, java.time.Instant.class)
                .getAnnotation(Query.class).value()
                .replace(":zoneId", "?").replace(":groupId", "?").replace("(:statuses)", "(?)")
                .replace(":windowStart", "?").replace(":windowEnd", "?");
        List<Map<String, Object>> rows = jdbc.queryForList(sql, zone, 7L, "COMPLETED",
                java.sql.Timestamp.from(java.time.Instant.parse("2026-12-20T00:00:00Z")),
                java.sql.Timestamp.from(java.time.Instant.parse("2026-12-22T00:00:00Z")));

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("sessiondate").toString()).isEqualTo("2026-12-21");
        assertThat(((Number) rows.get(0).get("count")).intValue()).isEqualTo(1);
    }

    @Test
    void everyZoneTheJdkAcceptsEitherWorksInTheDatabaseOrIsRefusedAsA400() {
        SqlZoneResolver resolver = new SqlZoneResolver(jdbc);
        TreeSet<String> refused = new TreeSet<>();
        List<String> brokenAfterResolving = new ArrayList<>();
        for (String id : ZoneId.getAvailableZoneIds()) {
            try {
                String name = resolver.toSqlZone(ZoneId.of(id)).getId();
                if (!databaseKnows(name)) {
                    brokenAfterResolving.add(id + " -> " + name);
                }
            } catch (BadRequestException e) {
                refused.add(id);
            }
        }
        assertThat(brokenAfterResolving).as("resolved to a name the database still rejects").isEmpty();
        // The JDK's and the image's tz data can be different versions (CI refused CST6CDT, EST5EDT, MST7MDT and PST8PDT before the "agree from
        // 2000" fallback), so the set of refusals is not fixed. What must hold: a real region name is never refused.
        assertThat(refused).as("refused zones (a real region name must never be refused)")
                .noneMatch(id -> id.matches("(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)/.*"));
    }

    @Test
    void aFixedOffsetIsBucketedForwardsNotAsAPosixZone() {
        SqlZoneResolver resolver = new SqlZoneResolver(jdbc);
        // Verified: the database itself reads the spelling +07:00 as UTC-7 (POSIX), which would put a Vietnamese evening on the wrong day.
        Object raw = jdbc.queryForObject("SELECT TO_CHAR(TIMESTAMPTZ '2026-12-20T18:30:00Z' AT TIME ZONE '+07:00', 'YYYY-MM-DD')", String.class);
        assertThat(raw).as("the raw spelling is read backwards by PostgreSQL").isEqualTo("2026-12-20");

        String zone = resolver.toSqlZone(ZoneId.of("+07:00")).getId();
        Object resolved = jdbc.queryForObject("SELECT TO_CHAR(TIMESTAMPTZ '2026-12-20T18:30:00Z' AT TIME ZONE ?, 'YYYY-MM-DD')", String.class, zone);
        assertThat(resolved).as("through %s", zone).isEqualTo("2026-12-21");
    }

    @Test
    void anObsoleteSystemVNameResolvesToAKnownZoneWithEqualRules() {
        SqlZoneResolver resolver = new SqlZoneResolver(jdbc);
        // PostgreSQL does not list SystemV/EST5 as a zone (pg_timezone_names), yet an AT TIME ZONE with it may not even fail: it falls back to reading
        // the text as a POSIX spec, whose sign is backwards. The resolver never lets such a spelling through: it picks a listed zone with equal rules.
        String zone = resolver.toSqlZone(ZoneId.of("SystemV/EST5")).getId();
        assertThat(zone).isNotEqualTo("SystemV/EST5");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM pg_timezone_names WHERE name = ?", Integer.class, zone)).as("%s is a listed zone", zone).isEqualTo(1);
    }
}
