package com.sportconnect.notification.consumer

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.group.api.event.GroupFundEventTypes
import com.sportconnect.group.api.event.GroupFundTaskEvent
import org.springframework.amqp.core.Message
import org.springframework.amqp.core.MessageProperties
import spock.lang.Specification
import spock.lang.Subject
import spock.lang.Unroll

/** B31: parsing and dropping rules of the group.fund.task.* consumer. */
class GroupEventsConsumerSpec extends Specification {

    ObjectMapper objectMapper = new ObjectMapper()
    GroupEventProcessor processor = Mock()

    @Subject
    GroupEventsConsumer consumer = new GroupEventsConsumer(objectMapper, processor)

    UUID actor = UUID.randomUUID()
    UUID recipient = UUID.randomUUID()

    private Message msg(String key, String body) {
        def props = new MessageProperties()
        props.receivedRoutingKey = key
        props.messageId = "mid-1"
        new Message(body.bytes, props)
    }

    private String json(Map extra = [:]) {
        objectMapper.writeValueAsString([groupId: 7, taskId: 3, actorId: actor, recipientUserId: recipient, kind: "IN", amount: 500] + extra)
    }

    @Unroll
    def "#key is handed to the processor with the routing key and the parsed payload"() {
        when:
        consumer.onGroupEvent(msg(key, json()))

        then:
        1 * processor.process("mid-1", key, { GroupFundTaskEvent e -> e.groupId == 7L && e.recipientUserId == recipient && e.actorId == actor })

        where:
        key << [GroupFundEventTypes.TASK_ASSIGNED, GroupFundEventTypes.TASK_DONE, GroupFundEventTypes.TASK_DECLINED,
                GroupFundEventTypes.TASK_VERIFIED, GroupFundEventTypes.TASK_REJECTED, GroupFundEventTypes.TASK_CANCELLED,
                GroupFundEventTypes.TASK_REMINDED, GroupFundEventTypes.TASK_EDITED, GroupFundEventTypes.TASK_TRANSFERRED]
    }

    def "an unknown routing key, broken JSON or a payload without group or recipient is dropped, never requeued"() {
        when:
        consumer.onGroupEvent(msg(key, body))

        then:
        noExceptionThrown()
        0 * processor._

        where:
        key                          | body
        "group.fund.task.unheard"    | '{"groupId":7,"recipientUserId":"' + UUID.randomUUID() + '"}'
        "group.fund.task.done"       | "not json"
        "group.fund.task.done"       | '{"taskId":3}'
    }

    def "a processor failure propagates so RabbitMQ requeues the message"() {
        given:
        processor.process(*_) >> { throw new IllegalStateException("db down") }

        when:
        consumer.onGroupEvent(msg("group.fund.task.done", json()))

        then:
        thrown(IllegalStateException)
    }
}
