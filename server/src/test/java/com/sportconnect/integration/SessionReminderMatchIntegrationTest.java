package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.location.entity.Location;
import com.sportconnect.location.repository.LocationRepository;
import com.sportconnect.session.api.dto.CreateSessionRequest;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ReminderAreaType;
import com.sportconnect.session.api.dto.ReminderTimeMode;
import com.sportconnect.session.entity.SessionOutboxEvent;
import com.sportconnect.session.reminder.SessionReminder;
import com.sportconnect.session.reminder.SessionReminderRepository;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;

/**
 * SESSION-111 through the real pipeline: a public session that becomes {@code SCHEDULED} (created complete, or moved there by
 * {@code scheduleSession}) is matched, after commit and on another thread, against the players' reminders, and one
 * {@code session.reminder.matched} outbox row is written per player to notify. Real {@code SessionServiceImpl}, the after-commit
 * listener, {@code SessionReminderMatcher}, the grouped JPQL (the mode rules run in SQL, on H2), {@code UserService} and
 * {@code LocationService}. {@code SessionReminderMatcherSpec} covers the in-memory rules with mocks. Not run: PostgreSQL, a chunk
 * boundary against a real table, the shared async pool under load.
 */
class SessionReminderMatchIntegrationTest extends RedisBaseIT {

    private static final String EVENT = "session.reminder.matched";
    private static final long REGION = 21L;
    private static final long OTHER_REGION = 33L;

    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository participantRepository;
    @Autowired private SessionOutboxEventRepository outboxRepository;
    @Autowired private SessionReminderRepository reminderRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private LocationRepository locationRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private UUID host;
    private UUID player;
    private Long sportId;
    private Long otherSportId;
    private Long venueId;
    private Long otherVenueId;
    private Instant start;
    private Instant end;

