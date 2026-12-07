package com.sportconnect.notification.consumer

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.session.api.dto.ParticipantStatus
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.api.event.SessionCommentCreatedEvent
import com.sportconnect.session.api.event.SessionGroupCancelledEvent
import com.sportconnect.session.api.event.SessionGroupCreatedEvent
import com.sportconnect.session.api.event.SessionInvitationCreatedEvent
import com.sportconnect.session.api.event.SessionRecordVerificationRequestedEvent
import com.sportconnect.session.api.event.SessionRecordsChangedEvent
import com.sportconnect.session.api.event.SessionCommentLikeRemovedEvent
import com.sportconnect.session.api.event.SessionCommentLikedEvent
import com.sportconnect.session.api.event.SessionLikeRemovedEvent
import com.sportconnect.session.api.event.SessionLikedEvent
import com.sportconnect.session.api.event.SessionShareCreatedEvent
import com.sportconnect.session.api.event.SessionJoinRequestApprovedEvent
import com.sportconnect.session.api.event.SessionJoinRequestCreatedEvent
import com.sportconnect.session.api.event.SessionJoinRequestRejectedEvent
import com.sportconnect.session.api.event.SessionParticipantJoinedEvent
import com.sportconnect.session.api.event.SessionParticipantLeftEvent
import com.sportconnect.session.api.event.SessionStatusStartedEvent
import com.sportconnect.session.api.event.SessionUpdatedEvent
import org.springframework.amqp.core.Message
import org.springframework.amqp.core.MessageProperties
import spock.lang.Specification
import spock.lang.Subject

class SessionEventsConsumerSpec extends Specification {

    ObjectMapper objectMapper = new ObjectMapper()
    SessionEventProcessor sessionEventProcessor = Mock()

    @Subject
    SessionEventsConsumer consumer = new SessionEventsConsumer(objectMapper, sessionEventProcessor)

    private static Message messageWith(String routingKey, String body, String messageId = "mid-1") {
        def props = new MessageProperties()
        props.receivedRoutingKey = routingKey
        props.messageId = messageId
        return new Message(body.bytes, props)
    }

    def "dispatches session.comment.created as a fan-out event with the comment-recipient statuses, unrestricted by session status"() {
        given:
        def actorId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(
                SessionCommentCreatedEvent.builder().sessionId(1L).actorId(actorId).commentId(5L).build())

        when:
        consumer.onSessionEvent(messageWith("session.comment.created", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.comment.created" && e.sessionId() == 1L && e.actorId() == actorId &&
                    e.singleRecipient() == null &&
                    e.fanOutStatuses() == [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED] &&
                    // SESSION-20: every lifecycle state, not just SCHEDULED/ONGOING — a comment on a
                    // COMPLETED or CANCELLED session must still fan out. Compared against values()
                    // so adding a SessionStatus without revisiting this stays passing by design.
                    e.fanOutSessionStatuses() == (SessionStatus.values() as List)
        })
    }

    def "dispatches session.participant.joined as a fan-out event scoped to JOINED only"() {
        given:
        def actorId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(
                SessionParticipantJoinedEvent.builder().sessionId(1L).actorId(actorId).build())

        when:
        consumer.onSessionEvent(messageWith("session.participant.joined", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.participant.joined" && e.fanOutStatuses() == [ParticipantStatus.JOINED] &&
                    // SESSION-24: PREPARING included alongside SCHEDULED/ONGOING — a PREPARING
                    // session is fully joinable, so this event fans out for it too.
                    e.fanOutSessionStatuses() == [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING]
        })
    }

