package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.service.MediaBucketMover;
import com.sportconnect.media.service.MediaSweepStep;
import com.sportconnect.media.storage.MediaStorage;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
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
        /** MEDIA-5: "bucket/key" of every object the storage holds (put adds, delete removes). */
        final Set<String> objects = ConcurrentHashMap.newKeySet();
        volatile CountDownLatch insideDelete = new CountDownLatch(1);
        volatile CountDownLatch release = new CountDownLatch(1);
        volatile boolean block;

        @Override
        public ObjectInfo head(String bucket, String key) {
            return objects.contains(bucket + "/" + key) ? new ObjectInfo(1L) : null;
        }

        @Override
        public byte[] get(String bucket, String key) {
            return new byte[] {1, 2, 3};
        }

        @Override
        public void put(String bucket, String key, byte[] data, String contentType, String cacheControl) {
            objects.add(bucket + "/" + key);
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
            objects.remove(bucket + "/" + key);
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
        MediaBucketMover mover(MediaRepository repository, BlockingStorage storage, MediaProperties properties,
                               PlatformTransactionManager transactionManager) {
            return new MediaBucketMover(repository, storage, properties, transactionManager);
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
    private MediaBucketMover mover;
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
        // MEDIA-5: the later migrations too, so V136 and V140 are proven to apply on a real PostgreSQL
        for (String migration : List.of("V136__media_purpose_group_fund_qr.sql", "V140__media_post_purposes_and_cleanup_bucket.sql")) {
            jdbc.execute(new String(MediaPostgresRaceTest.class.getClassLoader()
                    .getResourceAsStream("db/changelog/changes/" + migration).readAllBytes(), StandardCharsets.UTF_8));
        }
        storage.objects.clear();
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

    // ---- MEDIA-5: moving a picture between buckets ---------------------------------------------------------------------------------

    private UUID insertMoved(MediaStatus status, UUID owner, Instant changedAt, MediaBucket bucket, MediaBucket cleanup) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO media (id, owner_user_id, purpose, bucket, status, content_type, size_bytes, cleanup_bucket, created_at, "
                        + "status_changed_at) VALUES (?, ?, 'POST_PRIVATE', ?, ?, 'image/jpeg', 10, ?, ?, ?)", id, owner, bucket.name(),
                status.name(), cleanup == null ? null : cleanup.name(), java.sql.Timestamp.from(changedAt), java.sql.Timestamp.from(changedAt));
        return id;
    }

    private int switched(UUID id, MediaBucket from, MediaBucket to, Set<MediaStatus> movable) {
        Integer rows = new TransactionTemplate(transactions).execute(s -> repository.switchBucket(id, from, to, Instant.now(), movable));
        return rows == null ? -1 : rows;
    }

    private String bucketOf(UUID id) {
        return jdbc.queryForObject("SELECT bucket FROM media WHERE id = ?", String.class, id);
    }

    private String cleanupOf(UUID id) {
        return jdbc.queryForObject("SELECT cleanup_bucket FROM media WHERE id = ?", String.class, id);
    }

    private void putVariants(UUID id, String bucket) {
        storage.objects.add(bucket + "/m/" + id + "/full.webp");
        storage.objects.add(bucket + "/m/" + id + "/thumb.webp");
    }

    /** Runs the callables at the same moment, each in its own thread and with no surrounding transaction (the mover opens its own). */
    private <T> List<T> raceUnwrapped(List<Callable<T>> work) throws Exception {
        CyclicBarrier barrier = new CyclicBarrier(work.size());
        List<Future<T>> futures = new ArrayList<>();
        for (Callable<T> callable : work) {
            futures.add(pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return callable.call();
            }));
        }
        List<T> results = new ArrayList<>();
        for (Future<T> future : futures) {
            results.add(future.get(30, TimeUnit.SECONDS));
        }
        return results;
    }

    @Test
    void twoMovesOfOnePictureToTheSameBucketBothSucceedAndTheRowSwitchesOnce() throws Exception {
        for (int round = 0; round < 10; round++) {
            UUID owner = UUID.randomUUID();
            UUID id = insertMoved(MediaStatus.ATTACHED, owner, Instant.now(), MediaBucket.PRIVATE, null);
            putVariants(id, "sc-media-private");
            Callable<Boolean> move = () -> {
                mover.move(id, owner, true);
                return true;
            };

            List<Boolean> done = raceUnwrapped(List.of(move, move));

            assertThat(done).as("round " + round + ": the loser sees the row already in the target and succeeds").containsExactly(true, true);
            assertThat(bucketOf(id)).isEqualTo("PUBLIC");
            assertThat(cleanupOf(id)).isEqualTo("PRIVATE");
            assertThat(storage.objects).contains("sc-media-public/m/" + id + "/full.webp", "sc-media-public/m/" + id + "/thumb.webp");
        }
    }

    @Test
    void theSwitchMovesOnlyAReadyOrAttachedPictureThatIsStillInTheBucketItWasReadFrom() {
        Set<MediaStatus> movable = Set.of(MediaStatus.READY, MediaStatus.ATTACHED);
        UUID attached = insertMoved(MediaStatus.ATTACHED, UUID.randomUUID(), Instant.now(), MediaBucket.PRIVATE, null);
        UUID ready = insertMoved(MediaStatus.READY, UUID.randomUUID(), Instant.now(), MediaBucket.PRIVATE, null);
        UUID released = insertMoved(MediaStatus.RELEASED, UUID.randomUUID(), Instant.now(), MediaBucket.PRIVATE, null);
        UUID pending = insertMoved(MediaStatus.PENDING, UUID.randomUUID(), Instant.now(), MediaBucket.PRIVATE, null);
        UUID elsewhere = insertMoved(MediaStatus.ATTACHED, UUID.randomUUID(), Instant.now(), MediaBucket.PUBLIC, null);

        assertThat(switched(attached, MediaBucket.PRIVATE, MediaBucket.PUBLIC, movable)).isEqualTo(1);
        assertThat(switched(ready, MediaBucket.PRIVATE, MediaBucket.PUBLIC, movable)).isEqualTo(1);
        assertThat(switched(released, MediaBucket.PRIVATE, MediaBucket.PUBLIC, movable))
                .as("a released picture is never moved").isZero();
        assertThat(switched(pending, MediaBucket.PRIVATE, MediaBucket.PUBLIC, movable))
                .as("an unconfirmed upload is never moved").isZero();
        assertThat(switched(elsewhere, MediaBucket.PRIVATE, MediaBucket.PUBLIC, movable))
                .as("a picture no longer in the bucket the caller read it from is not switched").isZero();
        assertThat(bucketOf(attached)).isEqualTo("PUBLIC");
        assertThat(cleanupOf(attached)).isEqualTo("PRIVATE");
        assertThat(bucketOf(released)).isEqualTo("PRIVATE");
        assertThat(cleanupOf(released)).isNull();
    }

    @Test
    void aMoveAndAReleaseOfTheSamePictureLeaveNothingBehindWhicheverWins() throws Exception {
        for (int round = 0; round < 20; round++) {
            storage.objects.clear();
            storage.deletes.set(0);
            UUID owner = UUID.randomUUID();
            UUID id = insertMoved(MediaStatus.ATTACHED, owner, Instant.now().minusSeconds(60), MediaBucket.PRIVATE, null);
            putVariants(id, "sc-media-private");
            Callable<Integer> release = () -> new TransactionTemplate(transactions).execute(
                    s -> repository.release(id, Instant.now(), MediaStatus.ATTACHED, MediaStatus.RELEASED));
            Callable<Integer> switchBucket = () -> new TransactionTemplate(transactions).execute(
                    s -> repository.switchBucket(id, MediaBucket.PRIVATE, MediaBucket.PUBLIC, Instant.now(),
                            Set.of(MediaStatus.READY, MediaStatus.ATTACHED)));

            List<Integer> rows = raceUnwrapped(List.of(release, switchBucket));

            assertThat(rows.get(0)).as("round " + round + ": the release always wins its own update").isEqualTo(1);
            assertThat(statusOf(id)).isEqualTo("RELEASED");
            boolean switched = rows.get(1) == 1;
            assertThat(bucketOf(id)).isEqualTo(switched ? "PUBLIC" : "PRIVATE");
            assertThat(cleanupOf(id)).isEqualTo(switched ? "PRIVATE" : null);
            if (switched) {
                putVariants(id, "sc-media-public"); // what the mover wrote before the switch
            }

            assertThat(step.sweepOne(id)).isTrue();

            assertThat(storage.objects).as("round " + round + ": the sweep leaves no object in either bucket").isEmpty();
            assertThat(statusOf(id)).isEqualTo("DELETED");
        }
    }

    @Test
    void aMoveBackThatWaitsOnTheSweepsRowLockWritesTheObjectsAgainWhenTheSweepDeletedThem() throws Exception {
        UUID owner = UUID.randomUUID();
        // the picture went private -> public earlier: it lives in PUBLIC, the PRIVATE copies wait for the sweep (grace passed)
        UUID id = insertMoved(MediaStatus.ATTACHED, owner, Instant.now().minus(Duration.ofMinutes(20)), MediaBucket.PUBLIC, MediaBucket.PRIVATE);
        putVariants(id, "sc-media-public");
        putVariants(id, "sc-media-private");
        storage.block = true;

        Future<Boolean> sweeping = pool.submit(() -> step.sweepOne(id));
        assertThat(storage.insideDelete.await(20, TimeUnit.SECONDS)).as("the sweep holds the row, inside its first delete").isTrue();
        Future<Void> movingBack = pool.submit(() -> {
            mover.move(id, owner, false);
            return null;
        });
        Thread.sleep(500);
        assertThat(movingBack.isDone()).as("the move wrote its copies and now waits on the sweep's row lock").isFalse();
        storage.release.countDown();

        assertThat(sweeping.get(20, TimeUnit.SECONDS)).isTrue();
        movingBack.get(20, TimeUnit.SECONDS);

        assertThat(bucketOf(id)).isEqualTo("PRIVATE");
        assertThat(cleanupOf(id)).isEqualTo("PUBLIC");
        assertThat(storage.objects).as("the sweep deleted the PRIVATE copies after the move wrote them: the move wrote them again")
                .contains("sc-media-private/m/" + id + "/full.webp", "sc-media-private/m/" + id + "/thumb.webp");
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
