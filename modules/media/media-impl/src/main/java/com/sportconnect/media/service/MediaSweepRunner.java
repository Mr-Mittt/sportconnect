package com.sportconnect.media.service;

import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.config.MediaProperties;
import com.sportconnect.media.repository.MediaRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * One run of the sweep (MEDIA-1): list the rows that are due (at most one batch), handle each in its own transaction, then purge old
 * finished rows. The four rules: {@code PENDING} not confirmed within the pending TTL, {@code READY} not attached within the ready TTL,
 * every {@code RELEASED}, and {@code DELETED} rows past the retention.
 */
@Slf4j
@Component
public class MediaSweepRunner {

    private final MediaRepository repository;
    private final MediaSweepStep step;
    private final MediaProperties properties;
    private final TransactionTemplate transactions;
    private Clock clock = Clock.systemUTC();

    public MediaSweepRunner(MediaRepository repository, MediaSweepStep step, MediaProperties properties,
                            PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.step = step;
        this.properties = properties;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    /** @return how many rows were deleted or counted as failed in this run (purged rows are not counted) */
    public int runOnce() {
        MediaProperties.Sweep sweep = properties.getSweep();
        Instant now = clock.instant();
        List<UUID> due = repository.findSweepCandidateIds(MediaStatus.PENDING, now.minus(sweep.getPendingTtl()), MediaStatus.READY,
                now.minus(sweep.getReadyTtl()), MediaStatus.RELEASED, now.minus(sweep.getCleanupGrace()), sweep.getMaxAttempts(),
                PageRequest.of(0, sweep.getBatchSize()));
        int handled = 0;
        for (UUID id : due) {
            try {
                if (step.sweepOne(id)) {
                    handled++;
                }
            } catch (RuntimeException e) {
                log.error("Media sweep: row {} could not be handled, the next run retries it", id, e);
            }
        }
        Integer purged = transactions.execute(status ->
                repository.purgeDeletedBefore(now.minus(sweep.getPurgeAfter()), sweep.getPurgeBatch()));
        if (handled > 0 || (purged != null && purged > 0)) {
            log.info("Media sweep: {} row(s) handled, {} old row(s) purged", handled, purged == null ? 0 : purged);
        }
        return handled;
    }
}
