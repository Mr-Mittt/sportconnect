package com.sportconnect.notification.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.group.api.event.GroupFundEventTypes;
import com.sportconnect.group.api.event.GroupFundTaskEvent;
import com.sportconnect.group.api.event.GroupMembershipEvent;
import com.sportconnect.group.api.event.GroupMembershipEventTypes;
import com.sportconnect.notification.config.GroupEventsRabbitConfig;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * The {@code group.*} consumer on {@code sportconnect.events}, next to {@link PostEventsConsumer}: the fund task keys (B31, payload
 * {@link GroupFundTaskEvent}) and the join request and invitation keys (B21, payload {@link GroupMembershipEvent}). Deserializes the
 * payload and hands a {@link ParsedGroupEvent} to {@link GroupEventProcessor}.
 *
 * <p>A message that cannot be parsed, has an unknown routing key or lacks a group or recipient is logged and dropped (returning
 * normally acks it): redelivery would never fix it. Any other exception from the processor propagates so RabbitMQ requeues the message.
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class GroupEventsConsumer {

    static final Set<String> MEMBERSHIP_KEYS = Set.of(
            GroupMembershipEventTypes.JOIN_REQUEST_CREATED, GroupMembershipEventTypes.JOIN_REQUEST_APPROVED,
            GroupMembershipEventTypes.JOIN_REQUEST_REJECTED, GroupMembershipEventTypes.INVITATION_CREATED,
            GroupMembershipEventTypes.INVITATION_PENDING_APPROVAL, GroupMembershipEventTypes.INVITATION_ACCEPTED,
            GroupMembershipEventTypes.INVITATION_DECLINED, GroupMembershipEventTypes.INVITATION_DECLINED_BY_OWNER);

    static final Set<String> FUND_KEYS = Set.of(
            GroupFundEventTypes.TASK_ASSIGNED, GroupFundEventTypes.TASK_DONE, GroupFundEventTypes.TASK_DECLINED,
            GroupFundEventTypes.TASK_VERIFIED, GroupFundEventTypes.TASK_REJECTED, GroupFundEventTypes.TASK_CANCELLED,
            GroupFundEventTypes.TASK_REMINDED, GroupFundEventTypes.TASK_TRANSFERRED,
            GroupFundEventTypes.TREASURER_ASSIGNED);

    private final ObjectMapper objectMapper;
    private final GroupEventProcessor groupEventProcessor;

    @RabbitListener(queues = GroupEventsRabbitConfig.GROUP_EVENTS_QUEUE)
    public void onGroupEvent(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        String messageId = message.getMessageProperties().getMessageId();
        String body = new String(message.getBody(), StandardCharsets.UTF_8);

        ParsedGroupEvent event;
        try {
            if (FUND_KEYS.contains(routingKey)) {
                GroupFundTaskEvent e = objectMapper.readValue(body, GroupFundTaskEvent.class);
                event = new ParsedGroupEvent(routingKey, e.getGroupId(), e.getActorId(), e.getRecipientUserId(), null);
            } else if (MEMBERSHIP_KEYS.contains(routingKey)) {
                GroupMembershipEvent e = objectMapper.readValue(body, GroupMembershipEvent.class);
                event = new ParsedGroupEvent(routingKey, e.getGroupId(), e.getActorId(), e.getRecipientUserId(), e.getMessage());
            } else {
                throw new IllegalArgumentException("Unrecognized routing key: " + routingKey);
            }
            if (event.groupId() == null || event.recipientId() == null) {
                throw new IllegalArgumentException("Missing groupId or recipientUserId");
            }
        } catch (Exception e) {
            log.warn("Dropping unparseable/unrecognized group event: routingKey={} messageId={}", routingKey, messageId, e);
            return;
        }

        groupEventProcessor.process(messageId, event);
    }
}
