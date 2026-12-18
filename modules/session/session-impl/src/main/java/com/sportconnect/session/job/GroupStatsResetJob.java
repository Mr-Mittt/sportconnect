package com.sportconnect.session.job;

import com.sportconnect.session.stats.GroupStatsResetWorker;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * SESSION-105: the clock of the leaderboard-reset recount's retry. Every 60 seconds it only nudges {@link GroupStatsResetWorker}, which recounts
 * the groups whose recount is due (a failed attempt waits 1, 5, 15 and 60 minutes, then six hours); the scheduler thread, shared with every other
 * {@code @Scheduled} job, never recounts. Switched off in tests ({@code app.stats.reset.job-enabled=false}). Listed in
 * {@code documentation/md/BACKGROUND_JOBS.md}.
 */
@Component
@ConditionalOnProperty(name = "app.stats.reset.job-enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class GroupStatsResetJob {

    private final GroupStatsResetWorker worker;

    @Scheduled(fixedDelayString = "${app.stats.reset.interval-ms:60000}", initialDelayString = "${app.stats.reset.initial-delay-ms:90000}")
    public void tick() {
        worker.nudge();
    }
}
