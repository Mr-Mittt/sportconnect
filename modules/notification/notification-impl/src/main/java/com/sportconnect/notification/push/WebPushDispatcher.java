package com.sportconnect.notification.push;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.notification.api.dto.NotificationActorSummary;
import com.sportconnect.notification.api.dto.NotificationResponse;
import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.entity.WebPushSubscription;
import com.sportconnect.notification.repository.WebPushSubscriptionRepository;
import com.sportconnect.user.api.service.UserService;
import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * NTF-10: sends a Web Push to every subscription of a recipient once a notification for them has been recorded and committed.
 * It runs after commit on a small pool of its own (3 threads, a queue of 500; a full queue drops the push with one warn line, so a
 * big fan-out such as a session starting for 200 players can never pile up work), so a push can never slow, fail or roll back the
 * event that caused it. The pool is a private field of this class, not an {@code Executor} bean, so it adds nothing to how the rest
 * of the app picks its {@code @Async} executor.
 *
 * <p>A push goes out only when
 * <ul>
 *   <li>the write made the notification news ({@code becameUnread}: a new row, or a reopened like row), not when it only counted
 *       into one that was already unread;</li>
 *   <li>web push is configured and the user has a subscription;</li>
 *   <li>the user is still active ({@code getActiveUserIds}, CLAUDE.md § Account lifecycle: a push is a new interaction);</li>
 *   <li>the user has no live STOMP socket on this server (the bell and the socket already show it), unless
 *       {@code app.push.skip-when-connected} is off. This is per user, not per device: an open tab on the PC also silences the
 *       phone, and a phone socket that is suspended but not yet closed counts as connected.</li>
 * </ul>
 * A 404 or 410 from the push service means the subscription is gone and its row is deleted; any other failure keeps it.
 *
 * <p>The payload is data, not text: the client's service worker writes the sentence in {@code lang} (en or vi) the same way the
 * bell does. It carries nothing the in-app notification does not show.
 */
@Slf4j
@Component
public class WebPushDispatcher {

    static final int POOL_THREADS = 3;
    static final int QUEUE_CAPACITY = 500;
    static final int MAX_NAME_LENGTH = 80;
    static final int MAX_TITLE_LENGTH = 120;
    static final int MAX_MESSAGE_LENGTH = 200;

    private final WebPushProperties properties;
    private final WebPushSubscriptionRepository subscriptionRepository;
    private final WebPushSender sender;
    private final NotificationService notificationService;
    private final UserService userService;
    private final SimpUserRegistry userRegistry;
    private final ObjectMapper objectMapper;
    private final Executor executor;
    private final ThreadPoolExecutor ownedPool;

    @Autowired
    public WebPushDispatcher(WebPushProperties properties, WebPushSubscriptionRepository subscriptionRepository,
            WebPushSender sender, NotificationService notificationService, UserService userService,
            SimpUserRegistry userRegistry, ObjectMapper objectMapper) {
        this(properties, subscriptionRepository, sender, notificationService, userService, userRegistry, objectMapper, null);
    }

    /** For tests: a same-thread {@code executor} makes the hand-off synchronous. {@code null} builds the real pool. */
    WebPushDispatcher(WebPushProperties properties, WebPushSubscriptionRepository subscriptionRepository,
            WebPushSender sender, NotificationService notificationService, UserService userService,
            SimpUserRegistry userRegistry, ObjectMapper objectMapper, Executor executor) {
        this.properties = properties;
        this.subscriptionRepository = subscriptionRepository;
        this.sender = sender;
        this.notificationService = notificationService;
        this.userService = userService;
        this.userRegistry = userRegistry;
        this.objectMapper = objectMapper;
        if (executor != null) {
            this.executor = executor;
            this.ownedPool = null;
        } else {
            this.ownedPool = newPool();
            this.executor = ownedPool;
        }
    }

    private static ThreadPoolExecutor newPool() {
        AtomicInteger counter = new AtomicInteger();
        ThreadFactory threads = task -> {
            Thread thread = new Thread(task, "web-push-" + counter.incrementAndGet());
            thread.setDaemon(true);
            return thread;
        };
        ThreadPoolExecutor pool = new ThreadPoolExecutor(POOL_THREADS, POOL_THREADS, 60, TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(QUEUE_CAPACITY), threads);
        pool.allowCoreThreadTimeOut(true);
        return pool;
    }

