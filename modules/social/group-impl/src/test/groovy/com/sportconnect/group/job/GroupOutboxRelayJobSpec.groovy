package com.sportconnect.group.job

import com.sportconnect.common.outbox.OutboxEventStatus
import com.sportconnect.group.entity.GroupOutboxEvent
import com.sportconnect.group.repository.GroupOutboxEventRepository
import org.springframework.amqp.AmqpException
import org.springframework.amqp.rabbit.core.RabbitOperations
import org.springframework.amqp.rabbit.core.RabbitTemplate
import spock.lang.Specification
import spock.lang.Subject

/** B31: the group relay takes the pending rows, and a broker that fails leaves the row PENDING for the next tick. */
class GroupOutboxRelayJobSpec extends Specification {

    GroupOutboxEventRepository repository = Mock()
    RabbitTemplate rabbitTemplate = Mock(RabbitTemplate)

    @Subject
    GroupOutboxRelayJob job = new GroupOutboxRelayJob(repository, rabbitTemplate)

    private static GroupOutboxEvent pending() {
        def e = new GroupOutboxEvent()
        e.id = 5L
        e.eventType = "group.fund.task.done"
        e.payload = '{"groupId":7}'
        e
    }

    def "a failing broker leaves the row PENDING, counts the attempt, and the next tick retries it"() {
        given:
        def event = pending()

        when: "the broker is down"
        job.drain()

        then:
        1 * repository.findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus.PENDING) >> [event]
        1 * rabbitTemplate.invoke(_ as RabbitOperations.OperationsCallback) >> { throw new AmqpException("broker down") }
        1 * repository.save(event)
        event.status == OutboxEventStatus.PENDING
        event.attemptCount == 1
        event.sentAt == null

        when: "the next tick, broker back"
        job.drain()

        then:
        1 * repository.findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus.PENDING) >> [event]
        1 * rabbitTemplate.invoke(_ as RabbitOperations.OperationsCallback) >> { args ->
            (args[0] as RabbitOperations.OperationsCallback).doInRabbit(rabbitTemplate)
        }
        1 * rabbitTemplate.convertAndSend("sportconnect.events", "group.fund.task.done", '{"groupId":7}', _)
        1 * rabbitTemplate.waitForConfirmsOrDie(5000L)
        1 * repository.save(event)
        event.status == OutboxEventStatus.SENT
        event.attemptCount == 2
    }
}
