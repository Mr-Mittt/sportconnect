package com.sportconnect.social.post.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Answers.RETURNS_DEEP_STUBS;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.service.MediaServiceImpl;
import com.sportconnect.media.storage.PrivateUrlSigner;
import com.sportconnect.reference.api.service.ReferenceService;
import com.sportconnect.social.post.access.PostGate;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.service.HashtagService;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostHashtagRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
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
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.data.redis.core.StringRedisTemplate;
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
 * B13: the two races of pictures on posts, on a REAL PostgreSQL (the project's dev image) with two threads. Real
 * {@link PostServiceImpl}, {@link PostPictureService}, {@link MediaServiceImpl}, real repositories and tables; every other collaborator is a
 * mock. The storage move itself is not run here (the test flips the bucket column the real mover flips): the invariant under test is the database one, which
 * bucket the media rows end in.
 *
 * <ul>
 *   <li><b>Two edits changing the sport at once.</b> Both read the post as public, both move its picture for their own idea of the new
 *       audience (one to private, one stays public), then both reach the transaction. The row lock plus the stale check let only one
 *       through; the other is refused 409 {@code POST_CHANGED_RETRY} and puts the picture back where the saved post wants it. Without
 *       them the picture ends private on a public post (or the reverse). The media service makes both threads meet after their moves and
 *       before the lock, so the overlap is certain.</li>
 *   <li><b>Two posts claiming one picture.</b> The conditional claim lets one win; the loser fails and creates no post.</li>
 * </ul>
 *
 * <p>Not proven: two real server instances (two threads on one real database stand in for them), real object storage.
 */
@DataJpaTest
@ContextConfiguration(classes = PostPicturesPostgresRaceTest.Config.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PostPicturesPostgresRaceTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "postpicturerace")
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
                () -> "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/postpicturerace");
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "test");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.sql.init.mode", () -> "never");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
        // application-test.yml sets the H2 dialect through spring.jpa.properties, which beats database-platform (and renders jsonb as "format json")
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "8");
    }

    /** Makes the threads of one test meet after their bucket moves; a thread that waits in vain goes on after the timeout. */
    static class RendezvousMediaService implements MediaService {
        private final MediaService delegate;
        private final JdbcTemplate jdbc;
        volatile CountDownLatch meeting = new CountDownLatch(2);
        volatile boolean rendezvousOnMove;

        RendezvousMediaService(MediaService delegate, JdbcTemplate jdbc) {
            this.delegate = delegate;
            this.jdbc = jdbc;
        }

        @Override
        public void claim(UUID mediaId, UUID ownerId, MediaPurpose purpose) {
            delegate.claim(mediaId, ownerId, purpose);
        }

        @Override
        public void claim(UUID mediaId, UUID ownerId, Set<MediaPurpose> purposes) {
            delegate.claim(mediaId, ownerId, purposes);
        }

        @Override
        public void release(UUID mediaId) {
            delegate.release(mediaId);
        }

        @Override
        public Map<UUID, String> getUrls(Collection<UUID> mediaIds, MediaVariant variant) {
            return delegate.getUrls(mediaIds, variant);
        }

        @Override
        public void changeBucket(UUID mediaId, UUID ownerId, boolean toPublic) {
            // the real mover copies the objects and then flips this column; the copy is not what is raced here
            jdbc.update("UPDATE media SET bucket = ? WHERE id = ?", toPublic ? "PUBLIC" : "PRIVATE", mediaId);
            if (rendezvousOnMove) {
                CountDownLatch latch = meeting;
                latch.countDown();
                try {
                    latch.await(1500, TimeUnit.MILLISECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }
    }

    /** Meeting point INSIDE the edit transactions (the tag read happens after the save, before the commit); only used when set. */
    static volatile CountDownLatch insideTransaction;

    /** Not a {@code @Configuration}: the server's component scan would pick it up in every other IT. */
    @EntityScan(basePackages = {"com.sportconnect.social.post.entity", "com.sportconnect.media.entity"})
    @EnableJpaRepositories(basePackages = {"com.sportconnect.social.post.repository", "com.sportconnect.media.repository"})
    static class Config {
        @Bean
        MediaProperties properties() {
            return new MediaProperties();
        }

        @Bean
        RendezvousMediaService media(MediaRepository repository, MediaProperties properties, JdbcTemplate jdbc) {
            return new RendezvousMediaService(new MediaServiceImpl(repository, properties, new PrivateUrlSigner(properties), null), jdbc);
        }

        @Bean
        TransactionTemplate transactionTemplate(PlatformTransactionManager manager) {
            return new TransactionTemplate(manager);
        }

        @Bean
        PostServiceImpl postService(PostRepository posts, PostLikeRepository likes, CommentRepository comments,
                                    PostHashtagRepository postHashtags, RendezvousMediaService media, TransactionTemplate template) {
            UserSportProfileService profiles = mock(UserSportProfileService.class);
            when(profiles.hasActiveProfileForActiveSport(any(), any())).thenReturn(true);
            HashtagService hashtags = mock(HashtagService.class);
            when(hashtags.getTagsForPost(any())).thenAnswer(call -> {
                CountDownLatch latch = insideTransaction;
                if (latch != null) {
                    latch.countDown();
                    latch.await(1500, TimeUnit.MILLISECONDS);
                }
                return List.of();
            });
            PostPictureService pictures = new PostPictureService(media, mock(UserFriendService.class), mock(GroupService.class));
            return new PostServiceImpl(posts, likes, comments, postHashtags, mock(GroupService.class), mock(UserFriendService.class),
                    mock(UserService.class), hashtags, mock(StringRedisTemplate.class, RETURNS_DEEP_STUBS),
                    new ObjectMapper(), mock(PostGate.class), mock(PostOutboxWriter.class), mock(ReferenceService.class), profiles,
                    pictures, template);
        }
    }

    @Autowired
    private PostServiceImpl postService;
    @Autowired
    private RendezvousMediaService media;
    @Autowired
    private PostRepository posts;
    @Autowired
    private MediaRepository mediaRepository;
    @Autowired
    private JdbcTemplate jdbc;

    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    @BeforeEach
    void clean() {
        jdbc.update("DELETE FROM post_media");
        posts.deleteAll();
        mediaRepository.deleteAll();
        media.meeting = new CountDownLatch(2);
        media.rendezvousOnMove = false;
        insideTransaction = null;
    }

    @AfterEach
    void shutdown() {
        pool.shutdownNow();
    }

    private UUID picture(UUID owner, MediaBucket bucket, MediaStatus status, MediaPurpose purpose) {
        Media row = new Media();
        row.setOwnerUserId(owner);
        row.setPurpose(purpose);
        row.setBucket(bucket);
        row.setStatus(status);
        row.setContentType("image/webp");
        row.setSizeBytes(10);
        row.setCreatedAt(Instant.now());
        row.setStatusChangedAt(Instant.now());
        return mediaRepository.save(row).getId();
    }

    private CreatePostRequest request(Long sportId, UUID... mediaIds) {
        CreatePostRequest.CreatePostRequestBuilder b = CreatePostRequest.builder().content("race").postType(PostType.USER_FEED)
                .visibility("public").sportId(sportId);
        if (mediaIds.length > 0) {
            b.mediaIds(List.of(mediaIds));
        }
        return b.build();
    }

    /** Runs the callables at the same moment; returns each one's outcome (the value or the exception thrown). */
    private List<Object> race(List<Callable<?>> work) throws Exception {
        CyclicBarrier barrier = new CyclicBarrier(work.size());
        List<Future<Object>> futures = new ArrayList<>();
        for (Callable<?> callable : work) {
            futures.add(pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                try {
                    return callable.call();
                } catch (Exception e) {
                    return e;
                }
            }));
        }
        List<Object> results = new ArrayList<>();
        for (Future<Object> future : futures) {
            try {
                results.add(future.get(30, TimeUnit.SECONDS));
            } catch (ExecutionException e) {
                results.add(e.getCause());
            }
        }
        return results;
    }

    private MediaBucket bucketOf(UUID mediaId) {
        return MediaBucket.valueOf(jdbc.queryForObject("SELECT bucket FROM media WHERE id = ?", String.class, mediaId));
    }

    @Test
    void twoEditsChangingTheSportAtOnceLeaveThePictureInTheBucketOfTheSavedPost() throws Exception {
        UUID author = UUID.randomUUID();
        UUID pic = picture(author, MediaBucket.PUBLIC, MediaStatus.READY, MediaPurpose.POST_PUBLIC);
        long postId = postService.createPost(author, request(7L, pic)).getId();
        assertThat(bucketOf(pic)).isEqualTo(MediaBucket.PUBLIC);
        media.rendezvousOnMove = true;
        insideTransaction = new CountDownLatch(2); // both transactions meet after their save: without the row lock both would commit

        List<Object> results = race(List.of(
                () -> postService.updatePost(postId, author, request(null)),   // sport removed: private
                () -> postService.updatePost(postId, author, request(8L))));  // another sport: still public

        Long savedSport = jdbc.queryForObject("SELECT sport_id FROM posts WHERE id = ?", Long.class, postId);
        MediaBucket expected = savedSport == null ? MediaBucket.PRIVATE : MediaBucket.PUBLIC;
        assertThat(bucketOf(pic)).as("saved sport %s, outcomes %s", savedSport, results).isEqualTo(expected);
        long refused = results.stream().filter(r -> r instanceof ConflictException).count();
        assertThat(refused).as("exactly one edit loses and is told to retry: %s", results).isEqualTo(1);
        assertThat(((ConflictException) results.stream().filter(r -> r instanceof ConflictException).findFirst().orElseThrow())
                .getErrorCode()).isEqualTo("POST_CHANGED_RETRY");
    }

    @Test
    void twoPostsClaimingTheSamePictureLetExactlyOneWin() throws Exception {
        UUID author = UUID.randomUUID();
        UUID pic = picture(author, MediaBucket.PUBLIC, MediaStatus.READY, MediaPurpose.POST_PUBLIC);

        List<Object> results = race(List.of(
                () -> postService.createPost(author, request(7L, pic)),
                () -> postService.createPost(author, request(7L, pic))));

        long failed = results.stream().filter(r -> r instanceof Exception).count();
        assertThat(failed).as("one create fails: %s", results).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM posts", Integer.class)).as("the loser leaves no post").isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM post_media WHERE media_id = ?", Integer.class, pic)).isEqualTo(1);
        assertThat(mediaRepository.findById(pic).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
    }
}
