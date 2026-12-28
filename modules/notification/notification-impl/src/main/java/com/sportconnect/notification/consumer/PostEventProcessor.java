package com.sportconnect.notification.consumer;

import com.sportconnect.notification.api.dto.NotificationRecordResult;
import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.push.NotificationLiveUpdateEvent;
import com.sportconnect.notification.repository.ProcessedMessageRepository;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.user.api.service.UserService;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The transactional half of {@link PostEventsConsumer} (NTF-9), a separate bean for the same reason as {@link SessionEventProcessor}
 * ({@code @Transactional} does not apply to a self-invocation): the dedup marker and the {@code NotificationService} calls share one
 * transaction, so a redelivery after a half-finished run rolls both back together.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class PostEventProcessor {

    /** Every post event points at the post: the bell can open it, and one post's likes and comments each aggregate per post. */
    private static final String ENTITY_TYPE_POST = "POST";

    private final ProcessedMessageRepository processedMessageRepository;
    private final NotificationService notificationService;
    private final PostService postService;
    private final UserService userService;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * Inserts the dedup marker first (a redelivered message id inserts 0 rows and is skipped). A {@link ParsedPostEvent.Mode#RETRACT} takes
     * one like off each recipient's count and makes no ping (the poll fallback corrects the unread count). Any other mode builds the
     * audience (the event's recipients; for {@link ParsedPostEvent.Mode#THREAD} also {@code PostService.getDistinctCommenterIds}), drops
     * the actor, keeps only active users in <b>one</b> {@code UserService.getActiveUserIds} call (a deactivated person is a new interaction we
     * skip, CLAUDE.md § Account lifecycle), then records one notification per recipient (a like through {@code recordLikeEvent}, the rest
     * through {@code recordEvent}) and publishes a live-update event after commit.
     */
    @Transactional
    public void process(String messageId, ParsedPostEvent event) {
        if (processedMessageRepository.insertIfAbsent(messageId) == 0) {
            log.debug("Skipping already-processed post event: messageId={}", messageId);
            return;
        }

        String entityId = event.postId().toString();
        if (event.mode() == ParsedPostEvent.Mode.RETRACT) {
            event.recipients().forEach(recipient -> notificationService.retractLikeEvent(recipient, event.type(), ENTITY_TYPE_POST, entityId));
            return;
        }

        Set<UUID> audience = new LinkedHashSet<>(event.recipients());
        if (event.mode() == ParsedPostEvent.Mode.THREAD) {
            audience.addAll(postService.getDistinctCommenterIds(event.postId()));
        }
        audience.remove(event.actorId());
        if (audience.isEmpty()) {
            return;
        }
        Set<UUID> active = userService.getActiveUserIds(audience);
        for (UUID recipient : audience) {
            if (!active.contains(recipient)) {
                continue;
            }
            NotificationRecordResult result = event.mode() == ParsedPostEvent.Mode.LIKE
                    ? notificationService.recordLikeEvent(recipient, event.type(), ENTITY_TYPE_POST, entityId, event.actorId())
                    : notificationService.recordEvent(recipient, event.type(), ENTITY_TYPE_POST, entityId, event.actorId());
            eventPublisher.publishEvent(new NotificationLiveUpdateEvent(recipient, result.notificationId(), result.unreadCount(), result.becameUnread()));
        }
    }
}
