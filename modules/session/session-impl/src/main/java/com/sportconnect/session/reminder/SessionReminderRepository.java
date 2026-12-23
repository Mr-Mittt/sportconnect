package com.sportconnect.session.reminder;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SessionReminderRepository extends JpaRepository<SessionReminder, Long> {

    /** How many reminders the player has with {@code remind_date >= today}; served by {@code idx_session_reminders_user}. */
    @Query("SELECT COUNT(r) FROM SessionReminder r WHERE r.userId = :userId AND r.remindDate >= :today")
    long countActive(@Param("userId") UUID userId, @Param("today") LocalDate today);

    /** The player's reminders with {@code remind_date >= today}, soonest date first (then oldest first). */
    @Query("SELECT r FROM SessionReminder r WHERE r.userId = :userId AND r.remindDate >= :today "
            + "ORDER BY r.remindDate ASC, r.id ASC")
    List<SessionReminder> findActive(@Param("userId") UUID userId, @Param("today") LocalDate today);

    Optional<SessionReminder> findByIdAndUserId(Long id, UUID userId);

    /**
     * Deletes up to {@code limit} reminders dated before {@code today} and returns how many went. Commits on its own, so a
     * long backlog is removed in short transactions; repeating it is harmless (two instances delete disjoint or no rows).
     */
    @Transactional
    @Modifying
    @Query(value = "DELETE FROM session_reminders WHERE id IN "
            + "(SELECT id FROM session_reminders WHERE remind_date < :today ORDER BY id LIMIT :limit)", nativeQuery = true)
    int deleteLapsedBatch(@Param("today") LocalDate today, @Param("limit") int limit);
}
