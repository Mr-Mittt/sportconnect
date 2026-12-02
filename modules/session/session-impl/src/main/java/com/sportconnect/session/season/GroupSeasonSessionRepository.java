package com.sportconnect.session.season;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/**
 * SESSION-55: the sessions linked to MANUAL seasons. SESSION-91 (V115): the same table also holds the sessions an AUTO season does not count
 * ({@code UNLINKED} rows), so every read says which state it wants: a reader that ignored the state would count an unlinked session as a link.
 */
public interface GroupSeasonSessionRepository extends JpaRepository<GroupSeasonSession, GroupSeasonSession.Key> {

    /** Every row of a season, whatever its state (the clear when a season's mode is edited). */
    List<GroupSeasonSession> findBySeasonId(Long seasonId);

    List<GroupSeasonSession> findBySeasonIdAndState(Long seasonId, SeasonLinkState state);

    long countBySeasonIdAndState(Long seasonId, SeasonLinkState state);

    boolean existsBySeasonIdAndSessionIdAndState(Long seasonId, Long sessionId, SeasonLinkState state);

    /** How many rows of each state each of these seasons has, in one query (a season with no row has no entry). */
    @Query("SELECT l.seasonId AS seasonId, l.state AS state, COUNT(l) AS count FROM GroupSeasonSession l WHERE l.seasonId IN :seasonIds "
            + "GROUP BY l.seasonId, l.state")
    List<StateCount> countBySeasonIds(@Param("seasonIds") Collection<Long> seasonIds);

    /** The rows of this session in any season and any state: what the statistics engine asks, once per counted session. */
    List<GroupSeasonSession> findBySessionId(Long sessionId);

    void deleteBySeasonIdAndSessionIdInAndState(Long seasonId, Collection<Long> sessionIds, SeasonLinkState state);

    /** A projection of {@link #countBySeasonIds}. */
    interface StateCount {
        Long getSeasonId();

        SeasonLinkState getState();

        Long getCount();
    }
}
