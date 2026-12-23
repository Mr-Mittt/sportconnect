package com.sportconnect.session.reminder;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * SESSION-111 — matches a newly scheduled session against the players' reminders <b>after</b> the session's transaction has
 * committed, on another thread ({@code @Async}, Spring Boot's {@code applicationTaskExecutor}, the same pool as SESSION-100's
 * announcement), so matching can never slow, fail or roll back the session. Everything is caught and logged: there is no retry and
 * no outbox for the trigger (a crash between the commit and this handler loses the notifications; a failure in one chunk loses the
 * later chunks, the earlier ones are already written). {@code fallbackExecution}: also runs when the publisher had no transaction.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionReminderMatchListener {

    private final SessionReminderMatcher matcher;

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onScheduled(SessionReminderMatchRequested event) {
        try {
            matcher.match(event.sessionId());
        } catch (Exception e) {
            log.warn("Matching reminders for session {} failed; the session is unaffected and nothing retries it", event.sessionId(), e);
        }
    }
}
