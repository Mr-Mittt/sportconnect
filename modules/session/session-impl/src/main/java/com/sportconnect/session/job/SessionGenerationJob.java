package com.sportconnect.session.job;

import com.sportconnect.session.service.SessionGenerationService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * SESSION-95: a session is started within about a minute of its start time (people watch for it), and closed or
 * auto-cancelled within about five. Each schedule is a property with that default; {@code "-"} switches one off (the test
 * profile does, so a tick cannot change a test's rows). No distributed lock — fine for the current
 * single-instance deployment.
 *
 * <p><b>SESSION-GROUP-5:</b> no job generates sessions. Regular group sessions are generated from a queue
 * ({@code GroupSessionGenerationPlanner}, {@code GroupSessionGenerationRunner}) fed by the startup recovery, by a regular
 * session ending ({@code SessionGenerationService.closePastSessions}, {@code cancelSession}) and by a configuration change;
 * its duplicate guard is the unique {@code (recurrence_id, occurrence_date)} index on {@code sessions}. (SESSION-38's
 * event-driven single-rule generation, and SESSION-2's hourly sweep before it, are gone.)
 */
@Component
@RequiredArgsConstructor
public class SessionGenerationJob {

    private final SessionGenerationService sessionGenerationService;

    @Scheduled(cron = "${app.session.lifecycle.start-cron:0 * * * * *}") // every minute
    public void startOngoingSessions() {
        sessionGenerationService.startOngoingSessions();
    }

    @Scheduled(cron = "${app.session.lifecycle.close-cron:0 */5 * * * *}") // every 5 minutes
    public void closePastSessions() {
        sessionGenerationService.closePastSessions();
    }

    @Scheduled(cron = "${app.session.lifecycle.cancel-cron:0 */5 * * * *}") // every 5 minutes
    public void cancelUnpreparedSessions() {
        sessionGenerationService.cancelUnpreparedSessions();
    }
}
