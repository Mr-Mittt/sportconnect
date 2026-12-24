package com.sportconnect.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.notification.entity.Notification;
import com.sportconnect.notification.repository.NotificationRepository;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.api.event.SessionCommentCreatedEvent;
import com.sportconnect.session.api.event.SessionGroupCancelledEvent;
import com.sportconnect.session.api.event.SessionGroupCreatedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestCreatedEvent;
import com.sportconnect.session.api.event.SessionLikeRemovedEvent;
import com.sportconnect.session.api.event.SessionLikedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestRejectedEvent;
import com.sportconnect.session.api.event.SessionParticipantLeftEvent;
import com.sportconnect.session.api.event.SessionRecordsChangedEvent;
import com.sportconnect.session.api.event.SessionReminderMatchedEvent;
import com.sportconnect.session.api.event.SessionShareCreatedEvent;
import com.sportconnect.session.api.event.SessionStatusStartedEvent;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/**
 * Real end-to-end coverage for NTF-2's {@code SessionEventsConsumer} wiring (see
 * {@code modules/notification/docs/MVP/NTF-2_RABBITMQ_CONSUMER.md}) — publishes directly onto a real
 * RabbitMQ broker (extends {@link RabbitMqTestContainerBase}, not {@code BaseIT} directly — only
 * tests that actually need Rabbit should force that container to start) and asserts a real
 * {@code Notification} row appears, going through the actual exchange/queue/binding/
 * {@code @RabbitListener} wiring rather than mocked collaborators. This is exactly the class of
 * bug {@code SessionEventProcessorSpec}/{@code SessionEventsConsumerSpec} (Spock, mocked
 * collaborators, in {@code notification-impl}) cannot catch — a real wiring mistake between
 * {@code session-impl}'s {@code SessionOutboxRabbitConfig} (declares the exchange) and
 * {@code notification-impl}'s {@code SessionEventsRabbitConfig} (declares the queue/binding) was
 * only caught by a full {@code @SpringBootTest} context, not by either module's own tests — see
 * the bean-name collision noted in the ticket doc.
 * <p>
 * Publishes directly to the exchange (bypassing {@code SessionOutboxRelayJob}'s outbox-table/
 * {@code @Scheduled} drain) — this class is testing the consumer side of the wire, not the
 * producer side, which SESSION-15's own tests already cover.
 * <p>
 * SESSION-20 added {@code sessionCommentCreatedEvent_...}, the only end-to-end proof that a comment
 * on a COMPLETED/CANCELLED session still fans out — every Spock spec on that path mocks the exact
 * collaborator that was broken.
 * <p>
 * SESSION-18's {@code sessionStatusStartedEvent_...} test exists for the same reason as the rest
 * of this class, plus one more: it's the only place the null-{@code actorId} path (SESSION-18's
 * crux fix in {@code NotificationServiceImpl.recordEvent}) is verified against a real
 * {@code UuidListConverter}/Hibernate/DB round trip — {@code NotificationServiceImplSpec}'s
 * equivalent case mocks {@code NotificationRepository}, so it never actually exercises the
 * converter that originally NPE'd on a null list entry.
 */
class SessionEventsConsumerIntegrationTest extends RabbitMqTestContainerBase {

    private static final String EXCHANGE = "sportconnect.events";

    @Autowired
    private RabbitTemplate rabbitTemplate;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private SessionRepository sessionRepository;

    @Autowired
    private SessionParticipantRepository sessionParticipantRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private com.sportconnect.user.repository.UserRepository userRepository;

    private void publish(String routingKey, String messageId, Object payload) throws Exception {
        String body = objectMapper.writeValueAsString(payload);
        rabbitTemplate.convertAndSend(EXCHANGE, routingKey, body, message -> {
            message.getMessageProperties().setMessageId(messageId);
            return message;
        });
    }

    /**
     * Inserted directly via repositories (no real {@code Post} row for {@code postId} — SESSION-11
     * dropped the DB-level FK, and this class isn't testing the post/comment gate), same technique
     * as {@code SessionPostAccessGateIntegrationTest}.
     */
    private Long createSessionWithJoinedParticipant(UUID creatorId, UUID participantId) {
        return createSessionWithJoinedParticipant(creatorId, participantId, SessionStatus.ONGOING);
    }

