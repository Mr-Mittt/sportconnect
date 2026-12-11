package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupInvitationInviter;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface GroupInvitationInviterRepository extends JpaRepository<GroupInvitationInviter, Long> {

    boolean existsByInvitationIdAndInviterId(Long invitationId, UUID inviterId);

    List<GroupInvitationInviter> findByInvitationIdInOrderByCreatedAt(List<Long> invitationIds);

    long countByInvitationId(Long invitationId);

    /** B21: every person recorded as an inviter of the invitation (the original one and the co-inviters), one ids-only query. */
    @Query("SELECT gii.inviterId FROM GroupInvitationInviter gii WHERE gii.invitationId = :invitationId")
    List<UUID> findInviterIds(@Param("invitationId") Long invitationId);

    @Modifying
    @Query("DELETE FROM GroupInvitationInviter gii WHERE gii.invitationId = :invitationId AND gii.inviterId = :inviterId")
    void deleteByInvitationIdAndInviterId(@Param("invitationId") Long invitationId, @Param("inviterId") UUID inviterId);
}
