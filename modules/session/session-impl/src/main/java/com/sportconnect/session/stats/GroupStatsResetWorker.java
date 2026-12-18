package com.sportconnect.session.stats;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * SESSION-105: the asynchronous runner of the leaderboard-reset recount: <b>one worker thread per instance</b> ({@code group-stats-reset}), so
 * neither the request thread nor the shared scheduler thread ever recounts. A request nudges it after its commit; a 60-second tick
 * ({@link com.sportconnect.session.job.GroupStatsResetJob}) is the retry's clock. The executor has one thread and a queue of one with a discard
 * policy (nudges coalesce, safe because the runner takes everything that is due). {@code app.stats.reset.async=false} runs on the calling thread;
 * {@code app.stats.reset.enabled=false} (the test profile) makes a nudge do nothing. Deliberately not an {@code Executor} bean, like {@code SessionStatsWorker}.
 */
@Slf4j
@Component
public class GroupStatsResetWorker {

    private final GroupStatsResetRunner runner;
    private final ThreadPoolExecutor executor;
    private final boolean enabled;

    public GroupStatsResetWorker(GroupStatsResetRunner runner, @Value("${app.stats.reset.async:true}") boolean async,
                                 @Value("${app.stats.reset.enabled:true}") boolean enabled) {
        this.runner = runner;
        this.enabled = enabled;
        this.executor = async
                ? new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1),
                        task -> {
                            Thread thread = new Thread(task, "group-stats-reset");
                            thread.setDaemon(true);
                            return thread;
                        },
                        (task, pool) -> log.debug("Leaderboard reset nudge coalesced: a pass is already running and one is queued"))
                : null;
    }

    /** Asks the worker to recount what is due; returns at once (unless synchronous). Never throws. */
    public void nudge() {
        if (!enabled) {
            return;          // the test profile: the ITs call the runner themselves
        }
        if (executor == null) {
            drain();
            return;
        }
        executor.execute(this::drain);
    }

    private void drain() {
        try {
            int finished = runner.processDue();
            if (finished > 0) {
                log.info("Leaderboard reset: {} group(s) recounted", finished);
            }
        } catch (Exception e) {
            log.error("Leaderboard reset pass failed", e);
        }
    }

    @PreDestroy
    public void shutdown() throws InterruptedException {
        if (executor != null) {
            executor.shutdown();
            if (!executor.awaitTermination(30, TimeUnit.SECONDS)) {
                log.warn("Leaderboard reset worker did not finish within 30 seconds of shutdown");
            }
        }
    }
}
