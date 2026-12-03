package com.sportconnect.session.stats;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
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
