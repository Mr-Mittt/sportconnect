package com.sportconnect.session.reminder;

import com.sportconnect.session.api.event.SessionReminderMatchedEvent;
import com.sportconnect.session.entity.SessionOutboxEvent;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.service.SessionOutboxWriter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

/**
 * SESSION-111 — writes one chunk of {@code session.reminder.matched} outbox rows in its own short transaction (a separate bean so
 * the proxy applies), so a chunk is all or nothing and a failure in a later chunk never undoes an earlier one.
 */
@Component
@RequiredArgsConstructor
public class SessionReminderMatchWriter {

    static final String EVENT_TYPE = "session.reminder.matched";

    private final SessionOutboxWriter outboxWriter;
    private final SessionOutboxEventRepository outboxRepository;

    /** One outbox row per recipient, saved with a single {@code saveAll}. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void write(Long sessionId, UUID hostId, List<UUID> recipients) {
        List<SessionOutboxEvent> rows = recipients.stream()
                .map(recipient -> outboxWriter.build(EVENT_TYPE, SessionReminderMatchedEvent.builder()
                        .sessionId(sessionId).actorId(hostId).recipientUserId(recipient).build()))
                .toList();
        outboxRepository.saveAll(rows);
    }
}
