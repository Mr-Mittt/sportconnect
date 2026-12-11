package com.sportconnect.notification.consumer

import com.sportconnect.group.api.event.GroupFundTaskEvent
import com.sportconnect.notification.api.dto.NotificationRecordResult
import com.sportconnect.notification.api.service.NotificationService
import com.sportconnect.notification.push.NotificationLiveUpdateEvent
import com.sportconnect.notification.repository.ProcessedMessageRepository
import com.sportconnect.user.api.service.UserService
import org.springframework.context.ApplicationEventPublisher
import spock.lang.Specification
import spock.lang.Subject

/** B31: the transactional half of the group.fund.task.* consumer, every collaborator mocked. */
class GroupEventProcessorSpec extends Specification {

    ProcessedMessageRepository processedMessageRepository = Mock()
    NotificationService notificationService = Mock()
    UserService userService = Mock()
    ApplicationEventPublisher eventPublisher = Mock()

    @Subject
    GroupEventProcessor processor = new GroupEventProcessor(processedMessageRepository, notificationService, userService, eventPublisher)

    UUID actor = UUID.randomUUID()
    UUID recipient = UUID.randomUUID()

    private GroupFundTaskEvent event(UUID to = recipient, UUID by = actor) {
        GroupFundTaskEvent.builder().groupId(7L).taskId(3L).actorId(by).recipientUserId(to).kind("IN").amount(500L).build()
    }

    def "an event records one notification typed by the routing key on GROUP + the group id and pings the recipient"() {
        when:
        processor.process("m1", "group.fund.task.done", event())

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds([recipient]) >> ([recipient] as Set)
        1 * notificationService.recordEvent(recipient, "group.fund.task.done", "GROUP", "7", actor) >> new NotificationRecordResult(9L, 4L)
        1 * eventPublisher.publishEvent({ NotificationLiveUpdateEvent e -> e.recipientUserId() == recipient && e.notificationId() == 9L && e.unreadCount() == 4L })
    }

    def "a redelivered message id is skipped before anything else"() {
        when:
        processor.process("m1", "group.fund.task.done", event())

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 0
        0 * userService._
        0 * notificationService._
        0 * eventPublisher._
    }

    def "a deactivated recipient is not notified"() {
        when:
        processor.process("m1", "group.fund.task.reminded", event())

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        1 * userService.getActiveUserIds([recipient]) >> ([] as Set)
        0 * notificationService._
        0 * eventPublisher._
    }

    def "an event whose recipient is its own actor is dropped without any lookup"() {
        when:
        processor.process("m1", "group.fund.task.cancelled", event(actor, actor))

        then:
        1 * processedMessageRepository.insertIfAbsent("m1") >> 1
        0 * userService._
        0 * notificationService._
    }
}
