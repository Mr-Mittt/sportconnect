package com.sportconnect.integration;

import com.sportconnect.notification.repository.WebPushSubscriptionRepository;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** NTF-10: with no VAPID keys set (the default, and dev without them) web push is off: 503 {@code PUSH_NOT_CONFIGURED}, nothing stored. */
class WebPushNotConfiguredIntegrationTest extends RedisBaseIT {

    @Autowired
    private WebPushSubscriptionRepository repository;

    @Test
    void publicKeyAndRegister_answerPushNotConfigured_andStoreNothing() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        mockMvc.perform(get("/api/notifications/push/public-key").header("Authorization", bearer(user)))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.errorCode").value("PUSH_NOT_CONFIGURED"));
        mockMvc.perform(put("/api/notifications/push-subscriptions").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(Map.of("endpoint", "https://fcm.googleapis.com/fcm/send/x",
                                "keys", Map.of("p256dh", "BKeyP256dhForTests-_", "auth", "authKey_-12")))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.errorCode").value("PUSH_NOT_CONFIGURED"));

        assertThat(repository.findByUserId(user)).isEmpty();
    }
}
