package com.sportconnect.notification.service;

import com.sportconnect.notification.access.NotificationGate;
import com.sportconnect.notification.api.dto.NotificationActorSummary;
import com.sportconnect.notification.api.dto.NotificationRecordResult;
import com.sportconnect.notification.api.dto.NotificationResponse;
import com.sportconnect.notification.api.service.NotificationService;
import com.sportconnect.notification.entity.Notification;
import com.sportconnect.notification.repository.NotificationRepository;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.api.service.SessionService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationServiceImpl implements NotificationService {

    /** Bounded actor-list size for the "X, Y and N others" aggregation display — see the vision doc's open questions. */
    private static final int MAX_ACTOR_IDS = 3;

    private static final String ENTITY_TYPE_SESSION = "SESSION";
    private static final String ENTITY_TYPE_GROUP = "GROUP";

    /** Longest {@code message} the column holds (the reject request is capped at the same 500). */
    static final int MAX_MESSAGE_LENGTH = 500;

    private final NotificationRepository notificationRepository;
    private final NotificationGate notificationGate;
    private final UserService userService;
    private final SessionService sessionService;
    private final GroupService groupService;

    /**
     * NTF-4: batch-resolves {@code actors}/{@code entityTitle} for the whole page in two calls
     * total (one to {@code user-api}, one to {@code session-api}), never one per row — collects
     * every distinct actorId across the page and every distinct SESSION entityId, looks both up
     * once, then maps each row from the two resulting {@code Map}s.
     */
    @Override
    public Page<NotificationResponse> getNotifications(UUID recipientUserId, Pageable pageable) {
        Page<Notification> notifications =
                notificationRepository.findByRecipientUserIdOrderByUpdatedAtDesc(recipientUserId, pageable);

        List<NotificationResponse> responses = toResponses(notifications.getContent());
        return new PageImpl<>(responses, pageable, notifications.getTotalElements());
    }

    /** NTF-4: the batch enrichment shared by the page and the single-notification read: one call per kind, never one per row. */
    private List<NotificationResponse> toResponses(List<Notification> rows) {
        List<UUID> actorIds = rows.stream()
                .flatMap(n -> n.getActorIds().stream())
                .distinct()
                .collect(Collectors.toList());
        // U18: getUserSummariesByIds — only fullName is ever read here, never the full UserResponse.
        Map<UUID, UserSummaryResponse> usersById = actorIds.isEmpty()
                ? Collections.emptyMap()
                : userService.getUserSummariesByIds(actorIds);

        List<Long> sessionIds = rows.stream()
                .filter(n -> ENTITY_TYPE_SESSION.equals(n.getEntityType()))
                .map(n -> Long.valueOf(n.getEntityId()))
                .distinct()
                .collect(Collectors.toList());
        Map<Long, String> sessionTitlesById = sessionIds.isEmpty()
                ? Collections.emptyMap()
                : sessionService.getSessionTitlesByIds(sessionIds);

        // B21: the group notifications (fund tasks, join requests, invitations) point at the group; one more batch call names them
        List<Long> groupIds = rows.stream()
                .filter(n -> ENTITY_TYPE_GROUP.equals(n.getEntityType()))
                .map(n -> Long.valueOf(n.getEntityId()))
                .distinct()
                .collect(Collectors.toList());
        Map<Long, String> groupNamesById = groupIds.isEmpty()
                ? Collections.emptyMap()
                : groupService.getGroupNamesByIds(groupIds);

        return rows.stream().map(n -> toResponse(n, usersById, sessionTitlesById, groupNamesById)).collect(Collectors.toList());
    }

    @Override
    public Optional<NotificationResponse> getNotification(UUID recipientUserId, Long notificationId) {
        return notificationRepository.findById(notificationId)
                .filter(n -> recipientUserId.equals(n.getRecipientUserId()))
                .map(n -> toResponses(List.of(n)).get(0));
    }

    @Override
    public long getUnreadCount(UUID recipientUserId) {
        return notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientUserId);
    }

    @Override
    @Transactional
    public void markAsRead(UUID recipientUserId, Long notificationId) {
        Notification notification = notificationRepository.findById(notificationId).orElse(null);
        // GlobalExceptionHandler does not log 404/403, and the response message carries no id, so
        // the id is recorded here. A 403 means a crafted id: the list only returns the caller's own.
        if (notification == null) {
            log.warn("Notification {} not found", notificationId);
        } else if (!notificationGate.isVisibleTo(notification, recipientUserId)) {
            log.warn("User {} tried to mark notification {} read, but it belongs to someone else",
                    recipientUserId, notificationId);
        }
        notification = notificationGate.require(notification, recipientUserId,
                "NOTIFICATION_NOT_FOUND", "Notification not found",
                "NOTIFICATION_FORBIDDEN", "You do not have access to this notification");

        if (!Boolean.TRUE.equals(notification.getIsRead())) {
            notification.setIsRead(true);
            notificationRepository.save(notification);
        }
    }

    /**
     * Finds the open (unread) aggregation group for this key, or starts a new one. The actor list
     * dedupes {@code actorId} (moving it to the front if already present) and is trimmed to the
     * {@value #MAX_ACTOR_IDS} most recent distinct actors; {@code actorCount} counts every matched
     * event, so it can exceed the actor list's length once the same actor triggers repeat events.
     * {@code actorId} is null for a system-triggered event with no human actor (SESSION-18's
     * {@code session.status.started}, the first such caller) — the actor list is left untouched in
     * that case (no null entry ever reaches {@code UuidListConverter}, which would NPE on one),
     * but {@code actorCount} still increments.
     */
    @Override
    @Transactional
    public NotificationRecordResult recordEvent(
            UUID recipientUserId, String type, String entityType, String entityId, UUID actorId, String message) {
        Notification existing = notificationRepository
                .findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                        recipientUserId, type, entityType, entityId)
                .orElse(null);
        // NTF-10: only a new row is news to the recipient; an event counted into an open unread one was announced already.
        boolean becameUnread = existing == null;
        Notification notification = existing != null ? existing : Notification.builder()
                .recipientUserId(recipientUserId)
                .type(type)
                .entityType(entityType)
                .entityId(entityId)
                .build();

        if (actorId != null) {
            List<UUID> actorIds = new ArrayList<>(notification.getActorIds());
            actorIds.remove(actorId);
            actorIds.add(0, actorId);
            if (actorIds.size() > MAX_ACTOR_IDS) {
                actorIds = actorIds.subList(0, MAX_ACTOR_IDS);
            }
            notification.setActorIds(actorIds);
        }
        notification.setActorCount(notification.getActorCount() + 1);
        // NTF-8: the latest event's message wins, including no message (a blank reason clears an older one).
        notification.setMessage(normalizeMessage(message));

        Notification saved = notificationRepository.save(notification);
        long unreadCount = notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientUserId);
        return new NotificationRecordResult(saved.getId(), unreadCount, becameUnread);
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow, in the caller's transaction: create the row if absent (placeholder), lock it, then change it: the liker to the front of
     * the bounded actor list (deduped), count + 1, read becomes unread. The entity change moves {@code updatedAt}
     * ({@code @UpdateTimestamp}), which is what brings a reopened notification back to the top of the bell.
     */
    @Override
    @Transactional
    public NotificationRecordResult recordLikeEvent(
            UUID recipientUserId, String type, String entityType, String entityId, UUID actorId) {
        notificationRepository.insertLikeRowIfAbsent(recipientUserId, type, entityType, entityId);
        Long id = notificationRepository.lockLikeRow(recipientUserId, type, entityType, entityId);
        Notification notification = notificationRepository.findById(id).orElseThrow();
        // NTF-10: a like row that was read (a placeholder starts read) is reopened by this like; one still unread only counts it.
        boolean becameUnread = Boolean.TRUE.equals(notification.getIsRead());

        List<UUID> actorIds = new ArrayList<>(notification.getActorIds());
        actorIds.remove(actorId);
        actorIds.add(0, actorId);
        if (actorIds.size() > MAX_ACTOR_IDS) {
            actorIds = actorIds.subList(0, MAX_ACTOR_IDS);
        }
        notification.setActorIds(actorIds);
        notification.setActorCount(notification.getActorCount() + 1);
        notification.setIsRead(false);

        Notification saved = notificationRepository.save(notification);
        long unreadCount = notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientUserId);
        return new NotificationRecordResult(saved.getId(), unreadCount, becameUnread);
    }

    /** {@inheritDoc} Two bulk statements: {@code count - 1} where above 0, then delete the row if it is at 0. */
    @Override
    @Transactional
    public void retractLikeEvent(UUID recipientUserId, String type, String entityType, String entityId) {
        notificationRepository.decrementLikeCount(recipientUserId, type, entityType, entityId);
        notificationRepository.deleteEmptyLikeRow(recipientUserId, type, entityType, entityId);
    }

    /** Trims; blank becomes {@code null}; cut to {@link #MAX_MESSAGE_LENGTH} (a defence, the reject request is capped too). */
    private static String normalizeMessage(String message) {
        if (message == null) {
            return null;
        }
        String trimmed = message.strip();
        if (trimmed.isEmpty()) {
            return null;
        }
        return trimmed.length() > MAX_MESSAGE_LENGTH ? trimmed.substring(0, MAX_MESSAGE_LENGTH) : trimmed;
    }

    @Override
    @Transactional
    public long deleteReadNotifications(UUID recipientUserId) {
        int deleted = notificationRepository.deleteReadByRecipientUserId(recipientUserId);
        log.debug("Deleted {} read notifications of user {}", deleted, recipientUserId);
        return deleted;
    }

    private NotificationResponse toResponse(
            Notification notification, Map<UUID, UserSummaryResponse> usersById, Map<Long, String> sessionTitlesById,
            Map<Long, String> groupNamesById) {
        List<NotificationActorSummary> actors = notification.getActorIds().stream()
                .map(usersById::get)
                .filter(Objects::nonNull)
                .map(u -> NotificationActorSummary.builder().id(u.getId()).fullName(u.getFullName()).build())
                .collect(Collectors.toList());

        String entityTitle = null;
        if (ENTITY_TYPE_SESSION.equals(notification.getEntityType())) {
            entityTitle = sessionTitlesById.get(Long.valueOf(notification.getEntityId()));
        } else if (ENTITY_TYPE_GROUP.equals(notification.getEntityType())) {
            entityTitle = groupNamesById.get(Long.valueOf(notification.getEntityId()));
        }

        return NotificationResponse.builder()
                .id(notification.getId())
                .type(notification.getType())
                .entityType(notification.getEntityType())
                .entityId(notification.getEntityId())
                .actorIds(notification.getActorIds())
                .actorCount(notification.getActorCount())
                .isRead(notification.getIsRead())
                .createdAt(notification.getCreatedAt())
                .updatedAt(notification.getUpdatedAt())
                .actors(actors)
                .entityTitle(entityTitle)
                .message(notification.getMessage())
                .build();
    }
}
