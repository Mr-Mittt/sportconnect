package com.sportconnect.session.reminder;

import com.sportconnect.session.api.dto.ReminderAreaType;
import com.sportconnect.session.api.dto.ReminderTimeMode;
import org.springframework.data.domain.Pageable;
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

    /**
     * SESSION-111: one row per player (keyset-paged by {@code user_id}, {@code after} exclusive) with at least one reminder that
     * fits a session: its sport, a time range that fits the session's {@code start} and {@code end} as the mode says (WINDOW
     * {@code from_at <= start} and {@code end <= to_at}; BEFORE {@code end <= to_at}; AFTER {@code from_at <= start < to_at}), and a
     * place that is this venue or the player's profile region. Served by {@code idx_session_reminders_match (sport_id, to_at)}. The
     * region is only a candidate here: the matcher compares it with the venue's region in memory.
     */
    @Query("SELECT new com.sportconnect.session.reminder.SessionReminderMatchRow(r.userId, "
            + "SUM(CASE WHEN r.areaType = :venue THEN 1L ELSE 0L END), SUM(CASE WHEN r.areaType = :region THEN 1L ELSE 0L END)) "
            + "FROM SessionReminder r WHERE r.sportId = :sportId AND r.userId > :after AND ("
            + "(r.timeMode = :window AND r.fromAt <= :start AND r.toAt >= :end) "
            + "OR (r.timeMode = :before AND r.toAt >= :end) "
            + "OR (r.timeMode = :afterMode AND r.fromAt <= :start AND r.toAt > :start)) "
            + "AND (r.areaType = :region OR (r.areaType = :venue AND r.locationId = :locationId)) "
            + "GROUP BY r.userId ORDER BY r.userId")
    List<SessionReminderMatchRow> findMatchingUsers(@Param("sportId") Long sportId, @Param("locationId") Long locationId,
            @Param("start") Instant start, @Param("end") Instant end, @Param("after") UUID after,
            @Param("venue") ReminderAreaType venue, @Param("region") ReminderAreaType region,
            @Param("window") ReminderTimeMode window, @Param("before") ReminderTimeMode before,
            @Param("afterMode") ReminderTimeMode afterMode, Pageable page);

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
