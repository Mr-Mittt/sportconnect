package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * C13 slice 6: the user times ({@code createdAt}, {@code lastLoginAt}, and {@code googleAvatarCheckedAt}, which has no response field)
 * come from {@code timestamptz} columns and are instants: the JSON ends in {@code Z} and is the real moment (no hours of offset), through
 * the real request pipeline and a real database round trip. {@code createdAt} is stamped by Hibernate, {@code lastLoginAt} by the sign-in.
 */
class UserTimestampsIntegrationTest extends BaseIT {

    private static final Pattern INSTANT = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$");

    @Autowired private UserRepository userRepository;

    @AfterEach
    void cleanup() {
        userRepository.deleteAll();
    }

    @Test
    void aUserCarriesInstantsThatAreNowNotSevenHoursOff() throws Exception {
        Instant before = Instant.now().minusSeconds(5);
        UUID userId = createUserWithRoles(true, "USER");
        User user = userRepository.findById(userId).orElseThrow();
        Instant lastLogin = Instant.parse("2026-12-03T10:15:30.123456Z");
        user.setLastLoginAt(lastLogin);
        user.setGoogleAvatarCheckedAt(lastLogin.plusSeconds(60));
        userRepository.save(user);

        JsonNode me = objectMapper.readTree(mockMvc.perform(get("/api/users/me").header("Authorization", bearer(userId)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");

        assertThat(me.get("createdAt").asText()).as("createdAt").matches(INSTANT);
        assertThat(Duration.between(before, Instant.parse(me.get("createdAt").asText())).abs()).as("createdAt is now").isLessThan(Duration.ofMinutes(2));
        assertThat(me.get("lastLoginAt").asText()).as("lastLoginAt is the stored instant, not shifted").isEqualTo("2026-12-03T10:15:30.123456Z");
        assertThat(userRepository.findById(userId).orElseThrow().getGoogleAvatarCheckedAt()).as("googleAvatarCheckedAt round trip")
                .isEqualTo(lastLogin.plusSeconds(60));
    }
}
