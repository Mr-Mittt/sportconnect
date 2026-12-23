package com.sportconnect.session.job;

import com.sportconnect.session.reminder.SessionReminderPruner;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * SESSION-110: the daily clean-up of lapsed session reminders, at 00:10 Vietnam time ({@code app.session.reminder.prune-cron},
 * {@code "-"} switches it off, the test profile does; {@code app.session.reminder.zone} is the zone). Deletes the reminders dated
 * before today, so at 00:10 on 20/1 those of 19/1 go. A failure is logged and the next day's run retries. Listed in
 * {@code documentation/md/BACKGROUND_JOBS.md}.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionReminderPruneJob {

    private final SessionReminderPruner pruner;

    @Scheduled(cron = "${app.session.reminder.prune-cron:0 10 0 * * *}", zone = "${app.session.reminder.zone:Asia/Ho_Chi_Minh}")
    public void prune() {
        try {
            pruner.prune();
        } catch (RuntimeException e) {
            log.warn("Pruning lapsed session reminders failed; the next daily run retries it", e);
        }
    }
}
