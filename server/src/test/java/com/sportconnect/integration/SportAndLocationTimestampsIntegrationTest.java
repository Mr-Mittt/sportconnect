package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.location.entity.Location;
import com.sportconnect.location.repository.LocationRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;

/**
 * C13 slice 7: the sport and location times ({@code createdAt}, {@code updatedAt}) come from {@code timestamptz} columns and are
 * instants: the JSON ends in {@code Z} and is the real moment (no hours of offset), through the real request pipeline and a real
 * database round trip.
 */
class SportAndLocationTimestampsIntegrationTest extends BaseIT {

    private static final Pattern INSTANT = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$");

    @Autowired private SportRepository sportRepository;
    @Autowired private LocationRepository locationRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    @AfterEach
    void cleanup() {
        locationRepository.deleteAll();
        sportRepository.deleteAll();
        userRepository.deleteAll();
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private void assertNow(JsonNode node, String field, Instant before) {
        assertThat(node.get(field).asText()).as(field).matches(INSTANT);
        assertThat(Duration.between(before, Instant.parse(node.get(field).asText())).abs()).as(field).isLessThan(Duration.ofMinutes(2));
    }

    @Test
    void aSportAndALocationCarryInstantsThatAreNowNotSevenHoursOff() throws Exception {
        Instant before = Instant.now().minusSeconds(5);
        UUID userId = createUserWithRoles(true, "USER");
        Long sportId = sportRepository.save(Sport.builder().name("C13 slice 7 " + UUID.randomUUID()).isActive(true).build()).getId();
        Long locationId = locationRepository.save(Location.builder().sportId(sportId).name("C13 court").createdBy(userId).build()).getId();
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }

        JsonNode sport = objectMapper.readTree(mockMvc.perform(get("/api/sports/{id}", sportId).header("Authorization", bearer(userId)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        assertNow(sport, "createdAt", before);
        assertNow(sport, "updatedAt", before);

        JsonNode location = objectMapper.readTree(mockMvc.perform(get("/api/locations/{id}", locationId).header("Authorization", bearer(userId)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        assertNow(location, "createdAt", before);
        assertNow(location, "updatedAt", before);
    }
}
