package com.sportconnect.notification.consumer

import com.sportconnect.notification.api.dto.NotificationRecordResult
import com.sportconnect.notification.api.service.NotificationService
import com.sportconnect.notification.push.NotificationLiveUpdateEvent
import com.sportconnect.notification.repository.ProcessedMessageRepository
import com.sportconnect.session.api.dto.ParticipantStatus
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.api.service.SessionService
import com.sportconnect.user.api.service.UserService
import org.springframework.context.ApplicationEventPublisher
import spock.lang.Specification
import spock.lang.Subject

class SessionEventProcessorSpec extends Specification {

    ProcessedMessageRepository processedMessageRepository = Mock()
    NotificationService notificationService = Mock()
    SessionService sessionService = Mock()
    ApplicationEventPublisher eventPublisher = Mock()
    UserService userService = Mock()

    @Subject
    SessionEventProcessor processor = new SessionEventProcessor(
            processedMessageRepository, notificationService, sessionService, userService, eventPublisher)

    def "process() for a single-recipient event inserts the dedup marker, calls recordEvent once, and publishes a live-update event"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def event = ParsedSessionEvent.single("session.join_request.created", 1L, actorId, recipientId)

        when:
        processor.process("mid-1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("mid-1") >> 1
        1 * notificationService.recordEvent(recipientId, "session.join_request.created", "SESSION", "1", actorId, null) >>
                new NotificationRecordResult(10L, 2L)
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e ->
            e.recipientUserId() == recipientId && e.notificationId() == 10L && e.unreadCount() == 2L
        })
    }

    def "process() hands the event's message to recordEvent (NTF-8: the host's reason on a rejected join request)"() {
        given:
        def actorId = UUID.randomUUID()
        def recipientId = UUID.randomUUID()
        def event = ParsedSessionEvent.single("session.join_request.rejected", 1L, actorId, recipientId, "The session is full")

        when:
        processor.process("mid-1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("mid-1") >> 1
        1 * notificationService.recordEvent(
                recipientId, "session.join_request.rejected", "SESSION", "1", actorId, "The session is full") >>
                new NotificationRecordResult(10L, 1L)
        1 * eventPublisher.publishEvent(_)
    }

    def "process() skips recordEvent and the live-update event for a single-recipient event when the recipient is the actor"() {
        given:
        def selfId = UUID.randomUUID()
        def event = ParsedSessionEvent.single("session.join_request.created", 1L, selfId, selfId)

        when:
        processor.process("mid-1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("mid-1") >> 1
        0 * notificationService.recordEvent(*_)
        0 * eventPublisher.publishEvent(_)
    }

    def "process() for a fan-out event resolves participants, calls recordEvent once per recipient excluding the actor, and publishes one live-update event per recipient"() {
        given:
        def actorId = UUID.randomUUID()
        def other1 = UUID.randomUUID()
        def other2 = UUID.randomUUID()
        def statuses = [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED]
        def sessionStatuses = SessionStatus.values() as List
        def event = ParsedSessionEvent.fanOut("session.comment.created", 1L, actorId, statuses, sessionStatuses)

        when:
        processor.process("mid-1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("mid-1") >> 1
        1 * sessionService.getParticipantIdsByStatuses(1L, statuses, sessionStatuses) >> [actorId, other1, other2]
        1 * notificationService.recordEvent(other1, "session.comment.created", "SESSION", "1", actorId, null) >>
                new NotificationRecordResult(11L, 1L)
        1 * notificationService.recordEvent(other2, "session.comment.created", "SESSION", "1", actorId, null) >>
                new NotificationRecordResult(12L, 3L)
        0 * notificationService.recordEvent(actorId, _, _, _, _, _)
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e ->
            e.recipientUserId() == other1 && e.notificationId() == 11L && e.unreadCount() == 1L
        })
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e ->
            e.recipientUserId() == other2 && e.notificationId() == 12L && e.unreadCount() == 3L
        })
    }

    def "process() for a fan-out event with a null actorId (SESSION-18) notifies every resolved recipient — none are filtered out"() {
        given:
        def recipient1 = UUID.randomUUID()
        def recipient2 = UUID.randomUUID()
        def statuses = [ParticipantStatus.JOINED]
        def sessionStatuses = [SessionStatus.SCHEDULED, SessionStatus.ONGOING]
        def event = ParsedSessionEvent.fanOut("session.status.started", 1L, null, statuses, sessionStatuses)

        when:
        processor.process("mid-1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("mid-1") >> 1
        1 * sessionService.getParticipantIdsByStatuses(1L, statuses, sessionStatuses) >> [recipient1, recipient2]
        1 * notificationService.recordEvent(recipient1, "session.status.started", "SESSION", "1", null, null) >>
                new NotificationRecordResult(21L, 1L)
        1 * notificationService.recordEvent(recipient2, "session.status.started", "SESSION", "1", null, null) >>
                new NotificationRecordResult(22L, 2L)
    }

    def "process() never touches NotificationService, SessionService, or the event publisher when the message was already processed"() {
        given:
        def event = ParsedSessionEvent.single("session.join_request.created", 1L, UUID.randomUUID(), UUID.randomUUID())

        when:
        processor.process("mid-1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("mid-1") >> 0
        0 * sessionService._
        0 * notificationService._
        0 * eventPublisher._
    }

    def "a session like goes through recordLikeEvent for the active creator and pings"() {
        given:
        def actor = UUID.randomUUID(); def creator = UUID.randomUUID()
        def event = ParsedSessionEvent.single("session.like.created", 9L, actor, creator)

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds({ (it as Set) == ([creator] as Set) }) >> ([creator] as Set)
        1 * notificationService.recordLikeEvent(creator, "session.like.created", "SESSION", "9", actor) >> new NotificationRecordResult(4L, 1L)
        0 * notificationService.recordEvent(*_)
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e -> e.recipientUserId() == creator && e.notificationId() == 4L })
    }

    def "a session comment like uses the comment-like type, and a deactivated author is skipped"() {
        given:
        def actor = UUID.randomUUID(); def author = UUID.randomUUID()

        when:
        processor.process("m1", ParsedSessionEvent.single("session.comment_like.created", 9L, actor, author))

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds(_) >> ([] as Set)
        0 * notificationService._
        0 * eventPublisher._
    }

    def "a session like removal retracts the matching created type and pings nobody"() {
        given:
        def actor = UUID.randomUUID(); def creator = UUID.randomUUID()

        when:
        processor.process("m1", ParsedSessionEvent.single("session.like.removed", 9L, actor, creator))
        processor.process("m2", ParsedSessionEvent.single("session.comment_like.removed", 9L, actor, creator))

        then:
        2 * processedMessageRepository.insertIfAbsent(_) >> 1
        1 * notificationService.retractLikeEvent(creator, "session.like.created", "SESSION", "9")
        1 * notificationService.retractLikeEvent(creator, "session.comment_like.created", "SESSION", "9")
        0 * eventPublisher._
        0 * userService._
    }

    def "a like by the creator themself is not recorded"() {
        given:
        def creator = UUID.randomUUID()

        when:
        processor.process("m1", ParsedSessionEvent.single("session.like.created", 9L, creator, creator))

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        0 * notificationService._
        0 * eventPublisher._
    }
}
