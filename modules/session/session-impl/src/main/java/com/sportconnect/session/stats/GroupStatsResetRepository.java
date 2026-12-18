package com.sportconnect.session.stats;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** SESSION-105. */
public interface GroupStatsResetRepository extends JpaRepository<GroupStatsReset, Long> {

    /**
     * The row under a shared lock ({@code FOR SHARE} on PostgreSQL), held to the end of the transaction: the statistics engine reads the reset
     * state this way while it counts a group session, so a request that flips the state to {@code PENDING} waits for the counts in flight and
     * every count after it sees {@code PENDING}. Several counts share the lock, so they do not wait for each other.
     */
    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("SELECT r FROM GroupStatsReset r WHERE r.groupId = :groupId")
    Optional<GroupStatsReset> findForShare(@Param("groupId") Long groupId);

    /** The row under a write lock, for the recount's own state changes. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM GroupStatsReset r WHERE r.groupId = :groupId")
    Optional<GroupStatsReset> findForUpdate(@Param("groupId") Long groupId);

    /** The groups whose recount is due: {@code PENDING} or {@code FAILED} with its time come (a lease that ran out too), oldest first. */
    @Query("SELECT r.groupId FROM GroupStatsReset r WHERE r.state <> com.sportconnect.session.stats.GroupStatsReset$State.READY "
            + "AND r.nextAttemptAt <= :now ORDER BY r.nextAttemptAt ASC, r.groupId ASC")
    List<Long> findDueGroupIds(@Param("now") Instant now, Pageable page);
}
