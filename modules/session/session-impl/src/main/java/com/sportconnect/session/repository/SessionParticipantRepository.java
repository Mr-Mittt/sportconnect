package com.sportconnect.session.repository;

import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.entity.SessionParticipant;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SessionParticipantRepository extends JpaRepository<SessionParticipant, Long> {

    Optional<SessionParticipant> findBySessionIdAndUserId(Long sessionId, UUID userId);

    /** Batch lookup for a page of sessions — one query for the caller's own row across all of
     * them, instead of a per-session findBySessionIdAndUserId call. */
    List<SessionParticipant> findBySessionIdInAndUserId(List<Long> sessionIds, UUID userId);

    Page<SessionParticipant> findBySessionIdAndStatus(Long sessionId, ParticipantStatus status, Pageable pageable);

    List<SessionParticipant> findBySessionIdAndStatusIn(Long sessionId, List<ParticipantStatus> statuses);

    /** SESSION-94: the ids of the session's participants holding {@code status}, in the order their rows were made (ids only). */
    @Query("SELECT p.userId FROM SessionParticipant p WHERE p.sessionId = :sessionId AND p.status = :status ORDER BY p.createdAt, p.id")
    List<UUID> findUserIdsBySessionIdAndStatus(@Param("sessionId") Long sessionId, @Param("status") ParticipantStatus status);

    /** SESSION-50: which of the given users hold {@code status} in the session — one query for every
     * player named in a result change set, instead of one lookup per player. */
    List<SessionParticipant> findBySessionIdAndStatusAndUserIdIn(
            Long sessionId, ParticipantStatus status, Collection<UUID> userIds);

    /** SESSION-66: which of the given users already hold one of {@code statuses} in the session, in one query. */
    List<SessionParticipant> findBySessionIdAndStatusInAndUserIdIn(
            Long sessionId, Collection<ParticipantStatus> statuses, Collection<UUID> userIds);

    long countBySessionIdAndStatus(Long sessionId, ParticipantStatus status);

    /**
     * SESSION-114: whether anyone other than {@code excludedUserId} holds {@code status} in the session, in one query that
     * stops at the first match. {@code cancelSession} asks it with {@code JOINED} and the host, because the host's own
     * {@code JOINED} row (written at creation, SESSION-14) must not count.
     */
    boolean existsBySessionIdAndStatusAndUserIdNot(Long sessionId, ParticipantStatus status, UUID excludedUserId);

    /** Batch aggregate for a page of sessions — avoids one count query per row. */
    @Query("SELECT sp.sessionId as sessionId, COUNT(sp) as count FROM SessionParticipant sp "
            + "WHERE sp.sessionId IN :sessionIds AND sp.status = :status GROUP BY sp.sessionId")
    List<SessionParticipantCount> countBySessionIdsAndStatus(
            @Param("sessionIds") List<Long> sessionIds,
            @Param("status") ParticipantStatus status);

    interface SessionParticipantCount {
        Long getSessionId();
        Long getCount();
    }
}
