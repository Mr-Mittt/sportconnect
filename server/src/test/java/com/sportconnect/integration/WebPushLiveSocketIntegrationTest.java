package com.sportconnect.integration;

import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.push.NotificationLiveUpdateEvent;
import com.sportconnect.notification.push.NotificationLiveUpdateMessage;
import com.sportconnect.notification.push.WebPushSender;
import com.sportconnect.notification.repository.WebPushSubscriptionRepository;
import com.sportconnect.user.repository.UserRepository;
import java.lang.reflect.Type;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.StompBrokerRelayMessageHandler;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * NTF-10: "no web push while the app is open", on the real wire. A real STOMP client connects through the real relay to a real
 * RabbitMQ, and the real {@code SimpUserRegistry} must see that user as connected: while the socket is open a recorded notification
 * reaches the socket and sends no push; once it is closed, the next one is pushed. The Spock spec only proves the dispatcher asks the
 * registry; this proves the registry answers right behind a broker relay (the one assumption the design rested on). The push service
 * call is a mock. Not covered: a phone's suspended-but-open socket (the server only learns it is gone at the next heartbeat).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "app.push.vapid.public-key=BPublicKeyForTests",
        "app.push.vapid.private-key=privateKeyForTests",
        "app.push.vapid.subject=https://yoursport.vn"
})
class WebPushLiveSocketIntegrationTest extends RabbitMqStompTestContainerBase {

    @LocalServerPort
    private int port;

    @Autowired
    private WebPushSubscriptionRepository subscriptions;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private ApplicationEventPublisher eventPublisher;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @Autowired
    private SimpUserRegistry userRegistry;

    @Autowired
    private StompBrokerRelayMessageHandler relay;

    @Autowired
    private UserRepository userRepository;

    @MockBean
    private WebPushSender sender;

    private StompSession session;

    @AfterEach
    void clean() {
        if (session != null && session.isConnected()) {
            session.disconnect();
        }
        subscriptions.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void noPushWhileTheUserHasAnOpenSocket_andAPushOnceItIsClosed() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        String endpoint = "https://fcm.googleapis.com/fcm/send/" + UUID.randomUUID();
        subscriptions.insertIfAbsent(user, endpoint, "BKeyP256dhForTests-_", "authKey_-12", "en");
        when(sender.send(any(), any(), any(), any())).thenReturn(201);

        CompletableFuture<NotificationLiveUpdateMessage> frame = connect(user);
        await().atMost(10, TimeUnit.SECONDS).until(() -> userRegistry.getUser(user.toString()) != null);

        recordAndPublish(user, "1");

        assertThat(frame.get(10, TimeUnit.SECONDS).notificationId()).as("the socket got the live update").isNotNull();
        Thread.sleep(800);
        verify(sender, never()).send(any(), any(), any(), any());

        session.disconnect();
        await().atMost(10, TimeUnit.SECONDS).until(() -> userRegistry.getUser(user.toString()) == null);

        recordAndPublish(user, "2");   // a different entity: a new unread notification

        verify(sender, timeout(5000)).send(any(), any(), any(), any());
    }

    private void recordAndPublish(UUID user, String entityId) {
        transactionTemplate.executeWithoutResult(tx -> {
            var result = notificationService.recordEvent(user, "session.participant.joined", "SESSION", entityId, UUID.randomUUID());
            eventPublisher.publishEvent(new NotificationLiveUpdateEvent(
                    user, result.notificationId(), result.unreadCount(), result.becameUnread()));
        });
    }

    private CompletableFuture<NotificationLiveUpdateMessage> connect(UUID user) throws Exception {
        await().atMost(15, TimeUnit.SECONDS).until(relay::isBrokerAvailable);
        WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
        client.setMessageConverter(new MappingJackson2MessageConverter());
        StompHeaders headers = new StompHeaders();
        headers.add("Authorization", "Bearer " + TestKeycloak.token(user));
        CompletableFuture<NotificationLiveUpdateMessage> received = new CompletableFuture<>();
        session = client.connectAsync("ws://localhost:{port}/ws", new WebSocketHttpHeaders(), headers,
                new StompSessionHandlerAdapter() {
                    @Override
                    public void afterConnected(StompSession s, StompHeaders connected) {
                        s.subscribe("/user/queue/notifications", new StompFrameHandler() {
                            @Override
                            public Type getPayloadType(StompHeaders h) {
                                return NotificationLiveUpdateMessage.class;
                            }

                            @Override
                            public void handleFrame(StompHeaders h, Object payload) {
                                received.complete((NotificationLiveUpdateMessage) payload);
                            }
                        });
                    }

                    @Override
                    public void handleTransportError(StompSession s, Throwable e) {
                        received.completeExceptionally(e);
                    }
                }, port).get(10, TimeUnit.SECONDS);
        return received;
    }
}
