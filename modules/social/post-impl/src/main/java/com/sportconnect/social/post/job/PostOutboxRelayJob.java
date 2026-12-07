package com.sportconnect.social.post.job;

import com.sportconnect.common.outbox.OutboxEventStatus;
import com.sportconnect.common.outbox.OutboxRelay;
import com.sportconnect.social.post.config.PostOutboxRabbitConfig;
import com.sportconnect.social.post.entity.PostOutboxEvent;
import com.sportconnect.social.post.repository.PostOutboxEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Drains {@code post_outbox_events} and publishes to {@code sportconnect.events} (B7), the same shape as {@code UserOutboxRelayJob} and
 * {@code SessionOutboxRelayJob}: a {@code @Scheduled} job that builds its own {@link OutboxRelay} per tick (see C3). A 10 s cadence
 * and 50 rows per tick, so a burst of likes drains at about 5 rows per second; the notification is not time-critical to the second.
 *
 * <p>Switched off in tests ({@code app.outbox.relay.enabled=false}) for the same reason as the other two relays: a tick between one
 * test's cleanup and the next step re-inserts a row the cleanup deleted. Listed in {@code documentation/md/BACKGROUND_JOBS.md}.
 */
@ConditionalOnProperty(name = "app.outbox.relay.enabled", havingValue = "true", matchIfMissing = true)
@Component
@RequiredArgsConstructor
public class PostOutboxRelayJob {

    private final PostOutboxEventRepository postOutboxEventRepository;
    private final RabbitTemplate rabbitTemplate;

    @Scheduled(fixedDelay = 10000)
    public void drain() {
        new OutboxRelay<>(
                rabbitTemplate,
                PostOutboxRabbitConfig.SPORTCONNECT_EVENTS_EXCHANGE,
                () -> postOutboxEventRepository.findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus.PENDING),
                PostOutboxEvent::getEventType,
                postOutboxEventRepository::save
        ).drain();
    }
}
