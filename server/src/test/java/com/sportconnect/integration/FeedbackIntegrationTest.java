package com.sportconnect.integration;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sportconnect.feedback.entity.Feedback;
import com.sportconnect.feedback.repository.FeedbackRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

/**
 * FEEDBACK-1 through the real request pipeline, real Spring wiring and the database round-trip: the authorization boundaries
 * (anonymous 401, deactivated caller 401, non-admin 403 on the list, admin 200), a real write into the {@code NOT NULL} columns,
 * the rate limit's 429 with its wait, the list's order, its size cap and a deactivated sender's real name.
 *
 * <p>Not provable here: two simultaneous submits by one user (accepted by design: one extra row).
 */
class FeedbackIntegrationTest extends RedisBaseIT {

    @Autowired
    private FeedbackRepository feedbackRepository;
    @Autowired
    private UserRepository userRepository;

    @AfterEach
    void cleanUp() {
        feedbackRepository.deleteAll();
    }

    private String body(String message, String path) throws Exception {
        return toJson(java.util.Map.of("message", message, "pagePath", path));
    }

    private void seed(UUID userId, String message, Instant at) {
        Feedback f = new Feedback();
        f.setId(UUID.randomUUID());
        f.setUserId(userId);
        f.setMessage(message);
        f.setPagePath("/seed");
        f.setCreatedAt(at);
        feedbackRepository.saveAndFlush(f);
    }

    @Test
    void anonymousCannotSubmitOrList() throws Exception {
        mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).content(body("hi", "/x")))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/feedback")).andExpect(status().isUnauthorized());
    }

    @Test
    void deactivatedCallerIsRefusedOnBothEndpoints() throws Exception {
        UUID user = createUserWithRoles(false, "USER", "ADMIN");
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body("hi", "/x")))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/feedback").header("Authorization", bearer(user))).andExpect(status().isUnauthorized());
        org.junit.jupiter.api.Assertions.assertEquals(0, feedbackRepository.count());
    }

    @Test
    void submitStoresTheRowAndAnswers201() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body("  Love the app  ", "/groups/1")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.id").isNotEmpty());
        Feedback saved = feedbackRepository.findAll().get(0);
        org.junit.jupiter.api.Assertions.assertEquals("Love the app", saved.getMessage());
        org.junit.jupiter.api.Assertions.assertEquals("/groups/1", saved.getPagePath());
        org.junit.jupiter.api.Assertions.assertEquals(user, saved.getUserId());
        org.junit.jupiter.api.Assertions.assertNotNull(saved.getCreatedAt());
    }

    @Test
    void invalidMessagesAreCodedBadRequests() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body("   ", "/x")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("FEEDBACK_MESSAGE_REQUIRED"));
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body("a".repeat(2001), "/x")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("FEEDBACK_MESSAGE_TOO_LONG"));
        org.junit.jupiter.api.Assertions.assertEquals(0, feedbackRepository.count());
    }

    @Test
    void sixthMessageInTheHourIsRateLimitedWithTheWait() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                    .contentType(MediaType.APPLICATION_JSON).content(body("m" + i, "/x")))
                    .andExpect(status().isCreated());
        }
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body("one more", "/x")))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.errorCode").value("FEEDBACK_RATE_LIMITED"))
                .andExpect(jsonPath("$.errorParams.seconds").isNumber());
        org.junit.jupiter.api.Assertions.assertEquals(5, feedbackRepository.count());

        // another user is not limited by this one's messages
        UUID other = createUserWithRoles(true, "USER");
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(other))
                .contentType(MediaType.APPLICATION_JSON).content(body("mine", "/x")))
                .andExpect(status().isCreated());
    }

    @Test
    void messagesOlderThanAnHourDoNotCount() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        for (int i = 0; i < 5; i++) {
            seed(user, "old" + i, Instant.now().minusSeconds(3700 + i));
        }
        mockMvc.perform(post("/api/feedback").header("Authorization", bearer(user))
                .contentType(MediaType.APPLICATION_JSON).content(body("fresh", "/x")))
                .andExpect(status().isCreated());
    }

    @Test
    void nonAdminGets403OnTheList() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        mockMvc.perform(get("/api/admin/feedback").header("Authorization", bearer(user))).andExpect(status().isForbidden());
    }

    @Test
    void adminListsNewestFirstWithRealNamesIncludingADeactivatedSender() throws Exception {
        UUID admin = createUserWithRoles(true, "USER", "ADMIN");
        UUID sender = createUserWithRoles(true, "USER");
        User s = userRepository.findById(sender).orElseThrow();
        s.setFirstName("Binh");
        s.setLastName("Tran");
        userRepository.saveAndFlush(s);
        Instant now = Instant.now();
        seed(sender, "oldest", now.minusSeconds(300));
        seed(sender, "newest", now.minusSeconds(10));
        seed(sender, "middle", now.minusSeconds(100));
        // the sender is deactivated afterwards: the name must still show
        s.setIsActive(false);
        userRepository.saveAndFlush(s);

        mockMvc.perform(get("/api/admin/feedback").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].message").value("newest"))
                .andExpect(jsonPath("$.data.content[1].message").value("middle"))
                .andExpect(jsonPath("$.data.content[2].message").value("oldest"))
                .andExpect(jsonPath("$.data.content[0].senderName").value("Binh Tran"))
                .andExpect(jsonPath("$.data.content[0].userId").value(sender.toString()))
                .andExpect(jsonPath("$.data.content[0].pagePath").value("/seed"))
                .andExpect(jsonPath("$.data.totalElements").value(3));
    }

    @Test
    void listSizeDefaultsTo20AndIsCappedAt50() throws Exception {
        UUID admin = createUserWithRoles(true, "USER", "ADMIN");
        UUID sender = createUserWithRoles(true, "USER");
        Instant now = Instant.now();
        for (int i = 0; i < 55; i++) {
            seed(sender, "m" + i, now.minusSeconds(i));
        }
        mockMvc.perform(get("/api/admin/feedback").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content.length()").value(20))
                .andExpect(jsonPath("$.data.size").value(20));
        mockMvc.perform(get("/api/admin/feedback?size=500").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.data.content.length()").value(50))
                .andExpect(jsonPath("$.data.size").value(50));
        mockMvc.perform(get("/api/admin/feedback?page=1&size=50").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.data.content.length()").value(5))
                .andExpect(jsonPath("$.data.content[0].message").value("m50"));
    }
}
