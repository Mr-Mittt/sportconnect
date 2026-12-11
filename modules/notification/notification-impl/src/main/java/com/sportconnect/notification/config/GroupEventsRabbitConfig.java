package com.sportconnect.notification.config;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Declares the durable queue and its bindings for the group half of the notification module's event intake (producer: group-impl's group
 * outbox), next to {@link PostEventsRabbitConfig}: {@code group.fund.task.*} (B31), {@code group.join_request.*} and
 * {@code group.invitation.*} (B21), one queue, one binding each.
 *
 * <p>The exchange itself is a real {@code @Bean} only in {@code session-impl}'s {@code SessionOutboxRabbitConfig}; the plain
 * {@link TopicExchange} below only builds this queue's {@link Binding}.
 */
@Configuration
public class GroupEventsRabbitConfig {

    public static final String SPORTCONNECT_EVENTS_EXCHANGE = "sportconnect.events";
    public static final String GROUP_EVENTS_QUEUE = "notification.events.group";
    private static final String GROUP_FUND_ROUTING_PATTERN = "group.fund.task.*";
    private static final String GROUP_FUND_TREASURER_ROUTING_PATTERN = "group.fund.treasurer.*";
    private static final String GROUP_JOIN_REQUEST_ROUTING_PATTERN = "group.join_request.*";
    private static final String GROUP_INVITATION_ROUTING_PATTERN = "group.invitation.*";

    @Bean
    public Queue groupEventsQueue() {
        return new Queue(GROUP_EVENTS_QUEUE, true);
    }

    @Bean
    public Binding groupEventsBinding(Queue groupEventsQueue) {
        return bind(groupEventsQueue, GROUP_FUND_ROUTING_PATTERN);
    }

    @Bean
    public Binding groupFundTreasurerEventsBinding(Queue groupEventsQueue) {
        return bind(groupEventsQueue, GROUP_FUND_TREASURER_ROUTING_PATTERN);
    }

    @Bean
    public Binding groupJoinRequestEventsBinding(Queue groupEventsQueue) {
        return bind(groupEventsQueue, GROUP_JOIN_REQUEST_ROUTING_PATTERN);
    }

    @Bean
    public Binding groupInvitationEventsBinding(Queue groupEventsQueue) {
        return bind(groupEventsQueue, GROUP_INVITATION_ROUTING_PATTERN);
    }

    private static Binding bind(Queue queue, String pattern) {
        TopicExchange sportconnectEventsExchange = new TopicExchange(SPORTCONNECT_EVENTS_EXCHANGE, true, false);
        return BindingBuilder.bind(queue).to(sportconnectEventsExchange).with(pattern);
    }
}
