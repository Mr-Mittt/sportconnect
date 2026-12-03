package com.sportconnect.session.ranking

import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.session.repository.GroupSessionSettingsRepository
import com.sportconnect.session.stats.SportRankingRule
import com.sportconnect.session.stats.SportRankingRuleRepository
import com.sportconnect.session.stats.StatBoardRunRepository
import com.sportconnect.sport.api.service.SportService
import spock.lang.Specification
import spock.lang.Subject

/**
 * SESSION-90: the sport's default ranking rules, read by any signed-in user. Only the SPORT scope is returned (a country's and a group's
 * own rule are not), the rules come back as stored, and a sport that is missing or has its statistics switch off answers as an unknown sport.
 */
class SportDefaultRulesSpec extends Specification {

    SportRankingRuleRepository rules = Mock()
    StatBoardRunRepository runs = Mock()
    SportService sportService = Mock()
    LeaderboardRankingWorker worker = Mock()
    GroupService groupService = Mock()
    GroupSessionSettingsRepository groupSettings = Mock()

    @Subject
    RankingRuleServiceImpl service = new RankingRuleServiceImpl(rules, runs, sportService, worker, groupService, groupSettings)

    private static SportRankingRule rule(String scope, Long scopeId, String kind, List sort) {
        def row = new SportRankingRule(3L, scope, scopeId, kind)
        row.sort = sort
        row.conditions = []
        row
    }

    def 'returns only the SPORT scope rules, one per kind, as stored'() {
        given:
        sportService.isStatisticsEnabled(3L) >> true
        rules.findAllOfSport(3L) >> [
                rule('SPORT', 0L, 'PARTNER', [[key: 'wins', dir: 'DESC']]),
                rule('SPORT', 0L, 'SINGLE', [[key: 'wins', dir: 'DESC'], [key: 'games', dir: 'ASC']]),
                rule('COUNTRY', 84L, 'SINGLE', [[key: 'games', dir: 'DESC']]),
                rule('GROUP', 7L, 'SINGLE', [[key: 'losses', dir: 'ASC']]),
        ]

        when:
        def result = service.listSportDefaultRules(3L)

        then:
        result*.scopeType == ['SPORT', 'SPORT']
        result*.kind == ['PARTNER', 'SINGLE']
        result.find { it.kind == 'SINGLE' }.sort == [[key: 'wins', dir: 'DESC'], [key: 'games', dir: 'ASC']]
        result.every { it.sportId == 3L }
    }

    def 'a sport with no default rule answers an empty list, never an error'() {
        given:
        sportService.isStatisticsEnabled(3L) >> true
        rules.findAllOfSport(3L) >> [rule('COUNTRY', 84L, 'SINGLE', [[key: 'games', dir: 'DESC']])]

        expect:
        service.listSportDefaultRules(3L) == []
    }

    def 'a sport whose statistics switch is off answers as an unknown sport and reads no rule'() {
        given:
        sportService.isStatisticsEnabled(3L) >> false

        when:
        service.listSportDefaultRules(3L)

        then:
        def e = thrown(NotFoundException)
        e.errorCode == 'SPORT_NOT_FOUND'
        0 * rules._
    }

    def 'a missing sport answers as an unknown sport too'() {
        given:
        sportService.isStatisticsEnabled(99L) >> { throw new ResourceNotFoundException('Sport not found') }

        when:
        service.listSportDefaultRules(99L)

        then:
        def e = thrown(NotFoundException)
        e.errorCode == 'SPORT_NOT_FOUND'
        0 * rules._
    }
}
