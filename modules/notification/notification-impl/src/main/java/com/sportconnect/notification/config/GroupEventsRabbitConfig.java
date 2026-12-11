package com.sportconnect.notification.config;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Declares the durable queue and binding for the {@code group.fund.task.*} half of the notification module's event intake (B31, producer:
 * group-impl's group outbox), next to {@link PostEventsRabbitConfig}. B21 widens the pattern when the join request and invitation events
 * arrive.
 *
 * <p>The exchange itself is a real {@code @Bean} only in {@code session-impl}'s {@code SessionOutboxRabbitConfig}; the plain
 * {@link TopicExchange} below only builds this queue's {@link Binding}.
 */
@Configuration
public class GroupEventsRabbitConfig {

    public static final String SPORTCONNECT_EVENTS_EXCHANGE = "sportconnect.events";
    public static final String GROUP_EVENTS_QUEUE = "notification.events.group";
    private static final String GROUP_FUND_ROUTING_PATTERN = "group.fund.task.*";

    @Bean
    public Queue groupEventsQueue() {
        return new Queue(GROUP_EVENTS_QUEUE, true);
    }

    @Bean
    public Binding groupEventsBinding(Queue groupEventsQueue) {
        TopicExchange sportconnectEventsExchange = new TopicExchange(SPORTCONNECT_EVENTS_EXCHANGE, true, false);
        return BindingBuilder.bind(groupEventsQueue).to(sportconnectEventsExchange).with(GROUP_FUND_ROUTING_PATTERN);
    }
}
