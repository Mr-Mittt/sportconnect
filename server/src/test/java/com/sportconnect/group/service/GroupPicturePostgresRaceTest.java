package com.sportconnect.group.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Answers.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.group.api.dto.GroupPicture;
import com.sportconnect.group.api.service.GroupFundService;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupRole;
import com.sportconnect.group.repository.GroupInvitationInviterRepository;
import com.sportconnect.group.repository.GroupInvitationRepository;
import com.sportconnect.group.repository.GroupJoinRequestRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupPinnedPostRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.repository.GroupRoleRepository;
import com.sportconnect.group.repository.GroupSettingsRepository;
import com.sportconnect.group.repository.GroupTypeRepository;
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
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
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
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.data.redis.core.StringRedisTemplate;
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
 * B35: the row lock that {@code setGroupPicture} / {@code removeGroupPicture} take on the group, on a REAL PostgreSQL (the project's dev
 * image) with two threads. Real {@link GroupServiceImpl}, real {@link MediaServiceImpl}, real repositories and tables; every other
 * collaborator is a mock.
 *
 * <p>The race: two admins replace the avatar of one group at once. Without the lock both read the same stored media id, both release it,
 * each attaches its own new picture, and the one that commits second wins the row: the other picture stays {@code ATTACHED} with
 * nothing pointing at it, for good. With the lock the second call waits, then sees the first one's picture, releases it and attaches
 * its own. The media service here makes both threads meet inside {@code claim} (a rendezvous with a timeout), so without the lock the
 * overlap is certain, not left to timing; with the lock the first thread simply runs into the timeout and goes on.
 *
 * <p>Lives in the {@code group.service} package only to reach that package's collaborators when wiring the service. Not proven: two real
 * server instances (two threads on one real database stand in for them).
 */
