package com.sportconnect.integration;

import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.entity.WebPushSubscription;
import com.sportconnect.notification.push.NotificationLiveUpdateEvent;
import com.sportconnect.notification.push.WebPushSender;
import com.sportconnect.notification.repository.WebPushSubscriptionRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * NTF-10 through real wiring: real MockMvc and Keycloak-style tokens (so a deactivated caller meets the real gate), the real
 * controller, service, repository and H2 round trip, and, for the sending side, the real after-commit listener, the real
 * {@code @Async} bounded executor and the real {@code SimpUserRegistry}; only the call to a push service is a mock
 * ({@link WebPushSender}). Web push is switched on here with placeholder VAPID values: nothing in this class signs anything.
 * The not-configured answers are in {@code WebPushNotConfiguredIntegrationTest}; two registers at once on a real PostgreSQL in
 * {@code WebPushSubscriptionPostgresRaceTest}.
 */
@TestPropertySource(properties = {
        "app.push.vapid.public-key=BPublicKeyForTests",
        "app.push.vapid.private-key=privateKeyForTests",
        "app.push.vapid.subject=https://yoursport.vn"
})
class WebPushSubscriptionIntegrationTest extends RedisBaseIT {

    private static final String FCM = "https://fcm.googleapis.com/fcm/send/";

    @Autowired
    private WebPushSubscriptionRepository repository;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private ApplicationEventPublisher eventPublisher;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @MockBean
    private WebPushSender sender;

    @AfterEach
    void clean() {
        repository.deleteAll();
    }

    private String body(String endpoint, String locale) throws Exception {
        return toJson(Map.of("endpoint", endpoint, "keys", Map.of("p256dh", "BKeyP256dhForTests-_", "auth", "authKey_-12"),
                "locale", locale));
    }

