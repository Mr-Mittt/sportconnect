package com.sportconnect.notification.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.notification.config.SessionEventsRabbitConfig;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.event.SessionCommentCreatedEvent;
import com.sportconnect.session.api.event.SessionInvitationCreatedEvent;
import com.sportconnect.session.api.event.SessionGroupCancelledEvent;
import com.sportconnect.session.api.event.SessionGroupCreatedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestApprovedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestCreatedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestRejectedEvent;
import com.sportconnect.session.api.event.SessionParticipantJoinedEvent;
import com.sportconnect.session.api.event.SessionParticipantLeftEvent;
import com.sportconnect.session.api.event.SessionRecordVerificationRequestedEvent;
import com.sportconnect.session.api.event.SessionRecordsChangedEvent;
import com.sportconnect.session.api.event.SessionCommentLikeRemovedEvent;
import com.sportconnect.session.api.event.SessionCommentLikedEvent;
import com.sportconnect.session.api.event.SessionLikeRemovedEvent;
import com.sportconnect.session.api.event.SessionLikedEvent;
import com.sportconnect.session.api.event.SessionReminderMatchedEvent;
import com.sportconnect.session.api.event.SessionShareCreatedEvent;
import com.sportconnect.session.api.event.SessionStatusStartedEvent;
import com.sportconnect.session.api.event.SessionUpdatedEvent;
import java.nio.charset.StandardCharsets;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * NTF-2's {@code sportconnect.events} consumer — session-only scope for now (post/group/friend
 * event consumption are follow-on tickets, once {@code post-impl}/{@code group-impl}/
 * {@code user-impl} ship real producers via their own outbox-wiring tickets). See
 * {@code modules/notification/docs/MVP/NTF-2_RABBITMQ_CONSUMER.md}.
 *
 * <p>Deserialization/unrecognized-routing-key failures are caught narrowly right here — a
 * permanently malformed message will never succeed no matter how many times it's redelivered, so
 * it's logged and dropped (this method returning normally acks it, the default
 * {@code @RabbitListener} behavior). Any other exception (a real failure inside
 * {@link SessionEventProcessor#process}) is deliberately left to propagate — RabbitMQ's default
 * behavior requeues for retry, which is correct for a transient failure and is not swallowed here.
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class SessionEventsConsumer {

    private static final List<ParticipantStatus> COMMENT_RECIPIENT_STATUSES =
            List.of(ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED);
    // The "currently-JOINED participants" recipient set — named for the participant status it
    // selects, not for any one event. Shared by session.participant.joined (SESSION-15),
    // session.status.started (SESSION-18) and session.participant.left (SESSION-19).
    private static final List<ParticipantStatus> PARTICIPANT_JOINED_RECIPIENT_STATUSES =
            List.of(ParticipantStatus.JOINED);

    // SESSION-20 — which session lifecycle states fan out, now declared per event here rather
    // than hardcoded inside SessionService.getParticipantIdsByStatuses.
    //
    // A comment fans out in every state, because SessionGate lets participants comment in every
    // state: a post-game recap on a COMPLETED session and "why was this cancelled?" on a
    // CANCELLED one are both real, and both silently notified nobody before this ticket. Built
    // from values() rather than a hand-listed set so a future SessionStatus is included by
    // default — silently excluding a new state is exactly the bug shape SESSION-20 fixed.
    private static final List<SessionStatus> ANY_SESSION_STATUS = List.of(SessionStatus.values());
    // Everything else stays scoped to a live session: "someone joined/left", "it's starting
    // now", and "the session was updated" are only meaningful while the session is still ahead
    // of or underway for its participants. SESSION-24: PREPARING included alongside SCHEDULED/
    // ONGOING — a PREPARING session is fully joinable, so join/leave/update notifications fire
    // for it the same as a SCHEDULED one.
    private static final List<SessionStatus> ACTIVE_SESSION_STATUSES =
            List.of(SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING);

    private final ObjectMapper objectMapper;
    private final SessionEventProcessor sessionEventProcessor;

    @RabbitListener(queues = SessionEventsRabbitConfig.SESSION_EVENTS_QUEUE)
    public void onSessionEvent(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        String messageId = message.getMessageProperties().getMessageId();
        String body = new String(message.getBody(), StandardCharsets.UTF_8);

        ParsedSessionEvent parsed;
        try {
            parsed = parse(routingKey, body);
        } catch (Exception e) {
            log.warn("Dropping unparseable/unrecognized session event: routingKey={} messageId={}",
                    routingKey, messageId, e);
            return;
        }

        sessionEventProcessor.process(messageId, parsed);
    }

    private ParsedSessionEvent parse(String routingKey, String body) throws Exception {
        return switch (routingKey) {
            case "session.comment.created" -> {
                SessionCommentCreatedEvent e = objectMapper.readValue(body, SessionCommentCreatedEvent.class);
                yield ParsedSessionEvent.fanOut(routingKey, e.getSessionId(), e.getActorId(),
                        COMMENT_RECIPIENT_STATUSES, ANY_SESSION_STATUS);
            }
            case "session.participant.joined" -> {
                SessionParticipantJoinedEvent e = objectMapper.readValue(body, SessionParticipantJoinedEvent.class);
                yield ParsedSessionEvent.fanOut(routingKey, e.getSessionId(), e.getActorId(),
                        PARTICIPANT_JOINED_RECIPIENT_STATUSES, ACTIVE_SESSION_STATUSES);
            }
            case "session.participant.left" -> {
                SessionParticipantLeftEvent e = objectMapper.readValue(body, SessionParticipantLeftEvent.class);
                yield ParsedSessionEvent.fanOut(routingKey, e.getSessionId(), e.getActorId(),
                        PARTICIPANT_JOINED_RECIPIENT_STATUSES, ACTIVE_SESSION_STATUSES);
            }
            case "session.record.changed" -> {
                // SESSION-GL-63: everyone in the session (joined, requested, invited) but the actor; records are
                // logged in ONGOING and COMPLETED sessions, so any session status fans out.
                SessionRecordsChangedEvent e = objectMapper.readValue(body, SessionRecordsChangedEvent.class);
                yield ParsedSessionEvent.fanOut(routingKey, e.getSessionId(), e.getActorId(),
                        COMMENT_RECIPIENT_STATUSES, ANY_SESSION_STATUS);
            }
            case "session.record.verification_requested" -> {
                // SESSION-72 / NOTIF-16: a player proposed a game as a ranking game; the recipient is a player named in
                // it who has to confirm (single recipient, the producer already dropped deactivated players).
                SessionRecordVerificationRequestedEvent e = objectMapper.readValue(body, SessionRecordVerificationRequestedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.details.updated" -> {
                SessionUpdatedEvent e = objectMapper.readValue(body, SessionUpdatedEvent.class);
                yield ParsedSessionEvent.fanOut(routingKey, e.getSessionId(), e.getActorId(),
                        PARTICIPANT_JOINED_RECIPIENT_STATUSES, ACTIVE_SESSION_STATUSES);
            }
            case "session.status.started" -> {
                SessionStatusStartedEvent e = objectMapper.readValue(body, SessionStatusStartedEvent.class);
                // SESSION-18: no real actor — a scheduled job made this transition, not a user.
                yield ParsedSessionEvent.fanOut(routingKey, e.getSessionId(), null,
                        PARTICIPANT_JOINED_RECIPIENT_STATUSES, ACTIVE_SESSION_STATUSES);
            }
            case "session.join_request.created" -> {
                SessionJoinRequestCreatedEvent e = objectMapper.readValue(body, SessionJoinRequestCreatedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.join_request.approved" -> {
                SessionJoinRequestApprovedEvent e = objectMapper.readValue(body, SessionJoinRequestApprovedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.join_request.rejected" -> {
                SessionJoinRequestRejectedEvent e = objectMapper.readValue(body, SessionJoinRequestRejectedEvent.class);
                // NTF-8: the host's reason travels with the notification (the one event type that carries a message).
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId(),
                        e.getReason());
            }
            case "session.like.created" -> {
                // SESSION-96: a like on a session (single recipient: the creator). Aggregated per session, see SessionEventProcessor.
                SessionLikedEvent e = objectMapper.readValue(body, SessionLikedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.like.removed" -> {
                SessionLikeRemovedEvent e = objectMapper.readValue(body, SessionLikeRemovedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.comment_like.created" -> {
                // SESSION-96: a like on a comment of the session's thread (single recipient: the comment's author).
                SessionCommentLikedEvent e = objectMapper.readValue(body, SessionCommentLikedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.comment_like.removed" -> {
                SessionCommentLikeRemovedEvent e = objectMapper.readValue(body, SessionCommentLikeRemovedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.share.created" -> {
                // SESSION-66 / CLIENT-SESSION-49: a friend shared a session with the recipient (single recipient).
                SessionShareCreatedEvent e = objectMapper.readValue(body, SessionShareCreatedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.reminder.matched" -> {
                // SESSION-111: a newly scheduled public session fits one of the recipient's reminders (single recipient).
                SessionReminderMatchedEvent e = objectMapper.readValue(body, SessionReminderMatchedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.group.created" -> {
                // SESSION-GROUP-1: a group session was created for the recipient (single recipient).
                SessionGroupCreatedEvent e = objectMapper.readValue(body, SessionGroupCreatedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.group.cancelled" -> {
                // SESSION-GROUP-1: a group session was cancelled; the recipient is in its audience or was JOINED.
                SessionGroupCancelledEvent e = objectMapper.readValue(body, SessionGroupCancelledEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            case "session.invitation.created" -> {
                SessionInvitationCreatedEvent e = objectMapper.readValue(body, SessionInvitationCreatedEvent.class);
                yield ParsedSessionEvent.single(routingKey, e.getSessionId(), e.getActorId(), e.getRecipientUserId());
            }
            default -> throw new IllegalArgumentException("Unrecognized routing key: " + routingKey);
        };
    }
}
