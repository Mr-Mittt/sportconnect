package com.sportconnect.session.reminder;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SessionReminderRepository extends JpaRepository<SessionReminder, Long> {

    /** How many reminders the player has that have not ended ({@code to_at > now}); served by {@code idx_session_reminders_user}. */
    @Query("SELECT COUNT(r) FROM SessionReminder r WHERE r.userId = :userId AND r.toAt > :now")
    long countActive(@Param("userId") UUID userId, @Param("now") Instant now);

    /** The player's reminders that have not ended, soonest start first (then oldest first). */
    @Query("SELECT r FROM SessionReminder r WHERE r.userId = :userId AND r.toAt > :now "
            + "ORDER BY r.fromAt ASC, r.id ASC")
    List<SessionReminder> findActive(@Param("userId") UUID userId, @Param("now") Instant now);

    Optional<SessionReminder> findByIdAndUserId(Long id, UUID userId);

    /**
     * Deletes up to {@code limit} reminders of {@code zoneId} that have ended ({@code to_at <= now}) and returns how many went. Commits on its own, so a
     * long backlog is removed in short transactions; repeating it is harmless (two instances delete disjoint or no rows).
     */
    @Transactional
    @Modifying
    @Query(value = "DELETE FROM session_reminders WHERE id IN "
            + "(SELECT id FROM session_reminders WHERE zone_id = :zoneId AND to_at <= :now ORDER BY id LIMIT :limit)", nativeQuery = true)
    int deleteLapsedBatch(@Param("zoneId") String zoneId, @Param("now") Instant now, @Param("limit") int limit);
}