    @PreDestroy
    void shutdown() {
        if (ownedPool != null) {
            ownedPool.shutdownNow();
        }
    }

    /** After commit, hands the push to the pool and returns at once; a full queue drops it with a warn line. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onNotificationRecorded(NotificationLiveUpdateEvent event) {
        if (!event.becameUnread() || !properties.isConfigured()) {
            return;   // the common case: nothing to hand off
        }
        try {
            executor.execute(() -> run(event));
        } catch (RejectedExecutionException e) {
            log.warn("Web push queue is full; the push for notification {} of user {} was dropped",
                    event.notificationId(), event.recipientUserId());
        }
    }

    private void run(NotificationLiveUpdateEvent event) {
        try {
            dispatch(event);
        } catch (Exception e) {
            log.warn("Web push for notification {} of user {} failed; nothing retries it",
                    event.notificationId(), event.recipientUserId(), e);
        }
    }

    void dispatch(NotificationLiveUpdateEvent event) throws Exception {
        if (!event.becameUnread() || !properties.isConfigured()) {
            return;
        }
        UUID userId = event.recipientUserId();
        List<WebPushSubscription> subscriptions = subscriptionRepository.findByUserId(userId);
        if (subscriptions.isEmpty()) {
            return;
        }
        if (properties.skipWhenConnected() && userRegistry.getUser(userId.toString()) != null) {
            log.debug("User {} has an open socket; no web push for notification {}", userId, event.notificationId());
            return;
        }
        if (!userService.getActiveUserIds(Set.of(userId)).contains(userId)) {
            return;
        }
        Optional<NotificationResponse> notification = notificationService.getNotification(userId, event.notificationId());
        if (notification.isEmpty()) {
            return;
        }
        for (WebPushSubscription subscription : subscriptions) {
            byte[] payload = payload(notification.get(), subscription.getLocale(), event.unreadCount());
            sendOne(subscription, payload, event);
        }
    }

    private void sendOne(WebPushSubscription subscription, byte[] payload, NotificationLiveUpdateEvent event) {
        try {
            int status = sender.send(subscription.getEndpoint(), subscription.getP256dh(), subscription.getAuth(), payload);
            if (status == 404 || status == 410) {
                subscriptionRepository.deleteByEndpoint(subscription.getEndpoint());
                log.info("Web push subscription {} of user {} is gone ({}); deleted", subscription.getId(), event.recipientUserId(), status);
            } else if (status == 401 || status == 403) {
                log.error("Push service refused our VAPID key (HTTP {}) for subscription {}; check VAPID_* on the server",
                        status, subscription.getId());
            } else if (status < 200 || status >= 300) {
                log.warn("Push service answered HTTP {} for subscription {} of user {}", status, subscription.getId(), event.recipientUserId());
            }
        } catch (Exception e) {
            log.warn("Web push to subscription {} of user {} failed: {}", subscription.getId(), event.recipientUserId(), e.toString());
        }
    }

    private byte[] payload(NotificationResponse n, String locale, long unreadCount) throws Exception {
        String actorName = n.getActors() == null || n.getActors().isEmpty() ? null : cut(first(n.getActors()).getFullName(), MAX_NAME_LENGTH);
        PushPayload payload = new PushPayload(1, n.getId(), n.getType(), n.getEntityType(), n.getEntityId(), actorName,
                n.getActorCount(), cut(n.getEntityTitle(), MAX_TITLE_LENGTH), cut(n.getMessage(), MAX_MESSAGE_LENGTH), locale, unreadCount);
        return objectMapper.writeValueAsString(payload).getBytes(StandardCharsets.UTF_8);
    }

    private static NotificationActorSummary first(List<NotificationActorSummary> actors) {
        return actors.get(0);
    }

    private static String cut(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max - 1) + "…";
    }

    /** What the service worker receives; {@code v} lets it ignore a shape it does not know. Null fields are left out. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record PushPayload(int v, Long notificationId, String type, String entityType, String entityId, String actorName,
                       Integer actorCount, String entityTitle, String message, String lang, long unreadCount) {
    }
}
