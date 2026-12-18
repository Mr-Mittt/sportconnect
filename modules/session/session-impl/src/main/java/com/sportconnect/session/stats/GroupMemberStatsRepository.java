package com.sportconnect.session.stats;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GroupMemberStatsRepository extends JpaRepository<GroupMemberStats, GroupMemberStats.Key> {

    /**
     * SESSION-73, SESSION-87: every member row of the group for the sport, for the statistics list and the board build, as a projection of the
     * columns they use (no {@code history}, no {@code h2h}; no lock; primary key prefix {@code group_id}).
     */
    @Query("SELECT new com.sportconnect.session.stats.MemberStatsView(s.userId, s.stats, s.updatedAt) FROM GroupMemberStats s "
            + "WHERE s.groupId = :groupId AND s.sportId = :sportId")
    List<MemberStatsView> findViewsByGroupIdAndSportId(@Param("groupId") Long groupId, @Param("sportId") Long sportId);

    /** SESSION-76: only the head-to-head column of one member's row (nothing else is loaded). */
    @Query("SELECT new com.sportconnect.session.stats.MemberH2hColumn(s.h2h) FROM GroupMemberStats s "
            + "WHERE s.groupId = :groupId AND s.userId = :userId AND s.sportId = :sportId")
    Optional<MemberH2hColumn> findH2hByKey(@Param("groupId") Long groupId, @Param("userId") UUID userId, @Param("sportId") Long sportId);

    /** One member's row as the same projection, for the member detail. */
    @Query("SELECT new com.sportconnect.session.stats.MemberStatsView(s.userId, s.stats, s.updatedAt) FROM GroupMemberStats s "
            + "WHERE s.groupId = :groupId AND s.userId = :userId AND s.sportId = :sportId")
    Optional<MemberStatsView> findViewByKey(@Param("groupId") Long groupId, @Param("userId") UUID userId, @Param("sportId") Long sportId);

    /**
     * SESSION-105: the same projection over the {@code current_stats} node (the games from the group's reset date on; a member with nothing counted
     * since reads as blank), for the board and the statistics screens while a reset is set.
     */
    @Query("SELECT new com.sportconnect.session.stats.MemberStatsView(s.userId, s.currentStats, s.updatedAt) FROM GroupMemberStats s "
            + "WHERE s.groupId = :groupId AND s.sportId = :sportId")
    List<MemberStatsView> findCurrentViewsByGroupIdAndSportId(@Param("groupId") Long groupId, @Param("sportId") Long sportId);

    /** SESSION-105: one member's {@code current_stats} as the same projection, for the member detail. */
    @Query("SELECT new com.sportconnect.session.stats.MemberStatsView(s.userId, s.currentStats, s.updatedAt) FROM GroupMemberStats s "
            + "WHERE s.groupId = :groupId AND s.userId = :userId AND s.sportId = :sportId")
    Optional<MemberStatsView> findCurrentViewByKey(@Param("groupId") Long groupId, @Param("userId") UUID userId, @Param("sportId") Long sportId);

    /**
     * SESSION-105: the next batch of the group's member rows after {@code after}, by user id, under a write lock (the recount's unit of work).
     * Pass the page size in {@code page}.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM GroupMemberStats s WHERE s.groupId = :groupId AND s.sportId = :sportId AND s.userId > :after ORDER BY s.userId")
    List<GroupMemberStats> lockBatchAfter(@Param("groupId") Long groupId, @Param("sportId") Long sportId, @Param("after") UUID after,
                                          Pageable page);

    /** SESSION-105: drops every member's {@code current} node (the reset was cleared); safe to repeat. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GroupMemberStats s SET s.currentStats = NULL, s.resetToken = NULL WHERE s.groupId = :groupId AND s.sportId = :sportId "
            + "AND (s.currentStats IS NOT NULL OR s.resetToken IS NOT NULL)")
    int clearCurrent(@Param("groupId") Long groupId, @Param("sportId") Long sportId);

    /** Which of these users already have a row for the group and sport (no lock). */
    @Query("SELECT s.userId FROM GroupMemberStats s WHERE s.groupId = :groupId AND s.sportId = :sportId "
            + "AND s.userId IN :userIds")
    List<UUID> findExistingUserIds(@Param("groupId") Long groupId, @Param("sportId") Long sportId,
                                   @Param("userIds") Collection<UUID> userIds);

    /** The members' rows under a write lock, ordered by user id (the one lock order, see {@link UserSportStatsRepository}). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM GroupMemberStats s WHERE s.groupId = :groupId AND s.sportId = :sportId "
            + "AND s.userId IN :userIds ORDER BY s.userId")
    List<GroupMemberStats> lockAll(@Param("groupId") Long groupId, @Param("sportId") Long sportId,
                                   @Param("userIds") Collection<UUID> userIds);
}
