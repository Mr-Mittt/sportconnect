package com.sportconnect.session.stats

import org.springframework.data.jpa.repository.Query
import spock.lang.Specification

/**
 * SESSION-87 (owner, 2026-12-03: readers query only the columns they need): the reads of a member's statistics row select the member, the
 * stats document and the change time, and never the history or the head-to-head, which can be large. The query text is the one thing that
 * decides what the database is asked for, so it is what this pins.
 */
class ViewQueriesSpec extends Specification {

    def "#repository.simpleName.#method selects the three columns of the view and no wide column"() {
        given:
        def jpql = repository.getMethod(method, *types).getAnnotation(Query).value()

        expect:
        jpql.contains('new com.sportconnect.session.stats.MemberStatsView(s.userId, s.stats, s.updatedAt)')
        !jpql.toLowerCase().contains('history')
        !jpql.toLowerCase().contains('h2h')
        !jpql.startsWith('SELECT s FROM')

        where:
        repository                       | method                           | types
        GroupMemberStatsRepository       | 'findViewsByGroupIdAndSportId'   | [Long, Long]
        GroupMemberStatsRepository       | 'findViewByKey'                  | [Long, UUID, Long]
        SeasonMemberStatsRepository      | 'findViewsBySeasonId'            | [Long]
        SeasonMemberStatsRepository      | 'findViewByKey'                  | [Long, UUID]
    }

    def "the head-to-head lookup of #repository.simpleName selects the h2h column and nothing else"() {
        given:
        def jpql = repository.getMethod('findH2hByKey', *types).getAnnotation(Query).value()

        expect:
        jpql.contains('new com.sportconnect.session.stats.MemberH2hColumn(s.h2h)')
        !jpql.toLowerCase().contains('history')
        !jpql.contains('s.stats')
        !jpql.startsWith('SELECT s FROM')

        where:
        repository                  | types
        GroupMemberStatsRepository  | [Long, UUID, Long]
        SeasonMemberStatsRepository | [Long, UUID]
    }
}
