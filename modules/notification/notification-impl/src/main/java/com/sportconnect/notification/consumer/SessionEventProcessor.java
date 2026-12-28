package com.sportconnect.notification.consumer;

import com.sportconnect.notification.api.dto.NotificationRecordResult;
import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.push.NotificationLiveUpdateEvent;
import com.sportconnect.notification.repository.ProcessedMessageRepository;
import com.sportconnect.session.api.service.SessionService;
import com.sportconnect.user.api.service.UserService;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The transactional half of {@link SessionEventsConsumer} — split into its own bean because
 * {@code @Transactional} on a method called via self-invocation (i.e. from within
 * {@code SessionEventsConsumer} itself) would silently never go through the Spring proxy and
 * never actually start a transaction. {@link #process} is the only place the dedup marker insert
 * and the resulting {@code NotificationService.recordEvent} call(s) share one transaction — the
 * whole point of the dedup marker (a message redelivered after this method half-completes must
 * roll back both together, not commit one without the other).
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class SessionEventProcessor {

    private static final String ENTITY_TYPE_SESSION = "SESSION";

    /** SESSION-96: the like types keep one row per session for good (reopened when read), see {@code NotificationService.recordLikeEvent}. */
    private static final Set<String> LIKE_TYPES = Set.of("session.like.created", "session.comment_like.created");

    /** SESSION-96: a removal takes one off the count of the like notification it names. */
    private static final Map<String, String> RETRACTS = Map.of(
            "session.like.removed", "session.like.created",
            "session.comment_like.removed", "session.comment_like.created");

    private final ProcessedMessageRepository processedMessageRepository;
    private final NotificationService notificationService;
    private final SessionService sessionService;
    private final UserService userService;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * Inserts the dedup marker first (atomically — see {@code ProcessedMessageRepository
     * .insertIfAbsent}'s Javadoc for why this can't be a plain {@code save()}) — a redelivered
     * {@code messageId} inserts 0 rows, logged and skipped without touching
     * {@code NotificationService} again. Otherwise resolves recipient(s) and calls
     * {@code recordEvent}, skipping any recipient that equals {@code actorId} (never notify
     * someone about their own action — reachable e.g. for a group-linked session's non-auto-
     * joined creator requesting to join their own session). Each successful {@code recordEvent}
     * publishes a {@code NotificationLiveUpdateEvent} — {@code NotificationLiveUpdateListener}
     * only acts on it after this whole method's transaction commits (see that listener's Javadoc).
     */
    @Transactional
    public void process(String messageId, ParsedSessionEvent event) {
        if (processedMessageRepository.insertIfAbsent(messageId) == 0) {
            log.debug("Skipping already-processed session event: messageId={}", messageId);
            return;
        }

        String entityId = event.sessionId().toString();
        if (RETRACTS.containsKey(event.type())) {
            notificationService.retractLikeEvent(event.singleRecipient(), RETRACTS.get(event.type()), ENTITY_TYPE_SESSION, entityId);
            return;
        }
        if (LIKE_TYPES.contains(event.type())) {
            processLike(event, entityId);
            return;
        }
        if (event.fanOutStatuses() != null) {
            sessionService
                    .getParticipantIdsByStatuses(
                            event.sessionId(), event.fanOutStatuses(), event.fanOutSessionStatuses())
                    .stream()
                    .filter(recipientId -> !recipientId.equals(event.actorId()))
                    .forEach(recipientId -> recordAndPublish(recipientId, event, entityId));
        } else {
            UUID recipient = event.singleRecipient();
            if (!recipient.equals(event.actorId())) {
                recordAndPublish(recipient, event, entityId);
            }
        }
    }

    /** A like: never for the liker's own like, never for a deactivated person (a new interaction, CLAUDE.md § Account lifecycle). */
    private void processLike(ParsedSessionEvent event, String entityId) {
        UUID recipient = event.singleRecipient();
        if (recipient.equals(event.actorId()) || !userService.getActiveUserIds(Set.of(recipient)).contains(recipient)) {
            return;
        }
        NotificationRecordResult result = notificationService.recordLikeEvent(
                recipient, event.type(), ENTITY_TYPE_SESSION, entityId, event.actorId());
        eventPublisher.publishEvent(new NotificationLiveUpdateEvent(recipient, result.notificationId(), result.unreadCount(), result.becameUnread()));
    }

    private void recordAndPublish(UUID recipientId, ParsedSessionEvent event, String entityId) {
        NotificationRecordResult result = notificationService.recordEvent(
                recipientId, event.type(), ENTITY_TYPE_SESSION, entityId, event.actorId(), event.message());
        eventPublisher.publishEvent(
                new NotificationLiveUpdateEvent(recipientId, result.notificationId(), result.unreadCount(), result.becameUnread()));
    }
}