    @BeforeEach
    void fixtures() {
        clearAll();
        host = createUserWithRoles(true, "USER");
        player = createUserWithRoles(true, "USER");
        sportId = sportRepository.save(Sport.builder().name("SESSION-111 " + UUID.randomUUID()).isActive(true).build()).getId();
        otherSportId = sportRepository.save(Sport.builder().name("SESSION-111 other " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
        venueId = locationRepository.save(Location.builder().sportId(sportId).name("Court A").createdBy(host)
                .countryId(1L).regionId(REGION).build()).getId();
        otherVenueId = locationRepository.save(Location.builder().sportId(sportId).name("Court B").createdBy(host)
                .countryId(1L).regionId(OTHER_REGION).build()).getId();
        start = Instant.now().plusSeconds(86400);
        end = start.plusSeconds(90 * 60);
    }

    @AfterEach
    void cleanUp() {
        clearAll();
    }

    private void clearAll() {
        outboxRepository.deleteAll();
        reminderRepository.deleteAll();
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

    private void setRegion(UUID userId, Long regionId) {
        User user = userRepository.findById(userId).orElseThrow();
        user.setCountryId(1L);
        user.setRegionId(regionId);
        userRepository.save(user);
    }

    private SessionReminder remind(UUID userId, Long forSport, ReminderAreaType area, Long locationId, ReminderTimeMode mode,
            Instant from, Instant to) {
        return reminderRepository.save(SessionReminder.builder().userId(userId).sportId(forSport).areaType(area).locationId(locationId)
                .timeMode(mode).zoneId("Asia/Ho_Chi_Minh").fromAt(from).toAt(to).build());
    }

    /** A venue reminder whose WINDOW holds the session with an hour to spare on each side. */
    private SessionReminder venueWindow(UUID userId) {
        return remind(userId, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.WINDOW,
                start.minusSeconds(3600), end.plusSeconds(3600));
    }

    private JsonNode create(Long locationId, boolean isPublic) throws Exception {
        CreateSessionRequest request = CreateSessionRequest.builder().title("Friday hoops").sportId(sportId).locationId(locationId)
                .feeType(FeeType.FREE).scheduledStart(start).durationMinutes(90).capacity(10).gameMood(5).isPublic(isPublic).build();
        String body = mockMvc.perform(post("/api/sessions").header("Authorization", bearer(host))
                        .contentType(MediaType.APPLICATION_JSON).content(toJson(request)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("data");
    }

    private List<SessionOutboxEvent> matches() {
        return outboxRepository.findAll().stream().filter(e -> EVENT.equals(e.getEventType())).toList();
    }

    private List<UUID> recipients() throws Exception {
        List<UUID> ids = new java.util.ArrayList<>();
        for (SessionOutboxEvent e : matches()) {
            ids.add(UUID.fromString(objectMapper.readTree(e.getPayload()).get("recipientUserId").asText()));
        }
        return ids;
    }

    private List<UUID> awaitRecipients(int count) {
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(matches()).hasSize(count));
        try {
            return recipients();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private void assertNothingForAWhile() {
        await().during(Duration.ofSeconds(2)).atMost(Duration.ofSeconds(5)).untilAsserted(() -> assertThat(matches()).isEmpty());
    }

    @Test
    void aVenueReminderThatHoldsTheSessionNotifiesThePlayerWithTheHostAsActor() throws Exception {
        venueWindow(player);

        JsonNode created = create(venueId, true);

        List<UUID> recipients = awaitRecipients(1);
        assertThat(created.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(recipients).containsExactly(player);
        JsonNode payload = objectMapper.readTree(matches().get(0).getPayload());
        assertThat(payload.get("sessionId").asLong()).isEqualTo(created.get("id").asLong());
        assertThat(payload.get("actorId").asText()).isEqualTo(host.toString());
    }

    @Test
    void theModeRulesRunInSqlAndOnlyTheFittingReminderMatches() throws Exception {
        UUID windowFits = createUserWithRoles(true, "USER");
        UUID windowTooShort = createUserWithRoles(true, "USER");
        UUID windowStartsLate = createUserWithRoles(true, "USER");
        UUID beforeFits = createUserWithRoles(true, "USER");
        UUID beforeTooEarly = createUserWithRoles(true, "USER");
        UUID afterFits = createUserWithRoles(true, "USER");
        UUID afterTooLate = createUserWithRoles(true, "USER");
        UUID afterEndsBeforeStart = createUserWithRoles(true, "USER");
        remind(windowFits, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.WINDOW, start, end);
        remind(windowTooShort, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.WINDOW, start, end.minusSeconds(1));
        remind(windowStartsLate, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.WINDOW, start.plusSeconds(1), end.plusSeconds(3600));
        remind(beforeFits, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.BEFORE, Instant.now(), end);
        remind(beforeTooEarly, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.BEFORE, Instant.now(), end.minusSeconds(1));
        remind(afterFits, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.AFTER, start, start.plusSeconds(3600));
        remind(afterTooLate, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.AFTER, start.plusSeconds(1), end.plusSeconds(3600));
        remind(afterEndsBeforeStart, sportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.AFTER, start.minusSeconds(7200), start);

        create(venueId, true);

        assertThat(awaitRecipients(3)).containsExactlyInAnyOrder(windowFits, beforeFits, afterFits);
    }

    @Test
    void anotherSportAnotherVenueTheHostAndADeactivatedPlayerAreNotNotified() throws Exception {
        UUID otherSportPlayer = createUserWithRoles(true, "USER");
        UUID otherVenuePlayer = createUserWithRoles(true, "USER");
        UUID gone = createUserWithRoles(false, "USER");
        remind(otherSportPlayer, otherSportId, ReminderAreaType.LOCATION, venueId, ReminderTimeMode.WINDOW, start.minusSeconds(60), end.plusSeconds(60));
        remind(otherVenuePlayer, sportId, ReminderAreaType.LOCATION, otherVenueId, ReminderTimeMode.WINDOW, start.minusSeconds(60), end.plusSeconds(60));
        venueWindow(host);
        venueWindow(gone);
        venueWindow(player);

        create(venueId, true);

        assertThat(awaitRecipients(1)).containsExactly(player);
        await().during(Duration.ofSeconds(2)).atMost(Duration.ofSeconds(5)).untilAsserted(() -> assertThat(matches()).hasSize(1));
    }

    @Test
    void aRegionReminderNotifiesAPlayerInTheVenuesRegionOnly() throws Exception {
        UUID sameRegion = createUserWithRoles(true, "USER");
        UUID elsewhere = createUserWithRoles(true, "USER");
        UUID noRegion = createUserWithRoles(true, "USER");
        setRegion(sameRegion, REGION);
        setRegion(elsewhere, OTHER_REGION);
        for (UUID u : List.of(sameRegion, elsewhere, noRegion)) {
            remind(u, sportId, ReminderAreaType.PROFILE_REGION, null, ReminderTimeMode.WINDOW, start.minusSeconds(60), end.plusSeconds(60));
        }

        create(venueId, true);

        assertThat(awaitRecipients(1)).containsExactly(sameRegion);
    }

    @Test
    void aPlayerWithTwoMatchingRemindersIsNotifiedOnce() throws Exception {
        setRegion(player, REGION);
        venueWindow(player);
        remind(player, sportId, ReminderAreaType.PROFILE_REGION, null, ReminderTimeMode.BEFORE, Instant.now(), end.plusSeconds(60));
        venueWindow(player);

        create(venueId, true);

        assertThat(awaitRecipients(1)).containsExactly(player);
        await().during(Duration.ofSeconds(2)).atMost(Duration.ofSeconds(5)).untilAsserted(() -> assertThat(matches()).hasSize(1));
    }

    @Test
    void aPrivateSessionIsNeverMatchedAndAPreparingOneOnlyOnceItIsScheduled() throws Exception {
        venueWindow(player);

        create(venueId, false);
        assertNothingForAWhile();

        CreateSessionRequest draft = CreateSessionRequest.builder().title("Friday hoops").sportId(sportId).scheduledStart(start)
                .capacity(10).gameMood(5).build();
        String body = mockMvc.perform(post("/api/sessions").header("Authorization", bearer(host))
                        .contentType(MediaType.APPLICATION_JSON).content(toJson(draft)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        JsonNode created = objectMapper.readTree(body).get("data");
        assertThat(created.get("status").asText()).isEqualTo("PREPARING");
        assertNothingForAWhile();

        long id = created.get("id").asLong();
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/sessions/" + id)
                        .header("Authorization", bearer(host)).contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(com.sportconnect.session.api.dto.UpdateSessionRequest.builder().locationId(venueId)
                                .feeType(FeeType.FREE).durationMinutes(90).build())))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/sessions/" + id + "/schedule").header("Authorization", bearer(host)))
                .andExpect(status().isOk());

        assertThat(awaitRecipients(1)).containsExactly(player);
    }
}
