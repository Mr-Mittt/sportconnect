package com.sportconnect.social.post.config;

/**
 * Holds the name of the {@code sportconnect.events} topic exchange that {@code PostOutboxRelayJob} publishes to (B7).
 *
 * <p><b>Deliberately declares no {@code @Bean}</b>, same as {@code UserOutboxRabbitConfig}: the exchange is already a real bean in
 * {@code session-impl}'s {@code SessionOutboxRabbitConfig}, and a second bean of the same name in the merged {@code server} context
 * would fail with {@code BeanDefinitionOverrideException}. This module only needs the name to publish.
 */
public final class PostOutboxRabbitConfig {

    public static final String SPORTCONNECT_EVENTS_EXCHANGE = "sportconnect.events";

    private PostOutboxRabbitConfig() {
    }
}
