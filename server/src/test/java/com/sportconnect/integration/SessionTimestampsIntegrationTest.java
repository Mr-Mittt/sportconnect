package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionOutboxEvent;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;

/**
 * C13 slice 4: the session times ({@code createdAt}, {@code updatedAt}, {@code cancelledAt}) and the outbox row times come from
 * {@code timestamptz} columns and are instants: the JSON ends in {@code Z} and is the real moment (no hours of offset), through the real
 * request pipeline and a real database round trip. The outbox rows are written by the same cancel and carry the {@code common}
 * base class's instants.
 */
class SessionTimestampsIntegrationTest extends RedisBaseIT {

    private static final Pattern INSTANT = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$");

    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository participantRepository;
    @Autowired private SessionOutboxEventRepository outboxRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private UUID hostId;
    private Long sessionId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        hostId = createUserWithRoles(true, "USER");
        Long sportId = sportRepository.save(Sport.builder().name("C13 slice 4 " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
        Long postId = postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SESSION_POST)
                .content("Session: c13").visibility("private").isActive(true).build()).getId();
        sessionId = sessionRepository.save(Session.builder().title("C13 session").isPublic(true).postId(postId)
                .sessionType(SessionType.STANDALONE).createdBy(hostId).sportId(sportId).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).scheduledEndAt(Instant.now().plusSeconds(90000))
                .status(SessionStatus.SCHEDULED).capacity(10).feeType(FeeType.FREE).initialSlot(0).autoApprove(false)
                .build()).getId();
        participantRepository.save(SessionParticipant.builder().sessionId(sessionId).userId(hostId).status(ParticipantStatus.JOINED).build());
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
        userRepository.deleteAll();
        sportRepository.deleteAll();
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private void assertNow(JsonNode node, String field, Instant before) {
        assertThat(node.get(field).asText()).as(field).matches(INSTANT);
        assertThat(Duration.between(before, Instant.parse(node.get(field).asText())).abs()).as(field).isLessThan(Duration.ofMinutes(2));
    }

    @Test
    void aSessionAndItsCancelCarryInstantsThatAreNowNotSevenHoursOff() throws Exception {
        Instant before = Instant.now().minusSeconds(5);

        JsonNode read = objectMapper.readTree(mockMvc.perform(get("/api/sessions/{id}", sessionId).header("Authorization", bearer(hostId)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        assertNow(read, "createdAt", before);
        assertNow(read, "updatedAt", before);
        assertThat(read.get("cancelledAt").isNull()).as("not cancelled yet").isTrue();

        JsonNode cancelled = objectMapper.readTree(mockMvc.perform(post("/api/sessions/{id}/cancel", sessionId)
                        .header("Authorization", bearer(hostId)).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        assertNow(cancelled, "cancelledAt", before);
    }

    /**
     * The outbox base class in {@code common} maps {@code createdAt}, {@code lastAttemptAt} and {@code sentAt} to {@code timestamptz}
     * for both {@code session_outbox_events} and {@code user_outbox_events} (one class, one change). A row gets its creation time from the
     * database round trip, and the two relay-written times survive a save and a reload.
     */
    @Test
    void anOutboxRowKeepsItsInstants() {
        Instant before = Instant.now().minusSeconds(5);
        SessionOutboxEvent event = new SessionOutboxEvent();
        event.setEventType("c13.test");
        event.setPayload("{}");
        Long id = outboxRepository.save(event).getId();
        assertThat(Duration.between(before, outboxRepository.findById(id).orElseThrow().getCreatedAt()).abs())
                .as("outbox createdAt").isLessThan(Duration.ofMinutes(2));

        Instant attempt = Instant.parse("2026-12-03T10:15:30.123456Z");
        SessionOutboxEvent loaded = outboxRepository.findById(id).orElseThrow();
        loaded.setLastAttemptAt(attempt);
        loaded.setSentAt(attempt.plusSeconds(60));
        outboxRepository.save(loaded);

        SessionOutboxEvent reread = outboxRepository.findById(id).orElseThrow();
        assertThat(reread.getLastAttemptAt()).as("lastAttemptAt round trip").isEqualTo(attempt);
        assertThat(reread.getSentAt()).as("sentAt round trip").isEqualTo(attempt.plusSeconds(60));
    }
}