    private Long createSessionWithJoinedParticipant(UUID creatorId, UUID participantId, SessionStatus status) {
        Session session = Session.builder().title("Test session")
                .isPublic(true)
                .postId(System.nanoTime())
                .sessionType(SessionType.STANDALONE)
                .createdBy(creatorId)
                .sportId(1L)
                .locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400))
                .status(status)
                .capacity(9999)
                .feeType(FeeType.FREE)
                .initialSlot(0)
                .autoApprove(false)
                .build();
        Long sessionId = sessionRepository.save(session).getId();
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId)
                .userId(participantId)
                .status(ParticipantStatus.JOINED)
                .build());
        return sessionId;
    }

    @Test
    void sessionJoinRequestCreatedEvent_consumedOverRealRabbitMq_producesANotification() throws Exception {
        UUID actorId = UUID.randomUUID();
        UUID recipientId = UUID.randomUUID();
        SessionJoinRequestCreatedEvent payload = SessionJoinRequestCreatedEvent.builder()
                .sessionId(999L).actorId(actorId).recipientUserId(recipientId).build();

        publish("session.join_request.created", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            Notification notification = notifications.get(0);
            assertThat(notification.getType()).isEqualTo("session.join_request.created");
            assertThat(notification.getEntityType()).isEqualTo("SESSION");
            assertThat(notification.getEntityId()).isEqualTo("999");
            assertThat(notification.getActorIds()).containsExactly(actorId);
        });
    }

    @Test
    void redeliveredMessage_isDedupedAndDoesNotDoubleCountTheAggregation() throws Exception {
        UUID actorId = UUID.randomUUID();
        UUID recipientId = UUID.randomUUID();
        String messageId = "it-test-dedup:" + UUID.randomUUID();
        SessionJoinRequestCreatedEvent payload = SessionJoinRequestCreatedEvent.builder()
                .sessionId(998L).actorId(actorId).recipientUserId(recipientId).build();

        // Same messageId published twice, simulating a RabbitMQ redelivery.
        publish("session.join_request.created", messageId, payload);
        publish("session.join_request.created", messageId, payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            assertThat(notifications.get(0).getActorCount()).isEqualTo(1);
        });
    }

    @Test
    void sessionStatusStartedEvent_consumedOverRealRabbitMq_notifiesJoinedParticipantWithNoActor() throws Exception {
        UUID creatorId = UUID.randomUUID();
        UUID participantId = UUID.randomUUID();
        Long sessionId = createSessionWithJoinedParticipant(creatorId, participantId);
        SessionStatusStartedEvent payload = SessionStatusStartedEvent.builder().sessionId(sessionId).build();

        publish("session.status.started", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(participantId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            Notification notification = notifications.get(0);
            assertThat(notification.getType()).isEqualTo("session.status.started");
            assertThat(notification.getEntityType()).isEqualTo("SESSION");
            assertThat(notification.getEntityId()).isEqualTo(String.valueOf(sessionId));
            // SESSION-18: no real actor — proves the null-actorId path survives a real
            // UuidListConverter/Hibernate persist round-trip, not just a mocked repository.
            assertThat(notification.getActorIds()).isEmpty();
            assertThat(notification.getActorCount()).isEqualTo(1);
        });
    }

    /**
     * SESSION-19 — the only place {@code session.participant.left}'s full path is exercised for
     * real: the new exchange/queue binding for this routing key, recipient resolution through the
     * real {@code getParticipantIdsByStatuses} (including its {@code SCHEDULED}/{@code ONGOING}
     * session-status gate) against a real DB, and a real {@code Notification} row. Both Spock specs
     * for this event mock their collaborators — the producer spec mocks {@code SessionOutboxWriter},
     * the consumer spec mocks {@code SessionEventProcessor} — so neither proves any of that.
     * <p>
     * The leaver is seeded as a {@code LEFT} row, which is the real post-{@code leaveSession} state:
     * they are excluded from the recipient set by their participant status, before
     * {@code SessionEventProcessor}'s actor filter is ever reached. Asserting they receive nothing
     * pins that down either way.
     */
    @Test
    void sessionParticipantLeftEvent_consumedOverRealRabbitMq_notifiesRemainingJoinedParticipantsButNotTheLeaver()
            throws Exception {
        UUID creatorId = UUID.randomUUID();
        UUID remainingParticipantId = UUID.randomUUID();
        UUID leaverId = UUID.randomUUID();
        Long sessionId = createSessionWithJoinedParticipant(creatorId, remainingParticipantId);
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId)
                .userId(leaverId)
                .status(ParticipantStatus.LEFT)
                .build());
        SessionParticipantLeftEvent payload = SessionParticipantLeftEvent.builder()
                .sessionId(sessionId)
                .actorId(leaverId)
                .build();

        publish("session.participant.left", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(remainingParticipantId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            Notification notification = notifications.get(0);
            assertThat(notification.getType()).isEqualTo("session.participant.left");
            assertThat(notification.getEntityType()).isEqualTo("SESSION");
            assertThat(notification.getEntityId()).isEqualTo(String.valueOf(sessionId));
            assertThat(notification.getActorIds()).containsExactly(leaverId);
        });

        assertThat(notificationRepository
                .findByRecipientUserIdOrderByUpdatedAtDesc(leaverId, PageRequest.of(0, 10))
                .getContent()).isEmpty();
    }

    /**
     * SESSION-20's regression test — the only place the fix is proven end to end. Every Spock spec
     * involved mocks the thing that was broken: {@code SessionEventProcessorSpec} mocks
     * {@code SessionService}, and {@code SessionEventsConsumerSpec} mocks the processor, so neither
     * ever runs the real recipient resolution against a real session row. Before the fix, the
     * hardcoded {@code (SCHEDULED, ONGOING)} gate inside {@code getParticipantIdsByStatuses} made
     * this exact scenario — a comment on a session that already finished, which {@code SessionGate}
     * explicitly permits (post-game recap) — resolve zero recipients and notify nobody, while the
     * outbox row itself was written perfectly correctly.
     * <p>
     * Parameterized over both statuses the old gate excluded: {@code CANCELLED} was confirmed at
     * pickup to notify as well, on the same reasoning ("why was this cancelled?" is exactly when a
     * participant wants to hear about it) — commenting is permitted there too.
     */
    @ParameterizedTest
    @EnumSource(value = SessionStatus.class, names = {"COMPLETED", "CANCELLED"})
    void sessionCommentCreatedEvent_onASessionTheOldStatusGateExcluded_stillNotifiesParticipants(
            SessionStatus sessionStatus) throws Exception {
        UUID commenterId = UUID.randomUUID();
        UUID participantId = UUID.randomUUID();
        Long sessionId = createSessionWithJoinedParticipant(commenterId, participantId, sessionStatus);
        SessionCommentCreatedEvent payload = SessionCommentCreatedEvent.builder()
                .sessionId(sessionId)
                .actorId(commenterId)
                .commentId(42L)
                .build();

        publish("session.comment.created", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(participantId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            Notification notification = notifications.get(0);
            assertThat(notification.getType()).isEqualTo("session.comment.created");
            assertThat(notification.getEntityType()).isEqualTo("SESSION");
            assertThat(notification.getEntityId()).isEqualTo(String.valueOf(sessionId));
            assertThat(notification.getActorIds()).containsExactly(commenterId);
        });

        // The commenter is still filtered out by SessionEventProcessor's actor check — loosening
        // the session-status gate must not have loosened that too.
        assertThat(notificationRepository
                .findByRecipientUserIdOrderByUpdatedAtDesc(commenterId, PageRequest.of(0, 10))
                .getContent()).isEmpty();
    }
    /**
     * SESSION-GL-63 - the only place {@code session.record.changed}'s full path is exercised for real: the exchange
     * binding for the new routing key, recipient resolution through the real {@code getParticipantIdsByStatuses} for
     * JOINED, REQUESTED and INVITED participants (in a COMPLETED session, where records are also logged), and a real
     * {@code Notification} row. Someone who left, and the actor, are told nothing.
     */
    @Test
    void sessionRecordChangedEvent_consumedOverRealRabbitMq_notifiesJoinedRequestedAndInvitedButNotTheActorOrWhoLeft()
            throws Exception {
        UUID actorId = UUID.randomUUID();
        UUID joinedId = UUID.randomUUID();
        UUID requestedId = UUID.randomUUID();
        UUID invitedId = UUID.randomUUID();
        UUID leftId = UUID.randomUUID();
        Long sessionId = createSessionWithJoinedParticipant(actorId, joinedId, SessionStatus.COMPLETED);
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId).userId(actorId).status(ParticipantStatus.JOINED).build());
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId).userId(requestedId).status(ParticipantStatus.REQUESTED).build());
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId).userId(invitedId).status(ParticipantStatus.INVITED).build());
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId).userId(leftId).status(ParticipantStatus.LEFT).build());
        SessionRecordsChangedEvent payload = SessionRecordsChangedEvent.builder()
                .sessionId(sessionId).actorId(actorId).build();

        publish("session.record.changed", "it-test:" + UUID.randomUUID(), payload);

        for (UUID recipientId : List.of(joinedId, requestedId, invitedId)) {
            await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
                List<Notification> notifications = notificationRepository
                        .findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, PageRequest.of(0, 10))
                        .getContent();
                assertThat(notifications).hasSize(1);
                Notification notification = notifications.get(0);
                assertThat(notification.getType()).isEqualTo("session.record.changed");
                assertThat(notification.getEntityType()).isEqualTo("SESSION");
                assertThat(notification.getEntityId()).isEqualTo(String.valueOf(sessionId));
                assertThat(notification.getActorIds()).containsExactly(actorId);
            });
        }
        for (UUID silentId : List.of(actorId, leftId)) {
            assertThat(notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(silentId, PageRequest.of(0, 10))
                    .getContent()).isEmpty();
        }
    }

    /** A second change before the first notification was read adds to the same unread row: no flood. */
    @Test
    void twoRecordChangedEvents_foldIntoOneUnreadNotificationPerRecipient() throws Exception {
        UUID actorId = UUID.randomUUID();
        UUID participantId = UUID.randomUUID();
        Long sessionId = createSessionWithJoinedParticipant(actorId, participantId, SessionStatus.ONGOING);
        SessionRecordsChangedEvent payload = SessionRecordsChangedEvent.builder()
                .sessionId(sessionId).actorId(actorId).build();

        publish("session.record.changed", "it-test:" + UUID.randomUUID(), payload);
        publish("session.record.changed", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(participantId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            assertThat(notifications.get(0).getActorCount()).isEqualTo(2);
        });
    }

    /**
     * SESSION-66 / CLIENT-SESSION-49 - the only place {@code session.share.created}'s full path is exercised for real:
     * the three-word key must match the queue's {@code session.*.*} binding (a two-word key would never arrive), then
     * the consumer turns it into one notification for the friend, naming the sharer and the session.
     */
    @Test
    void sessionShareCreatedEvent_consumedOverRealRabbitMq_notifiesTheFriendWithTheShareType() throws Exception {
        UUID sharerId = UUID.randomUUID();
        UUID friendId = UUID.randomUUID();
        SessionShareCreatedEvent payload = SessionShareCreatedEvent.builder()
                .sessionId(994L).actorId(sharerId).recipientUserId(friendId).build();

        publish("session.share.created", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(friendId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            Notification notification = notifications.get(0);
            assertThat(notification.getType()).isEqualTo("session.share.created");
            assertThat(notification.getEntityType()).isEqualTo("SESSION");
            assertThat(notification.getEntityId()).isEqualTo("994");
            assertThat(notification.getActorIds()).containsExactly(sharerId);
            assertThat(notification.getMessage()).isNull();
        });
        assertThat(notificationRepository
                .findByRecipientUserIdOrderByUpdatedAtDesc(sharerId, PageRequest.of(0, 10))
                .getContent()).isEmpty();
    }

    /**
     * SESSION-111 - {@code session.reminder.matched} over the real exchange: the three-word key matches the queue's
     * {@code session.*.*} binding, and the consumer turns it into one notification for the player with the reminder, naming the
     * host and the session. The host never receives one.
     */
    @Test
    void sessionReminderMatchedEvent_consumedOverRealRabbitMq_notifiesThePlayerWithTheReminderType() throws Exception {
        UUID hostId = UUID.randomUUID();
        UUID playerId = UUID.randomUUID();

        publish("session.reminder.matched", "it-test:" + UUID.randomUUID(), SessionReminderMatchedEvent.builder()
                .sessionId(993L).actorId(hostId).recipientUserId(playerId).build());

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(playerId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            Notification notification = notifications.get(0);
            assertThat(notification.getType()).isEqualTo("session.reminder.matched");
            assertThat(notification.getEntityType()).isEqualTo("SESSION");
            assertThat(notification.getEntityId()).isEqualTo("993");
            assertThat(notification.getActorIds()).containsExactly(hostId);
            assertThat(notification.getMessage()).isNull();
        });
        assertThat(notificationRepository
                .findByRecipientUserIdOrderByUpdatedAtDesc(hostId, PageRequest.of(0, 10))
                .getContent()).isEmpty();
    }

    /**
     * SESSION-GROUP-1 - the only place {@code session.group.created} and {@code session.group.cancelled} are exercised over
     * the real exchange: both keys have three words so they match the queue's {@code session.*.*} binding, and the consumer
     * turns each into one notification for the recipient, naming the actor and the session.
     */
    @Test
    void sessionGroupCreatedAndCancelledEvents_consumedOverRealRabbitMq_notifyTheRecipientWithTheirOwnTypes() throws Exception {
        UUID actorId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();

        publish("session.group.created", "it-test:" + UUID.randomUUID(), SessionGroupCreatedEvent.builder()
                .sessionId(991L).actorId(actorId).recipientUserId(memberId).groupId(5L).build());
        publish("session.group.cancelled", "it-test:" + UUID.randomUUID(), SessionGroupCancelledEvent.builder()
                .sessionId(992L).actorId(actorId).recipientUserId(memberId).groupId(5L).build());

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(memberId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).extracting(Notification::getType)
                    .containsExactlyInAnyOrder("session.group.created", "session.group.cancelled");
            assertThat(notifications).allSatisfy(notification -> {
                assertThat(notification.getEntityType()).isEqualTo("SESSION");
                assertThat(notification.getActorIds()).containsExactly(actorId);
                assertThat(notification.getMessage()).isNull();
            });
            assertThat(notifications).extracting(Notification::getEntityId).containsExactlyInAnyOrder("991", "992");
        });
        assertThat(notificationRepository
                .findByRecipientUserIdOrderByUpdatedAtDesc(actorId, PageRequest.of(0, 10))
                .getContent()).isEmpty();
    }

    /**
     * NTF-8: the host's reason travels from the rejection event into the notification's {@code message}, through the
     * real exchange, queue, consumer and Hibernate round trip (the Spock specs mock each hop).
     */
    @Test
    void sessionJoinRequestRejectedEvent_carriesTheHostsReasonIntoTheNotification() throws Exception {
        UUID hostId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        SessionJoinRequestRejectedEvent payload = SessionJoinRequestRejectedEvent.builder()
                .sessionId(997L).actorId(hostId).recipientUserId(requesterId).reason("  The session is full  ").build();

        publish("session.join_request.rejected", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(requesterId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            assertThat(notifications.get(0).getType()).isEqualTo("session.join_request.rejected");
            assertThat(notifications.get(0).getMessage()).isEqualTo("The session is full");
        });
    }

    /** A rejection with no reason (or a blank one) leaves the message empty. */
    @Test
    void sessionJoinRequestRejectedEvent_withoutAReason_leavesNoMessage() throws Exception {
        UUID requesterId = UUID.randomUUID();
        SessionJoinRequestRejectedEvent payload = SessionJoinRequestRejectedEvent.builder()
                .sessionId(996L).actorId(UUID.randomUUID()).recipientUserId(requesterId).reason("   ").build();

        publish("session.join_request.rejected", "it-test:" + UUID.randomUUID(), payload);

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(requesterId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            assertThat(notifications.get(0).getMessage()).isNull();
        });
    }

    /**
     * NTF-8's merge rule: a second rejection of the same session before the first notification was read lands in the
     * same unread row, and the latest event's message wins, including no message at all. Each step waits for the one
     * before it, so the messages are applied in order.
     */
    @Test
    void aSecondRejectionBeforeTheFirstIsRead_overwritesTheReason_andANullReasonClearsIt() throws Exception {
        UUID hostId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        Long sessionId = 995L;

        publishRejection(hostId, requesterId, sessionId, "First reason");
        awaitRejectionRow(requesterId, 1, "First reason");

        publishRejection(hostId, requesterId, sessionId, "Second reason");
        awaitRejectionRow(requesterId, 2, "Second reason");

        publishRejection(hostId, requesterId, sessionId, null);
        awaitRejectionRow(requesterId, 3, null);
    }

    private void publishRejection(UUID hostId, UUID requesterId, Long sessionId, String reason) throws Exception {
        publish("session.join_request.rejected", "it-test:" + UUID.randomUUID(),
                SessionJoinRequestRejectedEvent.builder()
                        .sessionId(sessionId).actorId(hostId).recipientUserId(requesterId).reason(reason).build());
    }

    private void awaitRejectionRow(UUID requesterId, int actorCount, String message) {
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> notifications = notificationRepository
                    .findByRecipientUserIdOrderByUpdatedAtDesc(requesterId, PageRequest.of(0, 10))
                    .getContent();
            assertThat(notifications).hasSize(1);
            assertThat(notifications.get(0).getActorCount()).isEqualTo(actorCount);
            assertThat(notifications.get(0).getMessage()).isEqualTo(message);
        });
    }

    /**
     * SESSION-96: a session like reaches the creator over the real wiring, aggregates on one row per session (newest liker first), a read row is
     * reopened, an unlike counts down and the last one removes the row; a deactivated creator is not told.
     */
    @Test
    void sessionLikeEvents_aggregateOnOneRow_reopenWhenRead_andCountDownOnUnlike() throws Exception {
        UUID creatorId = newUser(true);
        UUID likerA = UUID.randomUUID();
        UUID likerB = UUID.randomUUID();

        publish("session.like.created", "it-test:" + UUID.randomUUID(),
                SessionLikedEvent.builder().sessionId(77L).actorId(likerA).recipientUserId(creatorId).build());
        // B is published only once A is recorded: the actor list is newest first, so the assertion below depends on the
        // order the two were consumed in, and the broker does not keep it when a first attempt fails and is redelivered.
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> first = likeRows(creatorId);
            assertThat(first).hasSize(1);
            assertThat(first.get(0).getActorCount()).isEqualTo(1);
        });
        publish("session.like.created", "it-test:" + UUID.randomUUID(),
                SessionLikedEvent.builder().sessionId(77L).actorId(likerB).recipientUserId(creatorId).build());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> rows = likeRows(creatorId);
            assertThat(rows).hasSize(1);
            assertThat(rows.get(0).getActorCount()).isEqualTo(2);
            assertThat(rows.get(0).getActorIds()).containsExactly(likerB, likerA);
            assertThat(rows.get(0).getEntityType()).isEqualTo("SESSION");
        });

        Notification row = likeRows(creatorId).get(0);
        row.setIsRead(true);
        notificationRepository.save(row);
        publish("session.like.created", "it-test:" + UUID.randomUUID(),
                SessionLikedEvent.builder().sessionId(77L).actorId(UUID.randomUUID()).recipientUserId(creatorId).build());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            assertThat(likeRows(creatorId)).hasSize(1);
            assertThat(likeRows(creatorId).get(0).getIsRead()).isFalse();
            assertThat(likeRows(creatorId).get(0).getActorCount()).isEqualTo(3);
        });

        for (int i = 0; i < 3; i++) {
            publish("session.like.removed", "it-test:" + UUID.randomUUID(),
                    SessionLikeRemovedEvent.builder().sessionId(77L).actorId(likerA).recipientUserId(creatorId).build());
        }
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> assertThat(likeRows(creatorId)).isEmpty());
    }

    @Test
    void sessionLikeEvent_forADeactivatedCreator_isNotRecorded() throws Exception {
        UUID goneId = newUser(false);
        UUID activeId = newUser(true);

        publish("session.like.created", "it-test:" + UUID.randomUUID(),
                SessionLikedEvent.builder().sessionId(78L).actorId(UUID.randomUUID()).recipientUserId(goneId).build());
        // a later event for an active creator is the marker that the first one was already consumed
        publish("session.like.created", "it-test:" + UUID.randomUUID(),
                SessionLikedEvent.builder().sessionId(78L).actorId(UUID.randomUUID()).recipientUserId(activeId).build());

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> assertThat(likeRows(activeId)).hasSize(1));
        assertThat(likeRows(goneId)).isEmpty();
    }

    private UUID newUser(boolean active) {
        com.sportconnect.user.entity.User user = new com.sportconnect.user.entity.User();
        user.setUsername("u_" + UUID.randomUUID());
        user.setEmail("u_" + System.nanoTime() + "@example.com");
        user.setFirstName("U");
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(active);
        return userRepository.save(user).getId();
    }

    private List<Notification> likeRows(UUID recipient) {
        return notificationRepository.findAll().stream()
                .filter(n -> n.getRecipientUserId().equals(recipient) && n.getType().equals("session.like.created")).toList();
    }
}
