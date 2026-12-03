package com.sportconnect.user.job;

import com.sportconnect.common.outbox.OutboxEventStatus;
import com.sportconnect.common.outbox.OutboxRelay;
import com.sportconnect.user.config.UserOutboxRabbitConfig;
import com.sportconnect.user.entity.UserOutboxEvent;
import com.sportconnect.user.repository.UserOutboxEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Drains {@code user_outbox_events} and publishes to {@code sportconnect.events} (U13), same shape
 * as {@code session-impl}'s {@code SessionOutboxRelayJob} — a {@code @Scheduled} job owning its own
 * {@link OutboxRelay} instance per tick, not a shared cross-domain bean (see C3,
 * {@code modules/common/docs/BACKLOG_MVP.md}). 10s cadence: friend-request notification latency is
 * user-visible, so it matches the session relay rather than the slower housekeeping jobs.
 *
 * <p>Switched off in tests ({@code app.outbox.relay.enabled=false}): a tick that lands between one test's cleanup and the next
 * step re-inserts a row the cleanup deleted (the relay saves the copy it loaded, which is a merge), so a later test counts a ghost event.
 * No test needs it: the RabbitMQ ITs publish straight to the exchange. Listed in {@code documentation/md/BACKGROUND_JOBS.md}.
 */
@ConditionalOnProperty(name = "app.outbox.relay.enabled", havingValue = "true", matchIfMissing = true)
@Component
@RequiredArgsConstructor
public class UserOutboxRelayJob {

    private final UserOutboxEventRepository userOutboxEventRepository;
    private final RabbitTemplate rabbitTemplate;

    @Scheduled(fixedDelay = 10000)
    public void drain() {
        new OutboxRelay<>(
                rabbitTemplate,
                UserOutboxRabbitConfig.SPORTCONNECT_EVENTS_EXCHANGE,
                () -> userOutboxEventRepository.findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus.PENDING),
                UserOutboxEvent::getEventType,
                userOutboxEventRepository::save
        ).drain();
    }
}
