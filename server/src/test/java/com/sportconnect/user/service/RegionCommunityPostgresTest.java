package com.sportconnect.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Answers.RETURNS_DEEP_STUBS;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.auth.api.service.KeycloakCredentialService;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.reference.api.service.ReferenceService;
import com.sportconnect.sport.api.dto.CreateUserSportProfileRequest;
import com.sportconnect.sport.api.dto.SportResponse;
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.sport.entity.UserSportProfile;
import com.sportconnect.sport.repository.UserSportProfileRepository;
import com.sportconnect.sport.service.UserSportProfileServiceImpl;
import com.sportconnect.user.api.dto.UpdateProfileRequest;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserPreferenceRepository;
import com.sportconnect.user.repository.UserRepository;
import java.nio.charset.StandardCharsets;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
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
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Lazy;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.ConnectionCallback;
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
 * A26, on a REAL PostgreSQL (the project's dev image): what H2 and one thread cannot prove.
 *
 * <ol>
 *   <li><b>The V139 file itself</b> (the real SQL, run as written): it backfills every existing profile row, active or not, from
 *       its owner's {@code users.region_id}, leaves an owner without a region at {@code NULL}, builds
 *       {@code idx_usp_sport_region}, and can run twice.</li>
 *   <li><b>The index is used</b> by the count query (planner forced off sequential scan: the tables here are tiny).</li>
 *   <li><b>The row lock between a profile insert and a region change</b>, two threads, both orders. A trigger on
 *       {@code user_sport_profiles} sleeps inside every INSERT, so the overlap is certain and not left to timing; the test starts the
 *       other thread only once it sees the sleeping INSERT in {@code pg_stat_activity}. The invariant after both commit: the profile
 *       row's {@code region_id} equals the user's. Without the lock the insert commits an old region after the region change has
 *       already looked for rows to rewrite and found none.</li>
 * </ol>
 *
 * <p>Real {@link UserServiceImpl}, real {@code UserSportProfileServiceImpl} (built by reflection: its constructor takes the
 * package-private {@code SportLookupCache}), real repositories and tables; every other collaborator is a mock. Lives in
 * {@code user.service} to reach that package's package-private collaborators, like {@code UserProfilePicturePostgresRaceTest}.
 * Not proven: two real server instances (two threads on one real database stand in for them).
 */
@DataJpaTest
@ContextConfiguration(classes = RegionCommunityPostgresTest.Config.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class RegionCommunityPostgresTest {

    private static final long REGION_A = 10L;
    private static final long REGION_B = 20L;
    private static final long COUNTRY = 7L;
    private static final long SPORT = 1L;

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "regioncommunity")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2))
                    // the image runs initdb and creates the PostGIS extensions on first start: slower than the 60 s default on a busy machine
                    .withStartupTimeout(java.time.Duration.ofMinutes(4));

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
                () -> "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/regioncommunity");
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "test");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        // the server's test resources carry an H2 schema.sql and an H2 dialect: neither belongs on this database
        registry.add("spring.sql.init.mode", () -> "never");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        // application-test.yml pins hibernate.dialect to H2 (it wins over database-platform): without this override the JSON column of
        // user_sport_profiles is written with H2's "? format json" and PostgreSQL refuses the insert
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "8");
    }

    /**
     * Deliberately NOT annotated {@code @Configuration} or {@code @TestConfiguration}: the server's component scan of
     * {@code com.sportconnect} would pick it up in every other IT. Used only where {@code @ContextConfiguration} names it.
     */
    @EntityScan(basePackages = {"com.sportconnect.user.entity", "com.sportconnect.sport.entity"})
    @EnableJpaRepositories(basePackages = {"com.sportconnect.user.repository", "com.sportconnect.sport.repository"})
    static class Config {

        @Bean
        ReferenceService referenceService() {
            return mock(ReferenceService.class);
        }

        @Bean
        SportService sportService() {
            SportService sports = mock(SportService.class);
            when(sports.requireActiveSportById(anyLong()))
                    .thenAnswer(call -> SportResponse.builder().id(call.getArgument(0)).name("Badminton").isActive(true).build());
            return sports;
        }

        /** Built by reflection: the constructor takes the package-private {@code SportLookupCache}. */
        @Bean
        UserSportProfileServiceImpl profileService(UserSportProfileRepository profiles, SportService sports,
                                                   @Lazy UserService users) throws Exception {
            Class<?> cache = Class.forName("com.sportconnect.sport.service.SportLookupCache");
            return UserSportProfileServiceImpl.class
                    .getConstructor(UserSportProfileRepository.class, SportService.class, cache, ObjectMapper.class, UserService.class)
                    .newInstance(profiles, sports, mock(cache), new ObjectMapper(), users);
        }

        @Bean
        UserServiceImpl userService(UserRepository users, UserPreferenceRepository preferences, ReferenceService reference,
                                    UserSportProfileServiceImpl profileService) {
            return new UserServiceImpl(users, mock(AccountConfirmationService.class), mock(KeycloakCredentialService.class),
                    mock(UserFriendService.class), profileService, mock(StringRedisTemplate.class, RETURNS_DEEP_STUBS),
                    new ObjectMapper(), reference, preferences, mock(UserAccessStateCache.class),
                    mock(UserProvisioningLock.class), mock(MediaService.class));
        }
    }

    @Autowired private UserServiceImpl userService;
    @Autowired private UserSportProfileServiceImpl profileService;
    @Autowired private ReferenceService referenceService;
    @Autowired private UserRepository users;
    @Autowired private UserSportProfileRepository profiles;
    @Autowired private JdbcTemplate jdbc;

    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    @BeforeEach
    void clean() {
        dropSlowInsert();
        profiles.deleteAll();
        users.deleteAll();
    }

    @AfterEach
    void shutdown() {
        pool.shutdownNow();
        dropSlowInsert();
    }

    private UUID user(Long regionId) {
        return users.save(User.builder().email(UUID.randomUUID() + "@example.com").firstName("Region").lastName("User")
                .isActive(true).countryId(regionId == null ? null : COUNTRY).regionId(regionId).build()).getId();
    }

    private Long storedRegionOfUser(UUID userId) {
        return jdbc.queryForObject("SELECT region_id FROM users WHERE id = ?", Long.class, userId);
    }

    private List<Long> storedRegionsOfProfiles(UUID userId) {
        return jdbc.queryForList("SELECT region_id FROM user_sport_profiles WHERE user_id = ?", Long.class, userId);
    }

    private void runMigrationFile() throws Exception {
        String sql = new String(new ClassPathResource("db/changelog/changes/V139__user_sport_profiles_region_id.sql")
                .getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        jdbc.execute((ConnectionCallback<Void>) con -> {
            try (Statement statement = con.createStatement()) {
                statement.execute(sql);
            }
            return null;
        });
    }

    // ---- 1. the V139 file ------------------------------------------------------------------------------------------------------

    @Test
    void theMigrationFileBackfillsEveryExistingProfileFromItsOwnersRegionAndCanRunTwice() throws Exception {
        UUID inRegion = user(REGION_A);
        UUID noRegion = user(null);
        UUID otherRegion = user(REGION_B);
        // rows as they were before A26: no region copied yet; one of them soft-deleted
        profiles.save(UserSportProfile.builder().userId(inRegion).sportId(1L).skillLevel("Beginner").isActive(true).build());
        profiles.save(UserSportProfile.builder().userId(inRegion).sportId(2L).skillLevel("Beginner").isActive(false).build());
        profiles.save(UserSportProfile.builder().userId(noRegion).sportId(1L).skillLevel("Beginner").isActive(true).build());
        profiles.save(UserSportProfile.builder().userId(otherRegion).sportId(1L).skillLevel("Beginner").isActive(true).build());
        assertThat(storedRegionsOfProfiles(inRegion)).containsOnlyNulls();

        runMigrationFile();
        runMigrationFile(); // idempotent: IF NOT EXISTS on the column and the index, the backfill rewrites the same values

        assertThat(storedRegionsOfProfiles(inRegion)).as("active and inactive rows both").containsExactlyInAnyOrder(REGION_A, REGION_A);
        assertThat(storedRegionsOfProfiles(noRegion)).as("an owner without a region stays NULL").containsOnlyNulls();
        assertThat(storedRegionsOfProfiles(otherRegion)).containsExactly(REGION_B);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM pg_indexes WHERE indexname = 'idx_usp_sport_region'", Integer.class))
                .isEqualTo(1);
    }

    // ---- 2. the index ----------------------------------------------------------------------------------------------------------

    @Test
    void theCountQueryReadsTheSportRegionIndex() throws Exception {
        runMigrationFile();
        for (int i = 0; i < 50; i++) {
            profiles.save(UserSportProfile.builder().userId(UUID.randomUUID()).sportId(SPORT).skillLevel("Beginner")
                    .isActive(true).regionId(i % 2 == 0 ? REGION_A : REGION_B).build());
        }
        // the tables are tiny, so the planner would pick a sequential scan whatever the index: forbid it on this one connection
        String plan = jdbc.execute((ConnectionCallback<String>) con -> {
            try (Statement statement = con.createStatement()) {
                statement.execute("SET enable_seqscan = off");
                StringBuilder text = new StringBuilder();
                try (var rows = statement.executeQuery("EXPLAIN SELECT count(*) FROM user_sport_profiles WHERE sport_id = "
                        + SPORT + " AND region_id = " + REGION_A)) {
                    while (rows.next()) {
                        text.append(rows.getString(1)).append('\n');
                    }
                }
                statement.execute("RESET enable_seqscan");
                return text.toString();
            }
        });
        assertThat(plan).contains("idx_usp_sport_region");
        assertThat(profileService.countProfilesInRegion(SPORT, REGION_A)).isEqualTo(25);
        assertThat(profileService.countProfilesInRegion(SPORT, 999L)).isZero();
    }

    // ---- 3. the lock -----------------------------------------------------------------------------------------------------------

    /** Every INSERT into user_sport_profiles sleeps 1.5 s inside the database, after the row's region was read by the caller. */
    private void createSlowInsert() {
        jdbc.execute("CREATE OR REPLACE FUNCTION a26_slow_insert() RETURNS trigger AS $$ BEGIN PERFORM pg_sleep(1.5); RETURN NEW; END; $$ LANGUAGE plpgsql");
        jdbc.execute("DROP TRIGGER IF EXISTS a26_slow_insert_trigger ON user_sport_profiles");
        jdbc.execute("CREATE TRIGGER a26_slow_insert_trigger BEFORE INSERT ON user_sport_profiles FOR EACH ROW EXECUTE FUNCTION a26_slow_insert()");
    }

    private void dropSlowInsert() {
        jdbc.execute("DROP TRIGGER IF EXISTS a26_slow_insert_trigger ON user_sport_profiles");
    }

    private boolean aInsertIsSleeping() {
        return jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE wait_event = 'PgSleep' AND query ILIKE '%user_sport_profiles%'",
                Integer.class) > 0;
    }

    private void waitUntil(java.util.function.BooleanSupplier condition, String what) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                throw new AssertionError("timed out waiting for " + what);
            }
            Thread.sleep(25);
        }
    }

    private void createProfileOf(UUID userId) {
        profileService.createProfile(userId, CreateUserSportProfileRequest.builder().sportId(SPORT).skillLevel("Beginner").build());
    }

    private void moveTo(UUID userId, long regionId) {
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().countryId(COUNTRY).regionId(regionId).build());
    }

    private void join(List<Future<?>> futures) throws Exception {
        for (Future<?> future : futures) {
            future.get(30, TimeUnit.SECONDS);
        }
    }

    @Test
    void aRegionChangeArrivingWhileAProfileIsBeingInsertedWaitsForItAndThenRewritesItsRow() throws Exception {
        UUID userId = user(REGION_A);
        createSlowInsert();

        Future<?> create = pool.submit((Callable<Void>) () -> {
            createProfileOf(userId);
            return null;
        });
        waitUntil(this::aInsertIsSleeping, "the profile INSERT to be sleeping inside the database (region already read)");
        Future<?> move = pool.submit((Callable<Void>) () -> {
            moveTo(userId, REGION_B);
            return null;
        });
        join(List.of(create, move));

        assertThat(storedRegionOfUser(userId)).isEqualTo(REGION_B);
        assertThat(storedRegionsOfProfiles(userId)).as("the row inserted with the old region was rewritten").containsExactly(REGION_B);
    }

    @Test
    void aProfileCreatedWhileARegionChangeIsInFlightWaitsForItAndTakesTheNewRegion() throws Exception {
        UUID userId = user(REGION_A);
        createSlowInsert();
        CountDownLatch inside = new CountDownLatch(1);
        // the region change is "in flight": it already holds the user's row lock and now sits in validation for 1.5 s
        doAnswer(call -> {
            inside.countDown();
            Thread.sleep(1500);
            return null;
        }).when(referenceService).requireValidSelection(any(), any());

        Future<?> move = pool.submit((Callable<Void>) () -> {
            moveTo(userId, REGION_B);
            return null;
        });
        assertThat(inside.await(10, TimeUnit.SECONDS)).isTrue();
        Future<?> create = pool.submit((Callable<Void>) () -> {
            createProfileOf(userId);
            return null;
        });
        join(new ArrayList<>(List.of(move, create)));

        assertThat(storedRegionOfUser(userId)).isEqualTo(REGION_B);
        assertThat(storedRegionsOfProfiles(userId)).as("the new row read the NEW region").containsExactly(REGION_B);
    }

    @Test
    void manyRoundsOfBothOrdersNeverLeaveAProfileInAnotherRegionThanItsOwner() throws Exception {
        // no trigger here: plain concurrent calls, repeated, so any ordering the scheduler produces is checked against the invariant
        for (int round = 0; round < 15; round++) {
            UUID userId = user(REGION_A);
            long target = round % 2 == 0 ? REGION_B : REGION_A + 5;
            Future<?> create = pool.submit((Callable<Void>) () -> {
                createProfileOf(userId);
                return null;
            });
            Future<?> move = pool.submit((Callable<Void>) () -> {
                moveTo(userId, target);
                return null;
            });
            join(List.of(create, move));
            assertThat(storedRegionsOfProfiles(userId)).as("round %s", round).containsExactly(storedRegionOfUser(userId));
        }
    }
}
