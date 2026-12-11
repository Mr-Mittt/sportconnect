package com.sportconnect.notification.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.group.api.event.GroupFundEventTypes;
import com.sportconnect.group.api.event.GroupFundTaskEvent;
import com.sportconnect.notification.config.GroupEventsRabbitConfig;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * B31's {@code group.fund.task.*} consumer on {@code sportconnect.events}, next to {@link PostEventsConsumer}. Deserializes the payload
 * and hands it to {@link GroupEventProcessor}.
 *
 * <p>A message that cannot be parsed, has an unknown routing key or lacks a group or recipient is logged and dropped (returning
 * normally acks it): redelivery would never fix it. Any other exception from the processor propagates so RabbitMQ requeues the message.
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class GroupEventsConsumer {

    static final Set<String> KNOWN_KEYS = Set.of(
            GroupFundEventTypes.TASK_ASSIGNED, GroupFundEventTypes.TASK_DONE, GroupFundEventTypes.TASK_DECLINED,
            GroupFundEventTypes.TASK_VERIFIED, GroupFundEventTypes.TASK_REJECTED, GroupFundEventTypes.TASK_CANCELLED,
            GroupFundEventTypes.TASK_REMINDED, GroupFundEventTypes.TASK_EDITED, GroupFundEventTypes.TASK_TRANSFERRED);

    private final ObjectMapper objectMapper;
    private final GroupEventProcessor groupEventProcessor;

    @RabbitListener(queues = GroupEventsRabbitConfig.GROUP_EVENTS_QUEUE)
    public void onGroupEvent(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        String messageId = message.getMessageProperties().getMessageId();
        String body = new String(message.getBody(), StandardCharsets.UTF_8);

        GroupFundTaskEvent event;
        try {
            if (!KNOWN_KEYS.contains(routingKey)) {
                throw new IllegalArgumentException("Unrecognized routing key: " + routingKey);
            }
            event = objectMapper.readValue(body, GroupFundTaskEvent.class);
            if (event.getGroupId() == null || event.getRecipientUserId() == null) {
                throw new IllegalArgumentException("Missing groupId or recipientUserId");
            }
        } catch (Exception e) {
            log.warn("Dropping unparseable/unrecognized group event: routingKey={} messageId={}", routingKey, messageId, e);
            return;
        }

        groupEventProcessor.process(messageId, routingKey, event);
    }
}
