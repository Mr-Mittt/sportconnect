package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.service.MediaSweepStep;
import com.sportconnect.media.storage.MediaStorage;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * MEDIA-1: the compare-and-set status updates and the sweep's {@code FOR UPDATE SKIP LOCKED} on a REAL PostgreSQL (the project's dev image),
 * with threads racing behind a barrier, each in its own transaction and connection like two requests or two instances. The real
 * {@link MediaRepository} and the real {@link MediaSweepStep} run on the real V131 table. H2 cannot show this: its dialect drops the
 * skip-locked hint and its locking differs. Needs Docker. Not proven: two real server instances, or R2.
 */
@DataJpaTest
@ContextConfiguration(classes = MediaPostgresRaceTest.Config.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class MediaPostgresRaceTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "mediarace")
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
                () -> "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/mediarace");
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "test");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        // the server's test resources carry an H2 schema.sql and an H2 dialect: neither belongs on this database
        registry.add("spring.sql.init.mode", () -> "never");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "none");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "8");
    }

    /** Blocks inside the first delete until released, so a second sweeper can arrive while the first holds the row's lock. */
    static class BlockingStorage implements MediaStorage {
        final AtomicInteger deletes = new AtomicInteger();
        volatile CountDownLatch insideDelete = new CountDownLatch(1);
        volatile CountDownLatch release = new CountDownLatch(1);
        volatile boolean block;

        @Override
        public ObjectInfo head(String bucket, String key) {
            return null;
        }

        @Override
        public byte[] get(String bucket, String key) {
            return new byte[0];
        }

        @Override
        public void put(String bucket, String key, byte[] data, String contentType, String cacheControl) {
        }

        @Override
        public void delete(String bucket, String key) {
            deletes.incrementAndGet();
            if (block) {
                insideDelete.countDown();
                try {
                    release.await(30, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }

        @Override
        public PresignedPut presignPut(String bucket, String key, String contentType, long contentLength, Duration ttl) {
            throw new UnsupportedOperationException();
        }
    }

    /**
     * Deliberately NOT annotated {@code @Configuration} or {@code @TestConfiguration}: the server's component scan of {@code com.sportconnect}
     * would pick up the first in every other IT, and Spring would register the second twice (nested detection plus the explicit
     * {@code @ContextConfiguration}). A bare class with {@code @Bean} methods and {@code @Enable...} annotations is used only where named.
     */
    @EntityScan(basePackages = "com.sportconnect.media.entity")
    @EnableJpaRepositories(basePackages = "com.sportconnect.media.repository")
    static class Config {
        @Bean
        BlockingStorage storage() {
            return new BlockingStorage();
        }

        @Bean
        MediaProperties properties() {
            return new MediaProperties();
        }

        @Bean
        MediaSweepStep step(MediaRepository repository, BlockingStorage storage, MediaProperties properties) {
            return new MediaSweepStep(repository, storage, properties);
        }
    }

    @Autowired
    private MediaRepository repository;
    @Autowired
    private MediaSweepStep step;
    @Autowired
    private BlockingStorage storage;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private PlatformTransactionManager transactions;

    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    @BeforeEach
    void schema() throws Exception {
        jdbc.execute("DROP TABLE IF EXISTS media");
        String sql = new String(MediaPostgresRaceTest.class.getClassLoader()
                .getResourceAsStream("db/changelog/changes/V131__create_media.sql").readAllBytes(), StandardCharsets.UTF_8);
        jdbc.execute(sql);
        storage.deletes.set(0);
        storage.block = false;
        storage.insideDelete = new CountDownLatch(1);
        storage.release = new CountDownLatch(1);
    }

    private UUID insert(MediaStatus status, UUID owner, Instant changedAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO media (id, owner_user_id, purpose, bucket, status, content_type, size_bytes, created_at, status_changed_at) "
                        + "VALUES (?, ?, 'USER_AVATAR', 'PUBLIC', ?, 'image/png', 10, ?, ?)", id, owner, status.name(),
                java.sql.Timestamp.from(changedAt), java.sql.Timestamp.from(changedAt));
        return id;
    }

    private String statusOf(UUID id) {
        return jdbc.queryForObject("SELECT status FROM media WHERE id = ?", String.class, id);
    }

    /** Runs the callables at the same moment, each in its own transaction on its own connection; returns their results. */
    private <T> List<T> race(List<Callable<T>> work) throws Exception {
        CyclicBarrier barrier = new CyclicBarrier(work.size());
        List<Future<T>> futures = new ArrayList<>();
        for (Callable<T> callable : work) {
            futures.add(pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return new TransactionTemplate(transactions).execute(status -> {
                    try {
                        return callable.call();
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                });
            }));
        }
        List<T> results = new ArrayList<>();
        for (Future<T> future : futures) {
            results.add(future.get(30, TimeUnit.SECONDS));
        }
        return results;
    }

    @Test
    void twoClaimsOfOnePictureNeverBothWin() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID id = insert(MediaStatus.READY, owner, Instant.now());
        Callable<Integer> claim = () -> repository.claim(id, owner, MediaPurpose.USER_AVATAR, Instant.now(), MediaStatus.READY,
                MediaStatus.ATTACHED);

        List<Integer> rows = race(List.of(claim, claim, claim));

        assertThat(rows.stream().mapToInt(Integer::intValue).sum()).as("exactly one of three claims updated the row").isEqualTo(1);
        assertThat(statusOf(id)).isEqualTo("ATTACHED");
    }

    @Test
    void twoConfirmsOfOnePictureNeverBothFlipIt() throws Exception {
        UUID id = insert(MediaStatus.PENDING, UUID.randomUUID(), Instant.now());
        Callable<Integer> markReady = () -> repository.markReady(id, 512, 384, Instant.now(), MediaStatus.PENDING, MediaStatus.READY);

        List<Integer> rows = race(List.of(markReady, markReady));

        assertThat(rows.stream().mapToInt(Integer::intValue).sum()).isEqualTo(1);
        assertThat(statusOf(id)).isEqualTo("READY");
    }

    @Test
    void anEvictionAndAClaimOfTheSameReadyPictureHaveExactlyOneWinner() throws Exception {
        for (int round = 0; round < 20; round++) {
            UUID owner = UUID.randomUUID();
            UUID id = insert(MediaStatus.READY, owner, Instant.now());
            Callable<String> claim = () -> repository.claim(id, owner, MediaPurpose.USER_AVATAR, Instant.now(), MediaStatus.READY,
                    MediaStatus.ATTACHED) == 1 ? "claim" : "lost";
            Callable<String> evict = () -> repository.evict(id, "EVICTED", Instant.now(),
                    List.of(MediaStatus.PENDING, MediaStatus.READY), MediaStatus.RELEASED) == 1 ? "evict" : "lost";

            List<String> outcome = race(List.of(claim, evict));

            assertThat(outcome).as("round " + round).containsExactlyInAnyOrder("lost", outcome.contains("claim") ? "claim" : "evict");
            assertThat(statusOf(id)).isEqualTo(outcome.contains("claim") ? "ATTACHED" : "RELEASED");
        }
    }

    @Test
    void aSweeperArrivingWhileAnotherHoldsTheRowSkipsItInsteadOfWaitingOrDeletingTwice() throws Exception {
        UUID id = insert(MediaStatus.RELEASED, UUID.randomUUID(), Instant.now().minusSeconds(60));
        assertThat(org.springframework.aop.support.AopUtils.isAopProxy(step)).as("the step is transaction-proxied").isTrue();
        storage.block = true;

        Future<Boolean> first = pool.submit(() -> step.sweepOne(id));
        assertThat(storage.insideDelete.await(20, TimeUnit.SECONDS)).as("the first sweeper is inside its delete, holding the lock").isTrue();

        long started = System.nanoTime();
        boolean secondHandled = step.sweepOne(id);
        long waitedMillis = Duration.ofNanos(System.nanoTime() - started).toMillis();

        assertThat(secondHandled).as("the second sweeper skipped the locked row").isFalse();
        assertThat(waitedMillis).as("and did not wait for the first one's lock").isLessThan(5_000);
        storage.release.countDown();
        assertThat(first.get(20, TimeUnit.SECONDS)).isTrue();
        assertThat(statusOf(id)).isEqualTo("DELETED");
        assertThat(storage.deletes.get()).as("the objects (incoming, thumb, full) were deleted once, not twice").isEqualTo(3);
    }

    @Test
    void aClaimThatArrivesWhileTheSweepHoldsAReadyRowLosesAfterTheSweepDeletesIt() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID id = insert(MediaStatus.READY, owner, Instant.now().minus(Duration.ofHours(25)));
        storage.block = true;

        Future<Boolean> sweeping = pool.submit(() -> step.sweepOne(id));
        assertThat(storage.insideDelete.await(20, TimeUnit.SECONDS)).isTrue();
        Future<Integer> claiming = pool.submit(() -> new TransactionTemplate(transactions).execute(
                s -> repository.claim(id, owner, MediaPurpose.USER_AVATAR, Instant.now(), MediaStatus.READY, MediaStatus.ATTACHED)));
        Thread.sleep(300);
        assertThat(claiming.isDone()).as("the claim waits on the sweeper's row lock").isFalse();
        storage.release.countDown();

        assertThat(sweeping.get(20, TimeUnit.SECONDS)).isTrue();
        assertThat(claiming.get(20, TimeUnit.SECONDS)).as("after the sweep committed DELETED the claim's WHERE no longer matches").isZero();
        assertThat(statusOf(id)).isEqualTo("DELETED");
    }

    @Test
    void theSweepStepReChecksUnderTheLockSoARowAttachedMeanwhileIsNotDeleted() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID id = insert(MediaStatus.READY, owner, Instant.now().minus(Duration.ofHours(25)));
        // the runner's candidate list was read earlier; now the picture gets attached before the step locks it
        new TransactionTemplate(transactions).execute(
                s -> repository.claim(id, owner, MediaPurpose.USER_AVATAR, Instant.now(), MediaStatus.READY, MediaStatus.ATTACHED));

        boolean handled = step.sweepOne(id);

        assertThat(handled).isFalse();
        assertThat(statusOf(id)).isEqualTo("ATTACHED");
        assertThat(storage.deletes.get()).isZero();
    }

    @Test
    void thePurgeDeletesOnlyOldFinishedRowsAndOnlyUpToTheLimit() {
        Instant old = Instant.now().minus(Duration.ofDays(100));
        for (int i = 0; i < 5; i++) {
            insert(MediaStatus.DELETED, UUID.randomUUID(), old.plusSeconds(i));
        }
        UUID recent = insert(MediaStatus.DELETED, UUID.randomUUID(), Instant.now().minus(Duration.ofDays(10)));
        UUID oldAttached = insert(MediaStatus.ATTACHED, UUID.randomUUID(), old);

        int first = new TransactionTemplate(transactions).execute(s -> repository.purgeDeletedBefore(Instant.now().minus(Duration.ofDays(90)), 3));
        int second = new TransactionTemplate(transactions).execute(s -> repository.purgeDeletedBefore(Instant.now().minus(Duration.ofDays(90)), 3));

        assertThat(first).isEqualTo(3);
        assertThat(second).isEqualTo(2);
        assertThat(statusOf(recent)).isEqualTo("DELETED");
        assertThat(statusOf(oldAttached)).isEqualTo("ATTACHED");
    }

    @SuppressWarnings("unused")
    private static Media unusedImport() {
        return new Media();
    }

    @SuppressWarnings("unused")
    private static MediaBucket unusedBucket() {
        return MediaBucket.PUBLIC;
    }
}
