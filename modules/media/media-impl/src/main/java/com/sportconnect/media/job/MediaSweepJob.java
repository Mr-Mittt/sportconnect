package com.sportconnect.media.job;

import com.sportconnect.media.service.MediaSweepWorker;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The media sweep's clock (MEDIA-1): every {@code app.media.sweep.interval} (default one hour) it only nudges {@link MediaSweepWorker},
 * so the scheduler thread shared with the other jobs never does the deleting. The interval is also the retry clock of a failed
 * delete. Off in tests ({@code app.media.sweep.enabled=false}).
 */
@Component
@ConditionalOnProperty(name = "app.media.sweep.enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class MediaSweepJob {

    private final MediaSweepWorker worker;

    @Scheduled(fixedDelayString = "${app.media.sweep.interval:PT1H}", initialDelayString = "${app.media.sweep.initial-delay:PT5M}")
    public void sweep() {
        worker.nudge();
    }
}
