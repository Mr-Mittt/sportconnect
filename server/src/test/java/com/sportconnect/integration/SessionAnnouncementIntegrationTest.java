package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.location.entity.Location;
import com.sportconnect.location.repository.LocationRepository;
import com.sportconnect.session.api.dto.CreateSessionRequest;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.UpdateSessionRequest;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.service.SessionAnnouncer;
import com.sportconnect.session.service.SessionGenerationService;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-100 through the real pipeline: a standalone public session that becomes {@code SCHEDULED} (created complete, or moved
 * there by {@code scheduleSession}) gets one {@code SESSION_ANNOUNCEMENT} post, made after the session's transaction commits on
 * another thread. Real {@code SessionServiceImpl}, the after-commit listener, {@code SessionAnnouncer}, {@code PostServiceImpl},
 * the Home feed query and the unique key on {@code source_session_id}. {@code SessionAnnouncerSpec} covers every skip rule with
 * mocks. Not run: PostgreSQL's own index, two real instances.
 */
class SessionAnnouncementIntegrationTest extends RedisBaseIT {

    private static final long COUNTRY = 1L;
    private static final long REGION = 21L;
    private static final long HOST_COUNTRY = 2L;
    private static final long HOST_REGION = 33L;

    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository participantRepository;
    @Autowired private SessionOutboxEventRepository outboxRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private LocationRepository locationRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;
    @Autowired private SessionAnnouncer announcer;
    @Autowired private SessionGenerationService sessionGenerationService;
    @Autowired private PostService postService;

