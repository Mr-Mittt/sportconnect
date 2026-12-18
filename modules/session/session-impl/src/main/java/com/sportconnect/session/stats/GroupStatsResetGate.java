package com.sportconnect.session.stats;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;

import java.time.Instant;

/**
 * SESSION-105: what the statistics engine asks about a group's leaderboard reset before it counts a group session.
 *
 * <p>The row is made first in a transaction of its own (a duplicate-key error from a concurrent creator is absorbed), then read under a
 * <b>shared lock held to the end of the counting transaction</b>. The reset request flips the state with a compare-and-set that needs the row
 * exclusively, so it waits for the counts in flight, and every count that starts after it reads the new state: a session is never counted while
 * a recount is rewriting the members' {@code current_stats}. Counts share the lock, so they do not wait for each other.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GroupStatsResetGate {

    /** What a count needs: whether it may count, and the date its {@code current} node starts from ({@code null}: no reset). */
    public record Reading(GroupStatsReset.State state, Instant appliedAt) {
        public boolean mayCount() {
            return state == GroupStatsReset.State.READY;
        }
    }

    private final GroupStatsResetRepository repository;
    private final GroupStatsResetRows rows;

    /** Must run inside the counting transaction: the share lock lasts as long as it does. */
    public Reading lockForCounting(Long groupId) {
        try {
            rows.ensure(groupId);
        } catch (DataIntegrityViolationException e) {
            log.info("Group reset row race absorbed: group {}", groupId);
        }
        GroupStatsReset row = repository.findForShare(groupId).orElseThrow();
        return new Reading(row.getState(), row.getAppliedAt());
    }
}
