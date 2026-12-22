package com.sportconnect.session.stats;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface UserSportStatsRepository extends JpaRepository<UserSportStats, UserSportStats.Key> {

    /** SESSION-107: only the {@code scopes} column of one player's row (nothing else is loaded); none when the player has no row. */
    @Query("SELECT new com.sportconnect.session.stats.UserScopesColumn(s.scopes) FROM UserSportStats s "
            + "WHERE s.userId = :userId AND s.sportId = :sportId")
    java.util.Optional<UserScopesColumn> findScopesByKey(@Param("userId") UUID userId, @Param("sportId") Long sportId);

    /** Which of these users already have a row for the sport (no lock). */
    @Query("SELECT s.userId FROM UserSportStats s WHERE s.sportId = :sportId AND s.userId IN :userIds")
    List<UUID> findExistingUserIds(@Param("sportId") Long sportId, @Param("userIds") Collection<UUID> userIds);

    /**
     * SESSION-54: the sport's rows after a user id, in user id order, one page at a time (keyset paging: the caller passes the
     * last id it saw), for a full rebuild of a board. No lock: the ranking job only reads.
     */
    @Query("SELECT s FROM UserSportStats s WHERE s.sportId = :sportId AND s.userId > :after ORDER BY s.userId")
    List<UserSportStats> findPageAfter(@Param("sportId") Long sportId, @Param("after") UUID after,
                                       org.springframework.data.domain.Pageable page);

    /** SESSION-54: the rows of these users in a sport, no lock (a ranking run reads the blobs of the players who changed). */
    @Query("SELECT s FROM UserSportStats s WHERE s.sportId = :sportId AND s.userId IN :userIds ORDER BY s.userId")
    List<UserSportStats> findAllOf(@Param("sportId") Long sportId, @Param("userIds") Collection<UUID> userIds);

    /**
     * The users' rows under a write lock, in one statement ordered by user id. Every transaction that takes several of these
     * rows takes them through this one query, so they are always locked in the same order and two sessions that share
     * players wait for each other instead of deadlocking.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM UserSportStats s WHERE s.sportId = :sportId AND s.userId IN :userIds ORDER BY s.userId")
    List<UserSportStats> lockAll(@Param("sportId") Long sportId, @Param("userIds") Collection<UUID> userIds);
}
