package com.sportconnect.session.stats;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * SESSION-105: makes a group's {@link GroupStatsReset} row in a small transaction of its own, so the row exists before anything locks it (the
 * same shape as {@code SeasonLockRows}). A duplicate-key error from a concurrent creator is the caller's to absorb.
 */
@Component
@RequiredArgsConstructor
public class GroupStatsResetRows {

    private final GroupStatsResetRepository repository;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void ensure(Long groupId) {
        if (!repository.existsById(groupId)) {
            repository.saveAndFlush(new GroupStatsReset(groupId));
        }
    }
}
