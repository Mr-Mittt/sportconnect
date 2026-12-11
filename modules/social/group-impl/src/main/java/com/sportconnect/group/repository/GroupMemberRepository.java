package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupMember;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GroupMemberRepository extends JpaRepository<GroupMember, Long> {

    Optional<GroupMember> findByGroupIdAndUserId(Long groupId, UUID userId);

    // Keyset pagination for services/chat's cold-start bootstrap pull (see
    // services/chat/docs/SYNC_DESIGN.md) — ordered by id, not offset-paginated, since a full-table
    // dump degrades badly with OFFSET at any real scale.
    List<GroupMember> findByIdGreaterThanOrderByIdAsc(Long id, Pageable pageable);

    boolean existsByGroupIdAndUserId(Long groupId, UUID userId);

    Page<GroupMember> findByGroupId(Long groupId, Pageable pageable);

    List<GroupMember> findByUserId(UUID userId);

    @Query(
        value = "SELECT gm FROM GroupMember gm, Group g WHERE gm.userId = :userId AND gm.groupId = g.id AND g.isActive = true",
        countQuery = "SELECT COUNT(gm) FROM GroupMember gm, Group g WHERE gm.userId = :userId AND gm.groupId = g.id AND g.isActive = true"
    )
    Page<GroupMember> findByUserIdAndGroupIsActiveTrue(@Param("userId") UUID userId, Pageable pageable);

    /** B21: the owner and every admin of the group, one ids-only query (who is told of a join request or an invitation to approve). */
    @Query("SELECT gm.userId FROM GroupMember gm, GroupRole r WHERE gm.groupId = :groupId AND gm.roleId = r.id "
            + "AND r.roleName IN ('group_owner', 'group_admin')")
    List<UUID> findManagerUserIds(@Param("groupId") Long groupId);

    @Query("SELECT gm FROM GroupMember gm WHERE gm.groupId = :groupId AND gm.roleId = :roleId")
    List<GroupMember> findByGroupIdAndRoleId(@Param("groupId") Long groupId, @Param("roleId") Integer roleId);

    /** Batch owner resolution for multiple groups at once — avoids one query per group. */
    @Query("SELECT gm FROM GroupMember gm WHERE gm.groupId IN :groupIds AND gm.roleId = :roleId")
    List<GroupMember> findByGroupIdInAndRoleId(@Param("groupIds") List<Long> groupIds, @Param("roleId") Integer roleId);

    @Query("SELECT gm FROM GroupMember gm WHERE gm.userId = :userId")
    List<GroupMember> findAllByUserId(@Param("userId") UUID userId);

    /**
     * B29: row-locks one membership for the caller's transaction (empty when the user is not a member). The group fund's Treasurer
     * change and the leave and remove guard both take it first, so a member cannot leave while being made Treasurer.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT gm FROM GroupMember gm WHERE gm.groupId = :groupId AND gm.userId = :userId")
    Optional<GroupMember> findByGroupIdAndUserIdForUpdate(@Param("groupId") Long groupId, @Param("userId") UUID userId);

    void deleteByGroupIdAndUserId(Long groupId, UUID userId);

    long countByGroupId(Long groupId);

    /** SESSION-GROUP-12: the ids of the active groups a user belongs to (one query, ids only, no entity load). */
    @Query("SELECT gm.groupId FROM GroupMember gm, Group g WHERE gm.userId = :userId AND gm.groupId = g.id AND g.isActive = true")
    List<Long> findActiveGroupIdsByUserId(@Param("userId") UUID userId);

    /** B30: which of these users are members of the group (one query, ids only). */
    @Query("SELECT gm.userId FROM GroupMember gm WHERE gm.groupId = :groupId AND gm.userId IN :userIds")
    List<UUID> findMemberUserIds(@Param("groupId") Long groupId, @Param("userIds") java.util.Collection<UUID> userIds);

    /** SESSION-GL-64: just the user ids of a group's members (one query, no entity load). */
    @Query("SELECT gm.userId FROM GroupMember gm WHERE gm.groupId = :groupId")
    List<UUID> findUserIdsByGroupId(@Param("groupId") Long groupId);
}
