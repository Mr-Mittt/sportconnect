package com.sportconnect.group.repository;

import com.sportconnect.group.entity.Group;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GroupRepository extends JpaRepository<Group, Long> {

    Optional<Group> findByGroupName(String groupName);

    boolean existsByGroupName(String groupName);

    Optional<Group> findByIdAndIsActiveTrue(Long id);

    /**
     * B35: the active group with an exclusive row lock held until the transaction ends. A picture change takes it, so two admins
     * replacing the same picture at once cannot both read the same old media id, release it twice and leave the other's picture
     * attached with nothing pointing at it.
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT g FROM Group g WHERE g.id = :id AND g.isActive = true")
    Optional<Group> findActiveByIdForUpdate(@Param("id") Long id);

    /** B28: just the group's sport (a projection, never the entity); empty only for an unknown id, a null column is a null value. */
    @Query("SELECT g.sportId FROM Group g WHERE g.id = :id")
    List<Long> findSportIdById(@Param("id") Long id);

    /**
     * Existence-only lifecycle check, deliberately distinct from {@link #findByIdAndIsActiveTrue}
     * — used by {@code isGroupActive}/{@code isGroupOwner}/{@code isGroupAdmin}/
     * {@code isGroupMember} (B18), which are often called from a method that already holds the
     * fetched {@link Group} via {@code findByIdAndIsActiveTrue}. Reusing that method here would
     * double the query count in those call paths for no benefit, since the group's already been
     * confirmed active by then.
     */
    boolean existsByIdAndIsActiveTrue(Long id);

    Page<Group> findByIsActiveTrueAndIsPrivateFalse(Pageable pageable);

    @Query("SELECT g FROM Group g WHERE g.createdBy = :userId AND g.isActive = true")
    Page<Group> findByCreatedByAndIsActiveTrue(@Param("userId") UUID userId, Pageable pageable);

    @Query("SELECT COUNT(gm) FROM GroupMember gm WHERE gm.groupId = :groupId")
    long countMembersByGroupId(@Param("groupId") Long groupId);

    @Query("SELECT g, COUNT(gm.groupId) FROM Group g LEFT JOIN GroupMember gm ON gm.groupId = g.id "
            + "WHERE g.id IN :groupIds AND g.isActive = true GROUP BY g")
    List<Object[]> findGroupsWithMemberCounts(@Param("groupIds") List<Long> groupIds);

    @Query("SELECT gm.groupId FROM GroupMember gm, Group g WHERE g.id = gm.groupId AND gm.userId = :userId AND g.sportId IN :sportIds AND g.isActive = true")
    List<Long> findGroupIdsByUserAndSportIds(@Param("userId") UUID userId, @Param("sportIds") List<Long> sportIds);

    @Query(
        value = """
                SELECT g,
                       COUNT(gm.groupId),
                       SUM(CASE WHEN gm.userId = :userId THEN 1 ELSE 0 END)
                FROM Group g
                LEFT JOIN GroupMember gm ON gm.groupId = g.id
                WHERE g.isActive = true AND g.isPrivate = false
                AND (:sportIds IS NULL OR g.sportId IN :sportIds)
                AND (:keyword IS NULL OR LOWER(g.groupName) LIKE LOWER(CONCAT('%', CAST(:keyword AS string), '%')))
                GROUP BY g
                """,
        countQuery = """
                SELECT COUNT(DISTINCT g.id) FROM Group g
                LEFT JOIN GroupMember gm ON gm.groupId = g.id
                WHERE g.isActive = true AND g.isPrivate = false
                AND (:sportIds IS NULL OR g.sportId IN :sportIds)
                AND (:keyword IS NULL OR LOWER(g.groupName) LIKE LOWER(CONCAT('%', CAST(:keyword AS string), '%')))
                """
    )
    Page<Object[]> searchPublicGroupsWithCounts(
            @Param("userId") UUID userId,
            @Param("sportIds") List<Long> sportIds,
            @Param("keyword") String keyword,
            Pageable pageable);

    @Query(
        value = """
                SELECT g,
                       COUNT(gm.groupId)
                FROM Group g
                LEFT JOIN GroupMember gm ON gm.groupId = g.id
                WHERE g.isActive = true AND g.isPrivate = false
                AND (:sportIds IS NULL OR g.sportId IN :sportIds)
                AND (:keyword IS NULL OR LOWER(g.groupName) LIKE LOWER(CONCAT('%', CAST(:keyword AS string), '%')))
                GROUP BY g
                """,
        countQuery = """
                SELECT COUNT(DISTINCT g.id) FROM Group g
                LEFT JOIN GroupMember gm ON gm.groupId = g.id
                WHERE g.isActive = true AND g.isPrivate = false
                AND (:sportIds IS NULL OR g.sportId IN :sportIds)
                AND (:keyword IS NULL OR LOWER(g.groupName) LIKE LOWER(CONCAT('%', CAST(:keyword AS string), '%')))
                """
    )
    Page<Object[]> searchPublicGroupsAnon(
            @Param("sportIds") List<Long> sportIds,
            @Param("keyword") String keyword,
            Pageable pageable);

    /**
     * B26: the candidates of "Groups you may want to join", newest group first (the service re-orders them with the broadcasts):
     * public and active; the sport filter ({@code sportIds} null or ids, the same {@code IS NULL OR IN} shape as the public search);
     * the name filter ({@code keyword} null or a part of the name, case-insensitive, the public search's rule); the place filter
     * ({@code countryId} / {@code regionId}, each null for no filter; the service passes only the narrower one); the user is not a
     * member; the user has no {@code pending} join request to it and no {@code pending_user} invitation to it; and the group is not
     * full (its member count is below its type's {@code max_members}, the rule {@code createJoinRequest} enforces). Only the id, the
     * creation time and the member count are selected. <b>No limit</b>: the broadcasts decide the order over every eligible group, so
     * cutting the list by group age first would hide an old group that has just published the newest broadcast.
     */
    @Query("""
            SELECT new com.sportconnect.group.repository.SuggestedGroupCandidate(
                       g.id, g.createdAt, (SELECT COUNT(m) FROM GroupMember m WHERE m.groupId = g.id))
            FROM Group g, GroupSettings s, GroupType t
            WHERE s.groupId = g.id AND t.id = s.groupTypeId
              AND g.isActive = true AND g.isPrivate = false
              AND (:sportIds IS NULL OR g.sportId IN :sportIds)
              AND (:keyword IS NULL OR LOWER(g.groupName) LIKE LOWER(CONCAT('%', CAST(:keyword AS string), '%')))
              AND (CAST(:countryId AS long) IS NULL OR g.countryId = :countryId)
              AND (CAST(:regionId AS long) IS NULL OR g.regionId = :regionId)
              AND NOT EXISTS (SELECT 1 FROM GroupMember me WHERE me.groupId = g.id AND me.userId = :userId)
              AND NOT EXISTS (SELECT 1 FROM GroupJoinRequest r
                              WHERE r.groupId = g.id AND r.userId = :userId AND r.status = 'pending')
              AND NOT EXISTS (SELECT 1 FROM GroupInvitation i
                              WHERE i.groupId = g.id AND i.inviteeId = :userId AND i.status = 'pending_user')
              AND (SELECT COUNT(m2) FROM GroupMember m2 WHERE m2.groupId = g.id) < t.maxMembers
            ORDER BY g.createdAt DESC, g.id DESC
            """)
    List<SuggestedGroupCandidate> findSuggestedCandidates(
            @Param("userId") UUID userId,
            @Param("sportIds") List<Long> sportIds,
            @Param("keyword") String keyword,
            @Param("countryId") Long countryId,
            @Param("regionId") Long regionId);

    /** B26: the card columns of the given groups (a projection of seven columns, not the whole row). */
    @Query("""
            SELECT new com.sportconnect.group.repository.SuggestedGroupRow(
                       g.id, g.sportId, g.groupName, g.avatarUrl, g.avatarMediaId, g.countryId, g.regionId)
            FROM Group g WHERE g.id IN :ids
            """)
    List<SuggestedGroupRow> findSuggestedGroupRows(@Param("ids") List<Long> ids);

    /** B26: of the given ids, those of public and active groups (an ids-only query). */
    @Query("SELECT g.id FROM Group g WHERE g.id IN :groupIds AND g.isActive = true AND g.isPrivate = false")
    List<Long> findPublicActiveGroupIds(@Param("groupIds") List<Long> groupIds);

    /** B21: id and name of the given groups, active or not (a notification about a deleted group still names it). */
    @Query("SELECT new com.sportconnect.group.repository.GroupNameRow(g.id, g.groupName) FROM Group g WHERE g.id IN :groupIds")
    List<GroupNameRow> findNamesByIds(@Param("groupIds") Collection<Long> groupIds);
}
