package com.sportconnect.group.job;

import com.sportconnect.common.outbox.OutboxEventStatus;
import com.sportconnect.common.outbox.OutboxRelay;
import com.sportconnect.group.entity.GroupOutboxEvent;
import com.sportconnect.group.repository.GroupOutboxEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Drains {@code group_outbox_events} and publishes to {@code sportconnect.events} (B31), the same shape as {@code PostOutboxRelayJob}:
 * a {@code @Scheduled} job that builds its own {@link OutboxRelay} per tick (C3), every 10 s, the 50 oldest pending rows. A failed
 * publish leaves the row {@code PENDING} for the next tick (no cap, C14). Two instances can publish one row twice; the consumer's
 * {@code processed_messages} marker (message id {@code routingKey:rowId}) makes the second a no-op.
 *
 * <p>The exchange bean is declared in session-impl's {@code SessionOutboxRabbitConfig}; this module only needs the name. Switched off in
 * tests ({@code app.outbox.relay.enabled=false}) like the other relays. Listed in {@code documentation/md/BACKGROUND_JOBS.md}.
 */
@ConditionalOnProperty(name = "app.outbox.relay.enabled", havingValue = "true", matchIfMissing = true)
@Component
@RequiredArgsConstructor
public class GroupOutboxRelayJob {

    public static final String SPORTCONNECT_EVENTS_EXCHANGE = "sportconnect.events";

    private final GroupOutboxEventRepository groupOutboxEventRepository;
    private final RabbitTemplate rabbitTemplate;

    @Scheduled(fixedDelay = 10000)
    public void drain() {
        new OutboxRelay<>(
                rabbitTemplate,
                SPORTCONNECT_EVENTS_EXCHANGE,
                () -> groupOutboxEventRepository.findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus.PENDING),
                GroupOutboxEvent::getEventType,
                groupOutboxEventRepository::save
        ).drain();
    }
}
