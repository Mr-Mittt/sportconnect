package com.sportconnect.session.stats;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.List;

/**
 * SESSION-105: finds the groups whose leaderboard-reset recount is due ({@code PENDING}, or {@code FAILED} past its wait) and runs each one.
 * Several instances may call it: the recount takes a lease on the group's reset row, so only one runs a group.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GroupStatsResetRunner {

    private static final int PER_PASS = 20;

    private final GroupStatsResetRepository repository;
    private final GroupStatsResetRecount recount;

    private Clock clock = Clock.systemUTC();

    /** Replaceable in tests; not a constructor dependency. */
    void setClock(Clock clock) {
        this.clock = clock;
    }

    /** @return how many recounts this call finished */
    public int processDue() {
        int finished = 0;
        List<Long> due = repository.findDueGroupIds(clock.instant(), PageRequest.of(0, PER_PASS));
        for (Long groupId : due) {
            if (recount.run(groupId)) {
                finished++;
            }
        }
        return finished;
    }
}
