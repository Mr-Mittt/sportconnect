package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupFund;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;

@Repository
public interface GroupFundRepository extends JpaRepository<GroupFund, Long> {

    Optional<GroupFund> findByGroupId(Long groupId);

    /** True while the group's fund exists and is switched on (one existence query). */
    boolean existsByGroupIdAndEnabledTrue(Long groupId);

    /**
     * B30: the stored balance moves by {@code :delta} in ONE atomic SQL update (never read-modify-write in Java), only while the fund is
     * still enabled. Returns the rows updated: 0 means the fund was switched off or is gone, and the caller rolls its transaction back.
     */
    String ADD_TO_BALANCE_SQL = "UPDATE group_funds SET balance = balance + :delta, updated_at = :now "
            + "WHERE group_id = :groupId AND enabled = TRUE";

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = ADD_TO_BALANCE_SQL, nativeQuery = true)
    int addToBalance(@Param("groupId") Long groupId, @Param("delta") long delta, @Param("now") Instant now);

    /** Row-locks the fund for the caller's transaction (the Treasurer change, so two owner calls cannot interleave). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT f FROM GroupFund f WHERE f.groupId = :groupId")
    Optional<GroupFund> findByGroupIdForUpdate(@Param("groupId") Long groupId);
}