@DataJpaTest
@ContextConfiguration(classes = GroupPicturePostgresRaceTest.Config.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class GroupPicturePostgresRaceTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "grouppicturerace")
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
                () -> "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/grouppicturerace");
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "test");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        // the server's test resources carry an H2 schema.sql and an H2 dialect: neither belongs on this database
        registry.add("spring.sql.init.mode", () -> "never");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "8");
    }

    /** Makes the threads of one test meet inside {@code claim}; a thread that waits in vain (the other is held by the lock) goes on after the timeout. */
    static class RendezvousMediaService implements MediaService {
        private final MediaService delegate;
        volatile CountDownLatch meeting = new CountDownLatch(2);

        RendezvousMediaService(MediaService delegate) {
            this.delegate = delegate;
        }

        @Override
        public void claim(UUID mediaId, UUID ownerId, MediaPurpose purpose) {
            CountDownLatch latch = meeting;
            latch.countDown();
            try {
                latch.await(1500, TimeUnit.MILLISECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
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
            delegate.changeBucket(mediaId, ownerId, toPublic);
        }
    }

    /**
     * Deliberately NOT annotated {@code @Configuration} or {@code @TestConfiguration}: the server's component scan of {@code com.sportconnect}
     * would pick it up in every other IT. A bare class with {@code @Bean} methods is used only where {@code @ContextConfiguration} names it.
     */
    @EntityScan(basePackages = {"com.sportconnect.group.entity", "com.sportconnect.media.entity"})
    @EnableJpaRepositories(basePackages = {"com.sportconnect.group.repository", "com.sportconnect.media.repository"})
    static class Config {
        @Bean
        MediaProperties properties() {
            return new MediaProperties();
        }

        @Bean
        RendezvousMediaService media(MediaRepository repository, MediaProperties properties) {
            return new RendezvousMediaService(new MediaServiceImpl(repository, properties, new PrivateUrlSigner(properties), null));
        }

        @Bean
        UserService userService() {
            UserService users = mock(UserService.class);
            // every caller in this test is an active account
            when(users.getActiveUserIds(any())).thenAnswer(call -> new HashSet<UUID>(call.getArgument(0)));
            return users;
        }

        @Bean
        GroupServiceImpl groupService(GroupRepository groups, GroupMemberRepository members, GroupJoinRequestRepository joinRequests,
                                      GroupSettingsRepository settings, GroupRoleRepository roles, GroupTypeRepository types,
                                      UserService users, GroupPinnedPostRepository pins, GroupInvitationRepository invitations,
                                      GroupInvitationInviterRepository inviters, RendezvousMediaService media) {
            return new GroupServiceImpl(groups, members, joinRequests, settings, roles, types, users, mock(UserFriendService.class),
                    mock(SportService.class), mock(UserSportProfileService.class), mock(PostService.class), pins, invitations, inviters,
                    mock(StringRedisTemplate.class, RETURNS_DEEP_STUBS), new ObjectMapper(), mock(ReferenceService.class),
                    mock(GroupFundService.class), mock(GroupMembershipEventPublisher.class), new GroupPictures(media));
        }
    }

    @Autowired
    private GroupServiceImpl groupService;
    @Autowired
    private RendezvousMediaService media;
    @Autowired
    private GroupRepository groups;
    @Autowired
    private GroupMemberRepository members;
    @Autowired
    private GroupRoleRepository roles;
    @Autowired
    private MediaRepository mediaRepository;
    @Autowired
    private JdbcTemplate jdbc;

    private final ExecutorService pool = Executors.newFixedThreadPool(4);

    private Integer ownerRoleId;
    private Integer adminRoleId;

    @BeforeEach
    void clean() {
        mediaRepository.deleteAll();
        members.deleteAll();
        groups.deleteAll();
        roles.deleteAll();
        media.meeting = new CountDownLatch(2);
        ownerRoleId = role("group_owner", 3);
        adminRoleId = role("group_admin", 2);
    }

    @AfterEach
    void shutdown() {
        pool.shutdownNow();
    }

    private Integer role(String name, int level) {
        GroupRole role = new GroupRole();
        role.setRoleName(name);
        role.setLevel(level);
        role.setCreatedAt(Instant.now());
        return roles.save(role).getId();
    }

    private Long group(UUID createdBy, UUID avatarMediaId) {
        return groups.save(Group.builder().countryId(1L).regionId(1L).groupName("Race group " + UUID.randomUUID())
                .createdBy(createdBy).isPrivate(false).isActive(true).avatarMediaId(avatarMediaId).build()).getId();
    }

    private UUID admin(Long groupId, Integer roleId) {
        UUID user = UUID.randomUUID();
        members.save(GroupMember.builder().groupId(groupId).userId(user).roleId(roleId).build());
        return user;
    }

    private UUID picture(UUID owner, MediaStatus status) {
        Media row = new Media();
        row.setOwnerUserId(owner);
        row.setPurpose(MediaPurpose.GROUP_AVATAR);
        row.setBucket(MediaBucket.PRIVATE);
        row.setStatus(status);
        row.setContentType("image/webp");
        row.setSizeBytes(10);
        row.setCreatedAt(Instant.now());
        row.setStatusChangedAt(Instant.now());
        return mediaRepository.save(row).getId();
    }

    private String statusOf(UUID mediaId) {
        return jdbc.queryForObject("SELECT status FROM media WHERE id = ?", String.class, mediaId);
    }

    private UUID storedAvatar(Long groupId) {
        return jdbc.queryForObject("SELECT avatar_media_id FROM groups WHERE id = ?", UUID.class, groupId);
    }

    /** Runs the callables at the same moment, each on its own thread and connection (the service opens its own transaction). */
    private <T> List<T> race(List<Callable<T>> work) throws Exception {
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

    /** The invariant: the group's stored picture is the only one of these that is attached; nothing is left attached with no holder. */
    private void assertNothingLeaksFor(Long groupId, UUID... pictures) {
        UUID stored = storedAvatar(groupId);
        for (UUID picture : pictures) {
            String expected = picture.equals(stored) ? "ATTACHED" : "RELEASED";
            assertThat(statusOf(picture)).as("picture %s (stored avatar: %s)", picture, stored).isEqualTo(expected);
        }
    }

    @Test
    void twoAdminsReplacingTheAvatarAtOnceNeverLeaveAnAttachedPictureNobodyPointsAt() throws Exception {
        UUID creator = UUID.randomUUID();
        UUID oldPicture = picture(creator, MediaStatus.ATTACHED);
        Long groupId = group(creator, oldPicture);
        UUID adminA = admin(groupId, adminRoleId);
        UUID adminB = admin(groupId, ownerRoleId);
        UUID b = picture(adminA, MediaStatus.READY);
        UUID c = picture(adminB, MediaStatus.READY);

        race(List.of(
                () -> groupService.setGroupPicture(groupId, adminA, GroupPicture.AVATAR, b),
                () -> groupService.setGroupPicture(groupId, adminB, GroupPicture.AVATAR, c)));

        assertThat(storedAvatar(groupId)).isIn(b, c);
        assertNothingLeaksFor(groupId, oldPicture, b, c);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media WHERE status = 'ATTACHED'", Integer.class))
                .as("exactly one attached picture").isEqualTo(1);
    }

    @Test
    void anAdminSettingAPictureAndAnotherRemovingItAtOnceEndInAConsistentState() throws Exception {
        UUID creator = UUID.randomUUID();
        UUID current = picture(creator, MediaStatus.ATTACHED);
        Long groupId = group(creator, current);
        UUID adminA = admin(groupId, adminRoleId);
        UUID adminB = admin(groupId, ownerRoleId);
        UUID next = picture(adminA, MediaStatus.READY);

        race(List.of(
                () -> groupService.setGroupPicture(groupId, adminA, GroupPicture.AVATAR, next),
                () -> groupService.removeGroupPicture(groupId, adminB, GroupPicture.AVATAR)));

        assertNothingLeaksFor(groupId, current, next);
    }
}
