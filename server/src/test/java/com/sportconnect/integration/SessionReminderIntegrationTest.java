package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.location.entity.Location;
import com.sportconnect.location.repository.LocationRepository;
import com.sportconnect.session.api.dto.ReminderAreaType;
import com.sportconnect.session.api.dto.ReminderTimeMode;
import com.sportconnect.session.reminder.SessionReminder;
import com.sportconnect.session.reminder.SessionReminderPruner;
import com.sportconnect.session.reminder.SessionReminderRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.entity.UserSportProfile;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.sport.repository.UserSportProfileRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/**
 * SESSION-110 through the real request pipeline: create, list and delete a player's session reminders ({@code /api/session-reminders}),
 * the coded refusals through {@code GlobalExceptionHandler}, the owner-only delete (another player's id is a 404 and the row stays),
 * the soft cap of 10, "active" meaning the range has not ended (instants), and the prune job's delete (the exact native SQL, run
 * on H2). Real sport, location and user-sport-profile wiring; a deactivated caller is refused by the request gate (A25).
 * Not proven: the native {@code DELETE ... LIMIT} on PostgreSQL, two instances pruning at once, two creates racing past the soft cap.
 */
class SessionReminderIntegrationTest extends RedisBaseIT {

    private static final ZoneId APP_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired private SessionReminderRepository reminderRepository;
    @Autowired private SessionReminderPruner pruner;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserSportProfileRepository profileRepository;
    @Autowired private LocationRepository locationRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private UUID player;
    private UUID other;
    private Long sportId;
    private Long otherSportId;
    private Long locationId;
    private Long otherSportLocationId;

    @BeforeEach
    void fixtures() {
        clearAll();
        player = createUserWithRoles(true, "USER");
        other = createUserWithRoles(true, "USER");
        sportId = sportRepository.save(Sport.builder().name("SESSION-110 " + UUID.randomUUID()).isActive(true).build()).getId();
        otherSportId = sportRepository.save(Sport.builder().name("SESSION-110 other " + UUID.randomUUID()).isActive(true).build()).getId();
        clearSportCache();
        profile(player, sportId);
        profile(other, sportId);
        locationId = locationRepository.save(Location.builder().sportId(sportId).name("Court A").createdBy(player).build()).getId();
        otherSportLocationId = locationRepository.save(Location.builder().sportId(otherSportId).name("Court B").createdBy(player).build()).getId();
    }

    @AfterEach
    void cleanUp() {
        clearAll();
    }

    private void clearAll() {
        reminderRepository.deleteAll();
        profileRepository.deleteAll();
        locationRepository.deleteAll();
        userRepository.deleteAll();
        sportRepository.deleteAll();
        clearSportCache();
    }

    private void clearSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private void profile(UUID userId, Long forSport) {
        profileRepository.save(UserSportProfile.builder().userId(userId).sportId(forSport).skillLevel("Intermediate").isActive(true).build());
    }

    private static LocalDate today() {
        return LocalDate.now(APP_ZONE);
    }

    private Map<String, Object> venueBody(LocalDate date) {
        return Map.of("sportId", sportId, "areaType", "LOCATION", "locationId", locationId, "timeMode", "WINDOW",
                "zoneId", APP_ZONE.getId(), "fromAt", at(date, 18, 0).toString(), "toAt", at(date, 21, 0).toString());
    }

    private static Instant at(LocalDate date, int hour, int minute) {
        return date.atTime(hour, minute).atZone(APP_ZONE).toInstant();
    }

    private ResultActions create(UUID caller, Map<String, Object> body) throws Exception {
        return mockMvc.perform(post("/api/session-reminders").header("Authorization", bearer(caller))
                .contentType(MediaType.APPLICATION_JSON).content(toJson(body)));
    }

    private SessionReminder save(UUID userId, LocalDate date) {
        return reminderRepository.save(SessionReminder.builder().userId(userId).sportId(sportId).areaType(ReminderAreaType.LOCATION)
                .locationId(locationId).timeMode(ReminderTimeMode.AFTER).zoneId(APP_ZONE.getId())
                .fromAt(at(date, 17, 0)).toAt(date.plusDays(1).atStartOfDay(APP_ZONE).toInstant()).build());
    }