    private void register(UUID user, String endpoint) throws Exception {
        mockMvc.perform(put("/api/notifications/push-subscriptions").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON).content(body(endpoint, "vi")))
                .andExpect(status().isOk());
    }

    @Test
    void register_storesTheSubscription_andARepeatKeepsOneRow() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();

        register(user, endpoint);
        register(user, endpoint);

        List<WebPushSubscription> rows = repository.findByUserId(user);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).getEndpoint()).isEqualTo(endpoint);
        assertThat(rows.get(0).getLocale()).isEqualTo("vi");
    }

    @Test
    void register_ofAKnownEndpointByAnotherUser_movesItToTheCaller() throws Exception {
        UUID first = createUserWithRoles(true, "USER");
        UUID second = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();

        register(first, endpoint);
        register(second, endpoint);

        assertThat(repository.findByUserId(first)).isEmpty();
        assertThat(repository.findByUserId(second)).hasSize(1);
    }

    @Test
    void unregister_removesTheCallersOwnSubscription_andIsHarmlessForAnUnknownOne() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();
        register(user, endpoint);

        mockMvc.perform(delete("/api/notifications/push-subscriptions").param("endpoint", endpoint)
                        .header("Authorization", bearer(user)))
                .andExpect(status().isOk());
        mockMvc.perform(delete("/api/notifications/push-subscriptions").param("endpoint", endpoint)
                        .header("Authorization", bearer(user)))
                .andExpect(status().isOk());

        assertThat(repository.findByUserId(user)).isEmpty();
    }

    @Test
    void unregister_ofAnotherUsersEndpoint_changesNothingAndAnswersTheSame() throws Exception {
        UUID owner = createUserWithRoles(true, "USER");
        UUID stranger = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();
        register(owner, endpoint);

        mockMvc.perform(delete("/api/notifications/push-subscriptions").param("endpoint", endpoint)
                        .header("Authorization", bearer(stranger)))
                .andExpect(status().isOk());

        assertThat(repository.findByUserId(owner)).hasSize(1);
    }

    @Test
    void register_withAHostThatIsNotAPushService_isRefusedAndStoresNothing() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        mockMvc.perform(put("/api/notifications/push-subscriptions").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON).content(body("https://169.254.169.254/latest/meta-data", "en")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("PUSH_ENDPOINT_NOT_ALLOWED"));

        assertThat(repository.findByUserId(user)).isEmpty();
    }

    @Test
    void register_withBlankKeys_isABadRequest() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        mockMvc.perform(put("/api/notifications/push-subscriptions").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(Map.of("endpoint", FCM + "x", "keys", Map.of("p256dh", "", "auth", "")))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void register_byADeactivatedUser_isRefusedAtTheGate_andStoresNothing() throws Exception {
        UUID inactive = createUserWithRoles(false, "USER");

        mockMvc.perform(put("/api/notifications/push-subscriptions").header("Authorization", bearer(inactive))
                        .contentType(MediaType.APPLICATION_JSON).content(body(FCM + UUID.randomUUID(), "en")))
                .andExpect(status().isUnauthorized());

        assertThat(repository.findByUserId(inactive)).isEmpty();
    }

    @Test
    void everyEndpoint_needsAToken() throws Exception {
        mockMvc.perform(get("/api/notifications/push/public-key")).andExpect(status().isUnauthorized());
        mockMvc.perform(put("/api/notifications/push-subscriptions").contentType(MediaType.APPLICATION_JSON)
                .content(body(FCM + "x", "en"))).andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/notifications/push-subscriptions").param("endpoint", FCM + "x"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void publicKey_isReturnedToASignedInUser() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        mockMvc.perform(get("/api/notifications/push/public-key").header("Authorization", bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.publicKey").value("BPublicKeyForTests"));
    }

    @Test
    void aUserKeepsAtMostTenSubscriptions_theOldestGoFirst() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String newest = null;
        for (int i = 0; i < 12; i++) {
            newest = FCM + "n" + i + "-" + UUID.randomUUID();
            register(user, newest);
        }

        List<WebPushSubscription> rows = repository.findByUserId(user);
        assertThat(rows).hasSize(10);
        assertThat(rows).extracting(WebPushSubscription::getEndpoint).contains(newest);
    }

    // ---- sending: real after-commit listener, real @Async executor, real SimpUserRegistry; the push service is a mock ----

    @Test
    void aRecordedNotification_isPushedToTheUsersSubscription_afterCommit() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();
        register(user, endpoint);
        when(sender.send(eq(endpoint), any(), any(), any())).thenReturn(201);

        recordAndPublish(user, "7");

        verify(sender, timeout(5000)).send(eq(endpoint), eq("BKeyP256dhForTests-_"), eq("authKey_-12"), any());
    }

    @Test
    void aSecondEventCountedIntoTheSameUnreadNotification_isNotPushedAgain() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();
        register(user, endpoint);
        when(sender.send(any(), any(), any(), any())).thenReturn(201);

        recordAndPublish(user, "8");
        verify(sender, timeout(5000)).send(eq(endpoint), any(), any(), any());
        recordAndPublish(user, "8");   // same type, entity and recipient: it counts into the unread row

        Thread.sleep(700);
        verify(sender, org.mockito.Mockito.times(1)).send(eq(endpoint), any(), any(), any());
    }

    @Test
    void aSubscriptionThePushServiceReportsGone_isDeleted() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();
        register(user, endpoint);
        when(sender.send(eq(endpoint), any(), any(), any())).thenReturn(410);

        recordAndPublish(user, "9");

        await().atMost(java.time.Duration.ofSeconds(5)).untilAsserted(
                () -> assertThat(repository.findByUserId(user)).isEmpty());
    }

    @Test
    void aDeactivatedUser_getsNoPush() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = FCM + UUID.randomUUID();
        register(user, endpoint);
        // deactivate after registering: the sender re-checks isActive
        deactivate(user);

        recordAndPublish(user, "10");

        Thread.sleep(700);
        verify(sender, never()).send(any(), any(), any(), any());
    }

    @Autowired
    private com.sportconnect.user.repository.UserRepository userRepository;

    private void deactivate(UUID user) {
        userRepository.findById(user).ifPresent(u -> {
            u.setIsActive(false);
            userRepository.save(u);
        });
    }

    /** What a consumer does: record in a transaction and publish the live-update event in it; the listeners run after commit. */
    private void recordAndPublish(UUID user, String entityId) {
        transactionTemplate.executeWithoutResult(tx -> {
            var result = notificationService.recordEvent(user, "session.participant.joined", "SESSION", entityId, UUID.randomUUID());
            eventPublisher.publishEvent(new NotificationLiveUpdateEvent(
                    user, result.notificationId(), result.unreadCount(), result.becameUnread()));
        });
    }
}