    private UUID hostId;
    private UUID readerId;
    private Long sportId;
    private Long otherSportId;
    private Long regionLocationId;
    private Long regionlessLocationId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        hostId = createUserWithRoles(true, "USER");
        readerId = createUserWithRoles(true, "USER");
        sportId = sportRepository.save(Sport.builder().name("SESSION-100 " + UUID.randomUUID()).isActive(true).build()).getId();
        otherSportId = sportRepository.save(Sport.builder().name("SESSION-100 other " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
        regionLocationId = locationRepository.save(Location.builder().sportId(sportId).name("Court A").createdBy(hostId)
                .countryId(COUNTRY).regionId(REGION).build()).getId();
        regionlessLocationId = locationRepository.save(Location.builder().sportId(sportId).name("Court B").createdBy(hostId).build()).getId();
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        outboxRepository.deleteAll();
        commentRepository.deleteAll();
        participantRepository.deleteAll();
        sessionRepository.deleteAll();
        postRepository.deleteAll();
        locationRepository.deleteAll();
        userRepository.deleteAll();
        sportRepository.deleteAll();
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private void giveHostRegion(long countryId, long regionId) {
        User host = userRepository.findById(hostId).orElseThrow();
        host.setCountryId(countryId);
        host.setRegionId(regionId);
        userRepository.save(host);
    }

    private CreateSessionRequest.CreateSessionRequestBuilder complete(Long locationId) {
        return CreateSessionRequest.builder().title("Friday hoops").sportId(sportId).locationId(locationId)
                .feeType(FeeType.FREE).scheduledStart(Instant.now().plusSeconds(86400)).durationMinutes(90).capacity(10).gameMood(5);
    }

    private JsonNode createAs(UUID userId, CreateSessionRequest request) throws Exception {
        String body = mockMvc.perform(post("/api/sessions").header("Authorization", bearer(userId))
                        .contentType(MediaType.APPLICATION_JSON).content(toJson(request)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("data");
    }

    private List<Post> announcements() {
        return postRepository.findAll().stream().filter(p -> p.getPostType() == PostType.SESSION_ANNOUNCEMENT).toList();
    }

    private Post awaitOneAnnouncement() {
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(announcements()).hasSize(1));
        return announcements().get(0);
    }

    private void assertNoAnnouncementForAWhile() {
        await().during(Duration.ofSeconds(2)).atMost(Duration.ofSeconds(5)).untilAsserted(() -> assertThat(announcements()).isEmpty());
    }

    @Test
    void aCompletePublicSession_isAnnouncedOnce_withItsSportRegionHostAndSessionId() throws Exception {
        JsonNode created = createAs(hostId, complete(regionLocationId).build());
        long sessionId = created.get("id").asLong();

        Post post = awaitOneAnnouncement();

        assertThat(created.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(post.getUserId()).isEqualTo(hostId);
        assertThat(post.getSportId()).isEqualTo(sportId);
        assertThat(post.getTargetCountryId()).isEqualTo(COUNTRY);
        assertThat(post.getTargetRegionId()).isEqualTo(REGION);
        assertThat(post.getSourceSessionId()).isEqualTo(sessionId);
        assertThat(post.getVisibility()).isEqualTo("public");
        assertThat(post.getSystemCode()).isEqualTo(SystemCode.SESSION_ANNOUNCED);
        assertThat(post.getSystemParams()).containsEntry("sessionId", String.valueOf(sessionId)).containsEntry("title", "Friday hoops");
    }

    @Test
    void aPreparingSession_isNotAnnounced_andOneMovedToScheduled_isAnnouncedWithTheHostsRegionWhenItsLocationHasNone() throws Exception {
        giveHostRegion(HOST_COUNTRY, HOST_REGION);
        JsonNode created = createAs(hostId, CreateSessionRequest.builder().title("Friday hoops").sportId(sportId)
                .scheduledStart(Instant.now().plusSeconds(86400)).capacity(10).gameMood(5).build());
        long sessionId = created.get("id").asLong();
        assertThat(created.get("status").asText()).isEqualTo("PREPARING");
        assertNoAnnouncementForAWhile();

        mockMvc.perform(put("/api/sessions/{id}", sessionId).header("Authorization", bearer(hostId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(UpdateSessionRequest.builder().locationId(regionlessLocationId).feeType(FeeType.FREE).durationMinutes(90).build())))
                .andExpect(status().isOk());
        assertThat(announcements()).as("an edit alone announces nothing").isEmpty();
        mockMvc.perform(post("/api/sessions/{id}/schedule", sessionId).header("Authorization", bearer(hostId))).andExpect(status().isOk());

        Post post = awaitOneAnnouncement();
        assertThat(post.getSourceSessionId()).isEqualTo(sessionId);
        assertThat(post.getTargetCountryId()).isEqualTo(HOST_COUNTRY);
        assertThat(post.getTargetRegionId()).isEqualTo(HOST_REGION);
    }

    @Test
    void aPrivateSession_andASessionWithNoRegionAnywhere_createNoPost_andTheSessionIsStillCreated() throws Exception {
        JsonNode priv = createAs(hostId, complete(regionLocationId).isPublic(false).build());
        JsonNode noRegion = createAs(hostId, complete(regionlessLocationId).build());

        assertNoAnnouncementForAWhile();
        assertThat(priv.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(noRegion.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(sessionRepository.findById(noRegion.get("id").asLong()).orElseThrow().getStatus()).isEqualTo(SessionStatus.SCHEDULED);
    }

    @Test
    void aSecondAnnouncement_ofTheSameSession_isRefused_evenWhenManyRaceForIt() throws Exception {
        long sessionId = createAs(hostId, complete(regionLocationId).build()).get("id").asLong();
        awaitOneAnnouncement();

        assertThat(announcer.announce(sessionId)).isEqualTo(SessionAnnouncer.Outcome.ALREADY_ANNOUNCED);

        // a session nobody announced yet, then eight threads at once: the unique key lets exactly one post through
        Post first = announcements().get(0);
        postRepository.delete(first);
        ExecutorService pool = Executors.newFixedThreadPool(8);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<SessionAnnouncer.Outcome>> results = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            results.add(pool.submit(() -> {
                start.await();
                return announcer.announce(sessionId);
            }));
        }
        start.countDown();
        int created = 0;
        for (Future<SessionAnnouncer.Outcome> result : results) {
            if (result.get() == SessionAnnouncer.Outcome.CREATED) {
                created++;
            }
        }
        pool.shutdown();
        assertThat(created).isEqualTo(1);
        assertThat(announcements()).hasSize(1);
    }

    @Test
    void theAnnouncement_reachesTheHomeFeedOfItsRegionAndSport_andNobodyElses() throws Exception {
        createAs(hostId, complete(regionLocationId).build());
        Post post = awaitOneAnnouncement();

        assertThat(feedIds(readerId, "?sportId=" + sportId + "&countryId=" + COUNTRY + "&regionId=" + REGION)).contains(post.getId());
        assertThat(feedIds(readerId, "?countryId=" + COUNTRY + "&regionId=" + REGION)).as("any sport pill").contains(post.getId());
        assertThat(feedIds(readerId, "?sportId=" + otherSportId + "&countryId=" + COUNTRY + "&regionId=" + REGION)).as("another sport").doesNotContain(post.getId());
        assertThat(feedIds(readerId, "?sportId=" + sportId + "&countryId=" + COUNTRY + "&regionId=999")).as("another region").doesNotContain(post.getId());
        assertThat(feedIds(readerId, "")).as("no community selected").doesNotContain(post.getId());
    }

    @Test
    void theAnnouncement_cannotBeCreatedEditedOrDeletedThroughThePostsApi_evenByItsHost() throws Exception {
        createAs(hostId, complete(regionLocationId).build());
        Post post = awaitOneAnnouncement();

        mockMvc.perform(post("/api/posts").header("Authorization", bearer(hostId)).contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(Map.of("content", "fake", "postType", "SESSION_ANNOUNCEMENT"))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/posts/{id}", post.getId()).header("Authorization", bearer(hostId)).contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(Map.of("content", "edited"))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(delete("/api/posts/{id}", post.getId()).header("Authorization", bearer(hostId))).andExpect(status().isBadRequest());
        assertThat(postRepository.findById(post.getId()).orElseThrow().getContent()).isEqualTo(post.getContent());
        assertThat(postRepository.findById(post.getId()).orElseThrow().getIsActive()).isTrue();
    }

    /** The session's own start and end moved to {@code startOffsetSeconds} / {@code endOffsetSeconds} from now (negative = past). */
    private void moveTimes(long sessionId, long startOffsetSeconds, long endOffsetSeconds) {
        Session session = sessionRepository.findById(sessionId).orElseThrow();
        session.setScheduledStart(Instant.now().plusSeconds(startOffsetSeconds));
        session.setScheduledEndAt(Instant.now().plusSeconds(endOffsetSeconds));
        sessionRepository.save(session);
    }

    private void awaitRemoved(long postId) {
        await().atMost(Duration.ofSeconds(10)).untilAsserted(
                () -> assertThat(postRepository.findById(postId).orElseThrow().getIsActive()).isFalse());
    }

    private void assertStillThereForAWhile(long postId) {
        await().during(Duration.ofSeconds(2)).atMost(Duration.ofSeconds(5)).untilAsserted(
                () -> assertThat(postRepository.findById(postId).orElseThrow().getIsActive()).isTrue());
    }

    // -- SESSION-113: the announcement leaves the feed when the session starts, is cancelled or completes ---------------------

    @Test
    void aSessionThatStarts_losesItsAnnouncement_butNotItsDiscussionPost_andAnotherScheduledSessionKeepsItsOwn() throws Exception {
        long started = createAs(hostId, complete(regionLocationId).build()).get("id").asLong();
        long later = createAs(hostId, complete(regionLocationId).title("Saturday hoops").build()).get("id").asLong();
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(announcements()).hasSize(2));
        Post startedPost = announcements().stream().filter(p -> p.getSourceSessionId() == started).findFirst().orElseThrow();
        Post laterPost = announcements().stream().filter(p -> p.getSourceSessionId() == later).findFirst().orElseThrow();
        Long discussionPostId = sessionRepository.findById(started).orElseThrow().getPostId();
        assertThat(feedIds(readerId, "?countryId=" + COUNTRY + "&regionId=" + REGION)).contains(startedPost.getId());

        moveTimes(started, -60, 3600);
        sessionGenerationService.startOngoingSessions();

        awaitRemoved(startedPost.getId());
        assertThat(sessionRepository.findById(started).orElseThrow().getStatus()).isEqualTo(SessionStatus.ONGOING);
        assertThat(feedIds(readerId, "?countryId=" + COUNTRY + "&regionId=" + REGION))
                .doesNotContain(startedPost.getId()).contains(laterPost.getId());
        assertThat(postRepository.findById(discussionPostId).orElseThrow().getIsActive()).as("the comment thread anchor stays").isTrue();
        assertStillThereForAWhile(laterPost.getId());
    }

    @Test
    void aCancelledSession_losesItsAnnouncement() throws Exception {
        long sessionId = createAs(hostId, complete(regionLocationId).build()).get("id").asLong();
        Post post = awaitOneAnnouncement();

        mockMvc.perform(post("/api/sessions/{id}/cancel", sessionId).header("Authorization", bearer(hostId))).andExpect(status().isOk());

        awaitRemoved(post.getId());
        assertThat(feedIds(readerId, "?countryId=" + COUNTRY + "&regionId=" + REGION)).doesNotContain(post.getId());
    }

    @Test
    void aScheduledSessionClosedStraightToCompleted_neverOngoing_losesItsAnnouncement() throws Exception {
        long sessionId = createAs(hostId, complete(regionLocationId).build()).get("id").asLong();
        Post post = awaitOneAnnouncement();

        moveTimes(sessionId, -7200, -3600);
        sessionGenerationService.closePastSessions();

        awaitRemoved(post.getId());
        assertThat(sessionRepository.findById(sessionId).orElseThrow().getStatus()).isEqualTo(SessionStatus.COMPLETED);
    }

    @Test
    void removingTwice_isHarmless_andARemovedAnnouncementIsNeverMadeAgain() throws Exception {
        long sessionId = createAs(hostId, complete(regionLocationId).build()).get("id").asLong();
        Post post = awaitOneAnnouncement();

        assertThat(postService.deactivateSessionAnnouncementPosts(List.of(sessionId))).isEqualTo(1);
        assertThat(postService.deactivateSessionAnnouncementPosts(List.of(sessionId))).isZero();
        assertThat(postService.deactivateSessionAnnouncementPosts(List.of(999_999L))).isZero();

        assertThat(postRepository.findById(post.getId()).orElseThrow().getIsActive()).isFalse();
        assertThat(announcer.announce(sessionId)).isEqualTo(SessionAnnouncer.Outcome.ALREADY_ANNOUNCED);
    }

    @Test
    void onlyAnAnnouncementPost_isRemoved_notAnotherPostTypeThatNamesTheSession() {
        Post other = postRepository.save(Post.builder().userId(hostId).postType(PostType.USER_FEED).content("not an announcement")
                .visibility("public").sourceSessionId(777L).build());

        assertThat(postService.deactivateSessionAnnouncementPosts(List.of(777L))).isZero();

        assertThat(postRepository.findById(other.getId()).orElseThrow().getIsActive()).isTrue();
    }

    private List<Long> feedIds(UUID viewer, String query) throws Exception {
        String body = mockMvc.perform(get("/api/posts/feed" + query).header("Authorization", bearer(viewer)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<Long> ids = new ArrayList<>();
        objectMapper.readTree(body).get("data").get("content").forEach(p -> ids.add(Long.parseLong(p.get("id").asText())));
        return ids;
    }
}