    @Test
    void createReturnsTheReminderAndStoresIt() throws Exception {
        create(player, venueBody(today().plusDays(3)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.id").isNumber())
                .andExpect(jsonPath("$.data.sportId").value(sportId))
                .andExpect(jsonPath("$.data.areaType").value("LOCATION"))
                .andExpect(jsonPath("$.data.locationId").value(locationId))
                .andExpect(jsonPath("$.data.timeMode").value("WINDOW"))
                .andExpect(jsonPath("$.data.fromAt").exists())
                .andExpect(jsonPath("$.data.toAt").exists());

        List<SessionReminder> stored = reminderRepository.findAll();
        assertThat(stored).hasSize(1);
        assertThat(stored.get(0).getUserId()).isEqualTo(player);
        assertThat(stored.get(0).getZoneId()).isEqualTo(APP_ZONE.getId());
        assertThat(stored.get(0).getFromAt()).isEqualTo(at(today().plusDays(3), 18, 0));
        assertThat(stored.get(0).getToAt()).isEqualTo(at(today().plusDays(3), 21, 0));
    }

    @Test
    void anAfterReminderEndsAtTheStartOfTheNextLocalDay() throws Exception {
        Map<String, Object> body = Map.of("sportId", sportId, "areaType", "LOCATION", "locationId", locationId, "timeMode", "AFTER",
                "zoneId", APP_ZONE.getId(), "fromAt", at(today().plusDays(2), 18, 0).toString());

        create(player, body).andExpect(status().isCreated());

        SessionReminder stored = reminderRepository.findAll().get(0);
        assertThat(stored.getToAt()).isEqualTo(today().plusDays(3).atStartOfDay(APP_ZONE).toInstant());
    }

    @Test
    void aBeforeReminderRunsFromNowToTheInstantGiven() throws Exception {
        Instant before = Instant.now();
        Map<String, Object> body = Map.of("sportId", sportId, "areaType", "LOCATION", "locationId", locationId, "timeMode", "BEFORE",
                "zoneId", APP_ZONE.getId(), "toAt", at(today().plusDays(2), 9, 0).toString());

        create(player, body).andExpect(status().isCreated());

        SessionReminder stored = reminderRepository.findAll().get(0);
        assertThat(stored.getFromAt()).isBetween(before.minusSeconds(1), Instant.now().plusSeconds(1));
        assertThat(stored.getToAt()).isEqualTo(at(today().plusDays(2), 9, 0));
    }

    @Test
    void aRegionReminderNeedsAProfileRegion() throws Exception {
        Map<String, Object> body = Map.of("sportId", sportId, "areaType", "PROFILE_REGION", "timeMode", "BEFORE",
                "zoneId", APP_ZONE.getId(), "toAt", at(today().plusDays(1), 9, 0).toString());

        create(player, body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("SESSION_REMINDER_NO_REGION"));
        assertThat(reminderRepository.count()).isZero();

        User user = userRepository.findById(player).orElseThrow();
        user.setCountryId(1L);
        user.setRegionId(21L);
        userRepository.save(user);

        create(player, body).andExpect(status().isCreated()).andExpect(jsonPath("$.data.areaType").value("PROFILE_REGION"))
                .andExpect(jsonPath("$.data.locationId").doesNotExist());
        assertThat(reminderRepository.findAll().get(0).getLocationId()).isNull();
    }

    @Test
    void theCodedRefusalsComeThroughTheRealExceptionMapping() throws Exception {
        UUID noProfile = createUserWithRoles(true, "USER");
        create(noProfile, venueBody(today().plusDays(1))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_REMINDER_NO_SPORT_PROFILE"));

        Map<String, Object> wrongVenue = Map.of("sportId", sportId, "areaType", "LOCATION", "locationId", otherSportLocationId,
                "timeMode", "AFTER", "zoneId", APP_ZONE.getId(), "fromAt", at(today().plusDays(1), 17, 0).toString());
        create(player, wrongVenue).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_LOCATION_SPORT_MISMATCH"));

        create(player, venueBody(today().minusDays(1))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_REMINDER_DATE_PAST"));

        Map<String, Object> badWindow = Map.of("sportId", sportId, "areaType", "LOCATION", "locationId", locationId,
                "timeMode", "WINDOW", "zoneId", APP_ZONE.getId(), "fromAt", at(today().plusDays(1), 21, 0).toString(), "toAt", at(today().plusDays(1), 18, 0).toString());
        create(player, badWindow).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_REMINDER_TIME_INVALID"));

        create(player, Map.of("areaType", "LOCATION")).andExpect(status().isBadRequest());
        assertThat(reminderRepository.count()).isZero();
    }

    @Test
    void anAnonymousOrDeactivatedCallerIsRefusedAndNothingChanges() throws Exception {
        mockMvc.perform(post("/api/session-reminders").contentType(MediaType.APPLICATION_JSON).content(toJson(venueBody(today().plusDays(1)))))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/session-reminders")).andExpect(status().isUnauthorized());

        UUID gone = createUserWithRoles(false, "USER");
        profile(gone, sportId);
        create(gone, venueBody(today().plusDays(1))).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/session-reminders").header("Authorization", bearer(gone))).andExpect(status().isUnauthorized());
        assertThat(reminderRepository.count()).isZero();
    }

    @Test
    void theTenthReminderIsAllowedAndTheEleventhIsRefused() throws Exception {
        for (int i = 0; i < 10; i++) {
            create(player, venueBody(today().plusDays(i + 1))).andExpect(status().isCreated());
        }
        create(player, venueBody(today().plusDays(20))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_REMINDER_LIMIT_REACHED"));
        assertThat(reminderRepository.count()).isEqualTo(10);

        // another player has their own ten
        create(other, venueBody(today().plusDays(1))).andExpect(status().isCreated());
    }

    @Test
    void aLapsedReminderDoesNotCountTowardsTheCap() throws Exception {
        for (int i = 0; i < 9; i++) {
            save(player, today().plusDays(i));
        }
        save(player, today().minusDays(1));

        create(player, venueBody(today().plusDays(30))).andExpect(status().isCreated());
        create(player, venueBody(today().plusDays(31))).andExpect(status().isConflict());
    }

    @Test
    void theListIsTheCallersOwnActiveRemindersSoonestFirst() throws Exception {
        save(player, today().plusDays(5));
        save(player, today());
        save(player, today().plusDays(2));
        save(player, today().minusDays(1));
        save(other, today().plusDays(1));

        String body = mockMvc.perform(get("/api/session-reminders").header("Authorization", bearer(player)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        JsonNode data = objectMapper.readTree(body).get("data");

        List<Instant> starts = new ArrayList<>();
        data.forEach(n -> starts.add(Instant.parse(n.get("fromAt").asText())));
        assertThat(starts).containsExactly(at(today(), 17, 0), at(today().plusDays(2), 17, 0), at(today().plusDays(5), 17, 0));
    }

    @Test
    void anotherPlayersReminderCannotBeDeletedAndStays() throws Exception {
        SessionReminder mine = save(player, today().plusDays(1));

        mockMvc.perform(delete("/api/session-reminders/" + mine.getId()).header("Authorization", bearer(other)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("SESSION_REMINDER_NOT_FOUND"));
        assertThat(reminderRepository.existsById(mine.getId())).isTrue();

        mockMvc.perform(delete("/api/session-reminders/999999").header("Authorization", bearer(player)))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/session-reminders/" + mine.getId()).header("Authorization", bearer(player)))
                .andExpect(status().isOk());
        assertThat(reminderRepository.existsById(mine.getId())).isFalse();
    }

    @Test
    void thePrunerDeletesWhatHasEndedAndKeepsTodayAndLater() {
        SessionReminder old = save(player, today().minusDays(10));
        SessionReminder yesterday = save(player, today().minusDays(1));
        SessionReminder todays = save(player, today());
        SessionReminder later = save(other, today().plusDays(4));

        int deleted = pruner.prune();

        assertThat(deleted).isEqualTo(2);
        assertThat(reminderRepository.existsById(old.getId())).isFalse();
        assertThat(reminderRepository.existsById(yesterday.getId())).isFalse();
        assertThat(reminderRepository.existsById(todays.getId())).isTrue();
        assertThat(reminderRepository.existsById(later.getId())).isTrue();
        assertThat(pruner.prune()).isZero();
    }

    @Test
    void thePrunerLeavesAnotherZonesLapsedReminderAlone() {
        SessionReminder foreign = reminderRepository.save(SessionReminder.builder().userId(player).sportId(sportId)
                .areaType(ReminderAreaType.LOCATION).locationId(locationId).timeMode(ReminderTimeMode.WINDOW).zoneId("America/New_York")
                .fromAt(at(today().minusDays(5), 18, 0)).toAt(at(today().minusDays(5), 21, 0)).build());
        SessionReminder local = save(other, today().minusDays(5));

        assertThat(pruner.prune()).isEqualTo(1);

        assertThat(reminderRepository.existsById(foreign.getId())).isTrue();
        assertThat(reminderRepository.existsById(local.getId())).isFalse();
    }
}