    def "dispatches session.participant.left as a fan-out event scoped to JOINED only"() {
        given:
        def actorId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(
                SessionParticipantLeftEvent.builder().sessionId(1L).actorId(actorId).build())

        when:
        consumer.onSessionEvent(messageWith("session.participant.left", body))

        then:
        // SESSION-19: proves the new case exists — without it this key falls through to the
        // drop-and-log default and the processor is never called at all.
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.participant.left" && e.sessionId() == 1L && e.actorId() == actorId &&
                    e.singleRecipient() == null &&
                    e.fanOutStatuses() == [ParticipantStatus.JOINED] &&
                    // SESSION-24: PREPARING included alongside SCHEDULED/ONGOING — a PREPARING
                    // session is fully joinable, so this event fans out for it too.
                    e.fanOutSessionStatuses() == [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING]
        })
    }

    def "dispatches session.status.started as a fan-out event scoped to JOINED only, with no actor"() {
        given:
        def body = objectMapper.writeValueAsString(SessionStatusStartedEvent.builder().sessionId(1L).build())

        when:
        consumer.onSessionEvent(messageWith("session.status.started", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.status.started" && e.sessionId() == 1L && e.actorId() == null &&
                    e.fanOutStatuses() == [ParticipantStatus.JOINED] &&
                    // SESSION-24: PREPARING included alongside SCHEDULED/ONGOING — a PREPARING
                    // session is fully joinable, so this event fans out for it too.
                    e.fanOutSessionStatuses() == [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING]
        })
    }

    def "dispatches session.record.changed to every participant (joined, requested, invited) in any session status, minus the actor"() {
        given: "SESSION-GL-63: records are logged in ONGOING and COMPLETED sessions, so no status is filtered out"
        def actorId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(
                SessionRecordsChangedEvent.builder().sessionId(1L).actorId(actorId).build())

        when:
        consumer.onSessionEvent(messageWith("session.record.changed", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.record.changed" && e.sessionId() == 1L && e.actorId() == actorId &&
                    e.singleRecipient() == null &&
                    e.fanOutStatuses() == [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED] &&
                    e.fanOutSessionStatuses() == SessionStatus.values().toList()
        })
    }

    def "dispatches session.details.updated as a fan-out event scoped to JOINED only"() {
        given:
        def actorId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(
                SessionUpdatedEvent.builder().sessionId(1L).actorId(actorId).build())

        when:
        consumer.onSessionEvent(messageWith("session.details.updated", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.details.updated" && e.sessionId() == 1L && e.actorId() == actorId &&
                    e.singleRecipient() == null &&
                    e.fanOutStatuses() == [ParticipantStatus.JOINED] &&
                    e.fanOutSessionStatuses() == [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING]
        })
    }

    def "dispatches session.join_request.created as a single-recipient event"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionJoinRequestCreatedEvent.builder()
                .sessionId(1L).actorId(actorId).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.join_request.created", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.join_request.created" && e.singleRecipient() == recipientId &&
                    // Both fan-out filters absent together — the record's documented invariant.
                    e.fanOutStatuses() == null && e.fanOutSessionStatuses() == null
        })
    }

    def "dispatches session.join_request.approved as a single-recipient event"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionJoinRequestApprovedEvent.builder()
                .sessionId(1L).actorId(actorId).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.join_request.approved", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.join_request.approved" && e.singleRecipient() == recipientId
        })
    }

    def "dispatches session.join_request.rejected as a single-recipient event that carries the host's reason (NTF-8)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionJoinRequestRejectedEvent.builder()
                .sessionId(1L).actorId(actorId).recipientUserId(recipientId).reason("full").build())

        when:
        consumer.onSessionEvent(messageWith("session.join_request.rejected", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.join_request.rejected" && e.singleRecipient() == recipientId && e.message() == "full"
        })
    }

    def "a rejection without a reason carries no message; a blank one is passed on as written (the service trims it to nothing)"() {
        given:
        def body = objectMapper.writeValueAsString(SessionJoinRequestRejectedEvent.builder()
                .sessionId(1L).actorId(UUID.randomUUID()).recipientUserId(UUID.randomUUID()).reason(reason).build())

        when:
        consumer.onSessionEvent(messageWith("session.join_request.rejected", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e -> e.message() == reason })

        where:
        reason << [null, "   "]
    }

    def "no other event type carries a message"() {
        given:
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionJoinRequestApprovedEvent.builder()
                .sessionId(1L).actorId(UUID.randomUUID()).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.join_request.approved", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e -> e.message() == null })
    }

    def "dispatches session.invitation.created as a single-recipient event"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionInvitationCreatedEvent.builder()
                .sessionId(1L).actorId(actorId).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.invitation.created", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.invitation.created" && e.singleRecipient() == recipientId
        })
    }

    def "dispatches session.record.verification_requested as a single-recipient event (SESSION-72, NOTIF-16)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionRecordVerificationRequestedEvent.builder()
                .sessionId(1L).recordId(9L).actorId(actorId).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.record.verification_requested", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.record.verification_requested" && e.singleRecipient() == recipientId &&
                    e.actorId() == actorId && e.sessionId() == 1L
        })
    }

    def "dispatches session.share.created as a single-recipient event (SESSION-66, CLIENT-SESSION-49)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionShareCreatedEvent.builder()
                .sessionId(7L).actorId(actorId).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.share.created", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.share.created" && e.sessionId() == 7L && e.actorId() == actorId &&
                    e.singleRecipient() == recipientId && e.message() == null
        })
    }

    def "dispatches session.group.created as a single-recipient event (SESSION-GROUP-1)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionGroupCreatedEvent.builder()
                .sessionId(8L).actorId(actorId).recipientUserId(recipientId).groupId(5L).build())

        when:
        consumer.onSessionEvent(messageWith("session.group.created", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.group.created" && e.sessionId() == 8L && e.actorId() == actorId &&
                    e.singleRecipient() == recipientId && e.message() == null
        })
    }

    def "dispatches session.group.cancelled as a single-recipient event (SESSION-GROUP-1)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def body = objectMapper.writeValueAsString(SessionGroupCancelledEvent.builder()
                .sessionId(9L).actorId(actorId).recipientUserId(recipientId).groupId(5L).build())

        when:
        consumer.onSessionEvent(messageWith("session.group.cancelled", body))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e ->
            e.type() == "session.group.cancelled" && e.sessionId() == 9L && e.actorId() == actorId &&
                    e.singleRecipient() == recipientId && e.message() == null
        })
    }

    def "drops a malformed (unparseable) message body without throwing or calling the processor"() {
        when:
        consumer.onSessionEvent(messageWith("session.comment.created", "{not valid json"))

        then:
        noExceptionThrown()
        0 * sessionEventProcessor._
    }

    def "drops a message with an unrecognized routing key without throwing or calling the processor"() {
        given:
        def body = objectMapper.writeValueAsString(
                SessionCommentCreatedEvent.builder().sessionId(1L).actorId(UUID.randomUUID()).commentId(5L).build())

        when:
        consumer.onSessionEvent(messageWith("session.unknown.event", body))

        then:
        noExceptionThrown()
        0 * sessionEventProcessor._
    }

    def "dispatches the four session like events as single-recipient events keeping their own routing key (SESSION-96)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def liked = objectMapper.writeValueAsString(SessionLikedEvent.builder().sessionId(7L).actorId(actorId).recipientUserId(recipientId).build())
        def unliked = objectMapper.writeValueAsString(SessionLikeRemovedEvent.builder().sessionId(7L).actorId(actorId).recipientUserId(recipientId).build())
        def commentLiked = objectMapper.writeValueAsString(SessionCommentLikedEvent.builder().sessionId(7L).commentId(3L).actorId(actorId).recipientUserId(recipientId).build())
        def commentUnliked = objectMapper.writeValueAsString(SessionCommentLikeRemovedEvent.builder().sessionId(7L).commentId(3L).actorId(actorId).recipientUserId(recipientId).build())

        when:
        consumer.onSessionEvent(messageWith("session.like.created", liked))
        consumer.onSessionEvent(messageWith("session.like.removed", unliked))
        consumer.onSessionEvent(messageWith("session.comment_like.created", commentLiked))
        consumer.onSessionEvent(messageWith("session.comment_like.removed", commentUnliked))

        then:
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e -> e.type() == "session.like.created" && e.sessionId() == 7L && e.singleRecipient() == recipientId })
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e -> e.type() == "session.like.removed" && e.singleRecipient() == recipientId })
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e -> e.type() == "session.comment_like.created" && e.sessionId() == 7L })
        1 * sessionEventProcessor.process("mid-1", { ParsedSessionEvent e -> e.type() == "session.comment_like.removed" })
    }
}
