package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupFund;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface GroupFundRepository extends JpaRepository<GroupFund, Long> {

    Optional<GroupFund> findByGroupId(Long groupId);

    /** Row-locks the fund for the caller's transaction (the Treasurer change, so two owner calls cannot interleave). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT f FROM GroupFund f WHERE f.groupId = :groupId")
    Optional<GroupFund> findByGroupIdForUpdate(@Param("groupId") Long groupId);
}
