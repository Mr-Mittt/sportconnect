package com.sportconnect.notification.consumer

import com.sportconnect.notification.api.dto.NotificationRecordResult
import com.sportconnect.notification.api.service.NotificationService
import com.sportconnect.notification.push.NotificationLiveUpdateEvent
import com.sportconnect.notification.repository.ProcessedMessageRepository
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.user.api.service.UserService
import org.springframework.context.ApplicationEventPublisher
import spock.lang.Specification
import spock.lang.Subject

class PostEventProcessorSpec extends Specification {

    ProcessedMessageRepository processedMessageRepository = Mock()
    NotificationService notificationService = Mock()
    PostService postService = Mock()
    UserService userService = Mock()
    ApplicationEventPublisher eventPublisher = Mock()

    @Subject
    PostEventProcessor processor = new PostEventProcessor(
            processedMessageRepository, notificationService, postService, userService, eventPublisher)

    UUID actor = UUID.randomUUID()
    UUID ownerId = UUID.randomUUID()

    def "a like goes through recordLikeEvent with POST + postId and pings the recipient"() {
        given:
        def event = new ParsedPostEvent("post.like.created", ParsedPostEvent.Mode.LIKE, 42L, actor, [ownerId])

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds({ (it as Set) == ([ownerId] as Set) }) >> ([ownerId] as Set)
        1 * notificationService.recordLikeEvent(ownerId, "post.like.created", "POST", "42", actor) >> new NotificationRecordResult(7L, 2L)
        0 * notificationService.recordEvent(*_)
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e -> e.recipientUserId() == ownerId && e.notificationId() == 7L && e.unreadCount() == 2L })
    }

    def "the event carries becameUnread from the record result, so a like counted into an unread notification sends no push"() {
        given:
        def event = new ParsedPostEvent("post.like.created", ParsedPostEvent.Mode.LIKE, 42L, actor, [ownerId])

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds(_) >> ([ownerId] as Set)
        1 * notificationService.recordLikeEvent(*_) >> new NotificationRecordResult(7L, 2L, false)
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e -> !e.becameUnread() })
    }

    def "a removal retracts one like per recipient and sends no ping and no active check"() {
        given:
        def event = new ParsedPostEvent("post.like.created", ParsedPostEvent.Mode.RETRACT, 42L, actor, [ownerId])

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * notificationService.retractLikeEvent(ownerId, "post.like.created", "POST", "42")
        0 * notificationService.recordLikeEvent(*_)
        0 * eventPublisher._
        0 * userService._
    }

    def "a root comment notifies the ownerId plus the earlier commenters, minus the actor"() {
        given:
        def earlier = UUID.randomUUID()
        def event = new ParsedPostEvent("post.comment.created", ParsedPostEvent.Mode.THREAD, 42L, actor, [ownerId])

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * postService.getDistinctCommenterIds(42L) >> [earlier, actor, ownerId]
        1 * userService.getActiveUserIds({ (it as Set) == ([ownerId, earlier] as Set) }) >> ([ownerId, earlier] as Set)
        1 * notificationService.recordEvent(ownerId, "post.comment.created", "POST", "42", actor) >> new NotificationRecordResult(1L, 1L)
        1 * notificationService.recordEvent(earlier, "post.comment.created", "POST", "42", actor) >> new NotificationRecordResult(2L, 1L)
        0 * notificationService.recordEvent(actor, *_)
        2 * eventPublisher.publishEvent(_ as NotificationLiveUpdateEvent)
    }

    def "a reply notifies its recipients with recordEvent and does not read the thread"() {
        given:
        def parentAuthor = UUID.randomUUID()
        def event = new ParsedPostEvent("post.comment.replied", ParsedPostEvent.Mode.PLAIN, 42L, actor, [parentAuthor, ownerId])

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        0 * postService._
        1 * userService.getActiveUserIds(_) >> ([parentAuthor, ownerId] as Set)
        1 * notificationService.recordEvent(parentAuthor, "post.comment.replied", "POST", "42", actor) >> new NotificationRecordResult(1L, 1L)
        1 * notificationService.recordEvent(ownerId, "post.comment.replied", "POST", "42", actor) >> new NotificationRecordResult(2L, 1L)
    }

    def "a deactivated recipient is skipped, the active one is notified, with one batch lookup"() {
        given:
        def gone = UUID.randomUUID()
        def event = new ParsedPostEvent("post.comment.replied", ParsedPostEvent.Mode.PLAIN, 42L, actor, [gone, ownerId])

        when:
        processor.process("m1", event)

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds(_) >> ([ownerId] as Set)
        0 * notificationService.recordEvent(gone, *_)
        1 * notificationService.recordEvent(ownerId, "post.comment.replied", "POST", "42", actor) >> new NotificationRecordResult(2L, 1L)
        1 * eventPublisher.publishEvent(_)
    }

    def "an already-processed message does nothing"() {
        when:
        processor.process("m1", new ParsedPostEvent("post.like.created", ParsedPostEvent.Mode.LIKE, 42L, actor, [ownerId]))

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 0
        0 * notificationService._
        0 * userService._
        0 * eventPublisher._
    }

    def "an event whose only recipient is the actor does nothing"() {
        when:
        processor.process("m1", new ParsedPostEvent("post.like.created", ParsedPostEvent.Mode.LIKE, 42L, actor, [actor]))

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        0 * notificationService._
        0 * userService._
        0 * eventPublisher._
    }
}
