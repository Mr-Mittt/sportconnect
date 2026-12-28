package com.sportconnect.integration;

import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserPreferenceRepository;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A person with a first name and no last name (the realm requires the first name only) shows that first name, not their
 * username or email (which is the email, because Keycloak's username follows it), through the real pipeline: the caller's
 * own profile and the lookup of another user, both from a real H2 row.
 */
class FirstNameOnlyDisplayNameIntegrationTest extends BaseIT {

    @Autowired
    private UserRepository userRepository;
    @Autowired
    private UserPreferenceRepository userPreferenceRepository;

    private UUID viewerId;
    private UUID firstNameOnlyId;

    @BeforeEach
    void setUp() {
        userPreferenceRepository.deleteAll();
        userRepository.deleteAll();
        viewerId = userRepository.save(User.builder()
                .email("viewer@example.com").firstName("View").lastName("Er").username("viewer").isActive(true).build()).getId();
        firstNameOnlyId = userRepository.save(User.builder()
                .email("jane@example.com").firstName("Jane").username("jane@example.com").isActive(true).build()).getId();
    }

    @AfterEach
    void tearDown() {
        userPreferenceRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void ownProfileShowsTheFirstNameAlone() throws Exception {
        mockMvc.perform(get("/api/users/me").header("Authorization", bearerFor(firstNameOnlyId, "USER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fullName").value("Jane"));
    }

    @Test
    void anotherUsersLookupShowsTheFirstNameAlone() throws Exception {
        mockMvc.perform(get("/api/users/{id}", firstNameOnlyId).header("Authorization", bearerFor(viewerId, "USER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fullName").value("Jane"));
    }
}
