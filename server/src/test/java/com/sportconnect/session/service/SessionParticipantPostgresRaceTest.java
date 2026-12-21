package com.sportconnect.session.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.location.api.service.LocationService;
import com.sportconnect.session.access.SessionDetailGate;
import com.sportconnect.session.access.SessionGate;
import com.sportconnect.session.access.SessionShareGate;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantAction;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.social.post.api.service.CommentService;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import java.time.Instant;
import com.sportconnect.sport.api.dto.UserSportProfileResponse;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * SESSION-104: the row lock {@code setParticipant} takes on the session ({@code findByIdForUpdate}, {@code SELECT ... FOR UPDATE}), on
 * a REAL PostgreSQL (the project's dev image) with two threads. Real {@link SessionServiceImpl}, real repositories and tables; every
 * other collaborator is a mock.
 *
 * <p>The race: two owner/admin calls put the same member IN (or OUT) at once, when the member already has a row. Without the lock both
 * read the same state ({@code LEFT} for IN, {@code JOINED} for OUT), both flip it and both answer 200, so the others are told twice and
 * the thread gets two system comments. With the lock the second call waits, reads what the first left and answers 409. (A first-ever IN
 * with no row is also covered by the unique key, which is why these tests start from an existing row.)
 *
 * <p>Not proven: two real server instances (two threads on one real database stand in for them), and the member's own unlocked join
 * racing the admin's call (the unique key is that backstop).
 */
@DataJpaTest
@ContextConfiguration(classes = SessionParticipantPostgresRaceTest.Config.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SessionParticipantPostgresRaceTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "sessionparticipantrace")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2));

    static {
        POSTGRES.start();
    }

    @AfterAll
    static void stop() {
        POSTGRES.stop();
    }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url",
                () -> "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/sessionparticipantrace");
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "test");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        // the server's test resources carry an H2 schema.sql and an H2 dialect: neither belongs on this database
        registry.add("spring.sql.init.mode", () -> "never");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        // application-test.yml pins the H2 dialect under spring.jpa.properties, which wins over database-platform; the sessions
        // table has a jsonb column, and H2's "format json" is not PostgreSQL syntax
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "8");
    }

    /**
     * Deliberately NOT annotated {@code @Configuration} or {@code @TestConfiguration}: the server's component scan of {@code com.sportconnect}
     * would pick it up in every other IT. A bare class with {@code @Bean} methods is used only where {@code @ContextConfiguration} names it.
     */
    @EntityScan(basePackages = "com.sportconnect.session.entity")
    @EnableJpaRepositories(basePackages = "com.sportconnect.session.repository")
    static class Config {
        @Bean
        GroupService groupService() {
            GroupService groups = mock(GroupService.class);
            when(groups.isGroupActive(anyLong())).thenReturn(true);
            when(groups.canManageMembers(anyLong(), any())).thenReturn(true);
            when(groups.isGroupMember(anyLong(), any())).thenReturn(true);
            return groups;
        }

        @Bean
        UserService userService() {
            UserService users = mock(UserService.class);
            // every user in this test is an active account
            when(users.getActiveUserIds(any())).thenAnswer(call -> new HashSet<UUID>(call.getArgument(0)));
            return users;
        }

        @Bean
        SessionOutboxWriter outboxWriter() {
            return mock(SessionOutboxWriter.class);
        }

        @Bean
        CommentService commentService() {
            return mock(CommentService.class);
        }

        @Bean
        UserSportProfileService userSportProfileService() {
            UserSportProfileService profiles = mock(UserSportProfileService.class);
            // the caller plays sport 1, so Discover's date counts have a sport to count
            when(profiles.getUserProfiles(any())).thenReturn(List.of(UserSportProfileResponse.builder().sportId(1L).build()));
            return profiles;
        }

        @Bean
        SessionServiceImpl sessionService(SessionRepository sessions, SessionParticipantRepository participants, GroupService groups,
                                          UserService users, SessionOutboxEventRepository outbox, SessionOutboxWriter writer,
                                          CommentService comments, UserSportProfileService profiles, JdbcTemplate jdbc) {
            SportService sports = mock(SportService.class);
            return new SessionServiceImpl(sessions, participants, groups, mock(LocationService.class), users,
                    mock(UserFriendService.class), sports, profiles, mock(PostService.class), comments,
                    mock(SessionGate.class), mock(SessionDetailGate.class), mock(SessionShareGate.class), outbox, writer,
                    new SessionAttributeResolver(sports, new ObjectMapper()),
                    new GroupSessionRecipients(groups, participants, users), mock(ApplicationEventPublisher.class),
                    // the REAL resolver on the REAL database: the viewer-zone tests below depend on it
                    new SqlZoneResolver(jdbc));
        }
    }

    @Autowired
    private SessionServiceImpl service;
    @Autowired
    private SessionRepository sessions;
    @Autowired
    private SessionParticipantRepository participants;
    @Autowired
    private SessionOutboxWriter writer;
    @Autowired
    private CommentService comments;
    @Autowired
    private JdbcTemplate jdbc;

    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    @BeforeEach
    void clean() {
        participants.deleteAll();
        sessions.deleteAll();
        reset(writer, comments);
    }

    @AfterEach
    void shutdown() {
        pool.shutdownNow();
    }

    private Long session() {
        return sessions.save(Session.builder().title("Race session").groupId(1L).isPublic(false).postId(System.nanoTime())
                .sessionType(SessionType.GROUP_RECURRING).createdBy(UUID.randomUUID()).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).scheduledEndAt(Instant.now().plusSeconds(90000))
                .status(SessionStatus.SCHEDULED).capacity(10).feeType(FeeType.FREE).initialSlot(0).autoApprove(false)
                .build()).getId();
    }

    private void row(Long sessionId, UUID userId, ParticipantStatus status) {
        participants.save(SessionParticipant.builder().sessionId(sessionId).userId(userId).status(status).build());
    }

    private String statusOf(Long sessionId, UUID userId) {
        return jdbc.queryForObject("SELECT status FROM session_participants WHERE session_id = ? AND user_id = ?",
                String.class, sessionId, userId);
    }

    /** Runs the callables at the same moment, each on its own thread and connection (the service opens its own transaction). */
    private List<String> race(List<Callable<Void>> work) throws Exception {
        CyclicBarrier barrier = new CyclicBarrier(work.size());
        List<Future<String>> futures = new ArrayList<>();
        for (Callable<Void> callable : work) {
            futures.add(pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                try {
                    callable.call();
                    return "OK";
                } catch (ConflictException e) {
                    return e.getErrorCode();
                }
            }));
        }
        List<String> results = new ArrayList<>();
        for (Future<String> future : futures) {
            results.add(future.get(30, TimeUnit.SECONDS));
        }
        return results;
    }

    @Test
    void twoInsAtOnce_forAMemberWhoLeft_giveOneOkAndOneAlreadyParticipant_andOneEvent() throws Exception {
        Long id = session();
        UUID caller = UUID.randomUUID();
        UUID member = UUID.randomUUID();
        row(id, member, ParticipantStatus.LEFT);

        List<String> results = race(List.of(
                () -> { service.setParticipant(id, caller, member, ParticipantAction.IN); return null; },
                () -> { service.setParticipant(id, caller, member, ParticipantAction.IN); return null; }));

        assertThat(results).containsExactlyInAnyOrder("OK", "SESSION_ALREADY_PARTICIPANT");
        assertThat(statusOf(id, member)).isEqualTo("JOINED");
        verify(writer, times(1)).record(eq("session.participant.joined"), any());
        verify(comments, times(1)).createSystemSessionComment(any(), any(), any(), any(), any());
    }

    @Test
    void twoOutsAtOnce_forAJoinedMember_giveOneOkAndOneNotParticipant_andOneEvent() throws Exception {
        Long id = session();
        UUID caller = UUID.randomUUID();
        UUID member = UUID.randomUUID();
        row(id, member, ParticipantStatus.JOINED);

        List<String> results = race(List.of(
                () -> { service.setParticipant(id, caller, member, ParticipantAction.OUT); return null; },
                () -> { service.setParticipant(id, caller, member, ParticipantAction.OUT); return null; }));

        assertThat(results).containsExactlyInAnyOrder("OK", "SESSION_NOT_PARTICIPANT");
        assertThat(statusOf(id, member)).isEqualTo("LEFT");
        verify(writer, times(1)).record(eq("session.participant.left"), any());
        verify(comments, times(1)).createSystemSessionComment(any(), any(), any(), any(), any());
    }

    @Test
    void anInAndAnOutAtOnce_forAMemberWhoLeft_endInAConsistentState() throws Exception {
        Long id = session();
        UUID caller = UUID.randomUUID();
        UUID member = UUID.randomUUID();
        row(id, member, ParticipantStatus.LEFT);

        List<String> results = race(List.of(
                () -> { service.setParticipant(id, caller, member, ParticipantAction.IN); return null; },
                () -> { service.setParticipant(id, caller, member, ParticipantAction.OUT); return null; }));

        // Whichever ran first decides: IN first = both OK (joined, then left); OUT first = OUT refused, IN OK (joined).
        String finalStatus = statusOf(id, member);
        if (results.contains("SESSION_NOT_PARTICIPANT")) {
            assertThat(finalStatus).isEqualTo("JOINED");
            verify(writer, times(1)).record(eq("session.participant.joined"), any());
            verify(writer, times(0)).record(eq("session.participant.left"), any());
        } else {
            assertThat(results).containsExactly("OK", "OK");
            assertThat(finalStatus).isEqualTo("LEFT");
            verify(writer, times(1)).record(eq("session.participant.joined"), any());
            verify(writer, times(1)).record(eq("session.participant.left"), any());
        }
    }

    // ---- Production 2026-12-21: a viewer whose browser reports Asia/Saigon got a 500 ("time zone Asia/Saigon not recognized") ----
    // This image is Debian 13, whose PostgreSQL does not know the legacy zone names Java accepts. One test per service method that hands a
    // zone name to SQL; each runs the real query. Without SqlZoneResolver in the service each of them fails with that exact error.

    private Long completedYesterdayInVietnam(Long groupId) {
        // 18:30 UTC two days ago is 01:30 yesterday (UTC) in Vietnam (UTC+7): bucketed by the viewer's date, not UTC's
        Instant end = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(2).atTime(18, 30).toInstant(java.time.ZoneOffset.UTC);
        return sessions.save(Session.builder().title("Finished").groupId(groupId).isPublic(false).postId(System.nanoTime())
                .sessionType(SessionType.GROUP_RECURRING).createdBy(UUID.randomUUID()).sportId(1L).locationId(1L)
                .scheduledStart(end.minusSeconds(1800)).scheduledEndAt(end)
                .status(SessionStatus.COMPLETED).capacity(10).feeType(FeeType.FREE).initialSlot(0).autoApprove(false)
                .build()).getId();
    }

    @Test
    void groupHistoryDates_forAViewerReportingAsiaSaigon_works() {
        completedYesterdayInVietnam(1L);

        var response = service.getGroupHistoryDates(1L, UUID.randomUUID(), List.of(SessionStatus.COMPLETED), null, 30, "Asia/Saigon");

        assertThat(response.getDates()).hasSize(1);
        assertThat(response.getDates().get(0).getDate()).isEqualTo(java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(1));
    }

    @Test
    void myHistoryDates_forAViewerReportingAsiaSaigon_works() {
        UUID caller = UUID.randomUUID();
        Long id = completedYesterdayInVietnam(null);
        row(id, caller, ParticipantStatus.JOINED);

        var response = service.getSessionHistoryDates(caller, 5, null, "Asia/Saigon", 1L);

        assertThat(response.getDates()).hasSize(1);
    }

    @Test
    void discoverDateCounts_forAViewerReportingAsiaSaigon_works() {
        // PostgreSQL only evaluates the zone for a row that reaches it, so there must be a public standalone session to count
        Instant start = Instant.now().plusSeconds(2 * 86400);
        sessions.save(Session.builder().title("Open").isPublic(true).postId(System.nanoTime())
                .sessionType(SessionType.STANDALONE).createdBy(UUID.randomUUID()).sportId(1L).locationId(1L)
                .scheduledStart(start).scheduledEndAt(start.plusSeconds(3600))
                .status(SessionStatus.SCHEDULED).capacity(10).feeType(FeeType.FREE).initialSlot(0).autoApprove(false)
                .build());

        var response = service.getSessionDiscoverDateCounts(UUID.randomUUID(), 1L, null, null, null, null, null, null,
                null, null, "Asia/Saigon", null);

        assertThat(response.getCounts()).isNotEmpty();
        assertThat(response.getCounts().stream().mapToLong(c -> c.getCount()).sum()).isEqualTo(1L);
    }
}
