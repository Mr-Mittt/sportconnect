package com.sportconnect.session.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * SESSION-100 — makes the announcement post of a scheduled public session <b>after</b> the session's transaction has committed,
 * on another thread ({@code @Async}, Spring Boot's {@code applicationTaskExecutor}), so creating the post can never slow, fail or
 * roll back the session. Everything is caught and logged: there is no retry and no outbox (owner, 2026-12-09: a lost
 * announcement is accepted; a crash between the commit and this handler loses it, a failure here leaves one warn line with the
 * session id). {@code fallbackExecution}: also runs when the publisher had no transaction.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionAnnouncementListener {

    private final SessionAnnouncer announcer;

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onScheduled(SessionAnnouncementRequested event) {
        try {
            announcer.announce(event.sessionId());
        } catch (Exception e) {
            log.warn("Announcing session {} failed; the session is unaffected and nothing retries it", event.sessionId(), e);
        }
    }
}
