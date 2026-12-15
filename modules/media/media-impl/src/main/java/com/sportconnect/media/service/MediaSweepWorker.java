package com.sportconnect.media.service;

import com.sportconnect.media.config.MediaProperties;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * The thread the media sweep runs on (MEDIA-1): one per instance, a queue of one with a discard policy, so the sweep never runs on
 * the scheduler thread that every other {@code @Scheduled} job shares, and a nudge while a run is queued is dropped (the queued run
 * will see everything due). With {@code app.media.sweep.async=false} (the test profile) {@link #nudge()} runs on the calling thread.
 * Deliberately not an {@code Executor} bean: that would switch off Spring Boot's own task executor, which the email sender uses.
 */
@Slf4j
@Component
public class MediaSweepWorker {

    private final MediaSweepRunner runner;
    private final ThreadPoolExecutor executor;

    public MediaSweepWorker(MediaSweepRunner runner, MediaProperties properties) {
        this.runner = runner;
        this.executor = properties.getSweep().isAsync()
                ? new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1),
                        task -> {
                            Thread thread = new Thread(task, "media-sweep");
                            thread.setDaemon(true);
                            return thread;
                        },
                        (task, pool) -> log.debug("Media sweep nudge coalesced: a run is already queued"))
                : null;
    }

    /** Asks for a run and returns at once (unless synchronous). Never throws. */
    public void nudge() {
        if (executor == null) {
            run();
            return;
        }
        executor.execute(this::run);
    }

    private void run() {
        try {
            runner.runOnce();
        } catch (Exception e) {
            log.error("Media sweep run failed", e);
        }
    }

    @PreDestroy
    public void shutdown() throws InterruptedException {
        if (executor != null) {
            executor.shutdown();
            if (!executor.awaitTermination(30, TimeUnit.SECONDS)) {
                log.warn("Media sweep did not finish within 30 seconds of shutdown");
            }
        }
    }
}
