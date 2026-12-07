package com.sportconnect.notification.config;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Declares the durable queue and binding for the {@code post.*} half of the notification module's event intake (NTF-9, producer: post-impl
 * B7), next to {@link SessionEventsRabbitConfig} and {@link UserEventsRabbitConfig}.
 *
 * <p>The exchange itself is a real {@code @Bean} only in {@code session-impl}'s {@code SessionOutboxRabbitConfig}; a second bean of the same
 * name in the merged {@code server} context would fail with {@code BeanDefinitionOverrideException}. The plain {@link TopicExchange} below
 * only builds this queue's {@link Binding}.
 */
@Configuration
public class PostEventsRabbitConfig {

    public static final String SPORTCONNECT_EVENTS_EXCHANGE = "sportconnect.events";
    public static final String POST_EVENTS_QUEUE = "notification.events.post";
    private static final String POST_ROUTING_PATTERN = "post.*.*";

    @Bean
    public Queue postEventsQueue() {
        return new Queue(POST_EVENTS_QUEUE, true);
    }

    @Bean
    public Binding postEventsBinding(Queue postEventsQueue) {
        TopicExchange sportconnectEventsExchange = new TopicExchange(SPORTCONNECT_EVENTS_EXCHANGE, true, false);
        return BindingBuilder.bind(postEventsQueue).to(sportconnectEventsExchange).with(POST_ROUTING_PATTERN);
    }
}
