package com.sportconnect.notification.consumer;

import com.sportconnect.notification.api.dto.NotificationRecordResult;
import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.push.NotificationLiveUpdateEvent;
import com.sportconnect.notification.repository.ProcessedMessageRepository;
import com.sportconnect.user.api.service.UserService;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The transactional half of {@link GroupEventsConsumer} (B31), a separate bean for the same reason as {@link PostEventProcessor}: the
 * dedup marker and the {@code NotificationService} call share one transaction, so a redelivery after a half-finished run rolls both back.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class GroupEventProcessor {

    /** Every group fund event points at the group: the bell opens its fund tab, and one group's events of one type aggregate into one row. */
    static final String ENTITY_TYPE_GROUP = "GROUP";

    private final ProcessedMessageRepository processedMessageRepository;
    private final NotificationService notificationService;
    private final UserService userService;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * Inserts the dedup marker first (a redelivered message id inserts 0 rows and is skipped), drops an event whose recipient is its own
     * actor, keeps the recipient only if the account is active (one {@code UserService.getActiveUserIds} call: a deactivated person is a
     * new interaction we skip, CLAUDE.md § Account lifecycle), records the notification typed by the routing key on
     * {@code GROUP} + the group id (carrying the event's message, the invitee's reason for a declined invitation), and publishes a live-update event after commit.
     */
    @Transactional
    public void process(String messageId, ParsedGroupEvent event) {
        if (processedMessageRepository.insertIfAbsent(messageId) == 0) {
            log.debug("Skipping already-processed group event: messageId={}", messageId);
            return;
        }
        UUID recipient = event.recipientId();
        if (recipient.equals(event.actorId())) {
            return;
        }
        if (!userService.getActiveUserIds(List.of(recipient)).contains(recipient)) {
            return;
        }
        NotificationRecordResult result = notificationService.recordEvent(
                recipient, event.type(), ENTITY_TYPE_GROUP, event.groupId().toString(), event.actorId(), event.message());
        eventPublisher.publishEvent(new NotificationLiveUpdateEvent(recipient, result.notificationId(), result.unreadCount(), result.becameUnread()));
    }
}
