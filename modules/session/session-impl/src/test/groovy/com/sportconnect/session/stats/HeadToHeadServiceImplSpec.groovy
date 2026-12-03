package com.sportconnect.session.stats

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.group.api.dto.GroupResponse
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse
import com.sportconnect.session.api.dto.HeadToHeadPairResponse
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse
import com.sportconnect.sport.api.service.SportService
import spock.lang.Specification
import spock.lang.Subject

/**
 * SESSION-76: the group's head-to-head reads. The member gate comes first (a non-member learns nothing from a 404 about the sport), a group with
 * no sport is a 400, a sport with the statistics switch off answers empty without touching the row, the row is read through the one-column
 * lookup only, and a member with no row reads as no games.
 */
class HeadToHeadServiceImplSpec extends Specification {

    static final Long GROUP = 7L
    static final Long SPORT = 3L

    GroupService groupService = Mock()
    SportService sportService = Mock()
    GroupMemberStatsRepository repository = Mock()
    HeadToHeadReader reader = Mock()

    @Subject
    HeadToHeadServiceImpl service = new HeadToHeadServiceImpl(groupService, sportService, repository, reader)

    UUID caller = UUID.fromString('00000000-0000-0000-0000-0000000000c1')
    UUID member = UUID.fromString('00000000-0000-0000-0000-0000000000a1')
    UUID other = UUID.fromString('00000000-0000-0000-0000-0000000000a2')

    def asMember(boolean enabled = true, Long sport = SPORT) {
        groupService.isGroupMember(GROUP, caller) >> true
        groupService.getGroup(GROUP, caller) >> GroupResponse.builder().id(GROUP).sportId(sport).build()
        sportService.isStatisticsEnabled(SPORT) >> enabled
    }

    def "a non-member (or a missing group) is a 403 before the group, the sport or the row is read"() {
        when:
        service.getOpponents(GROUP, caller, member, 0, 20)

        then:
        1 * groupService.isGroupMember(GROUP, caller) >> false
        0 * groupService.getGroup(*_)
        0 * sportService._
        0 * repository._
        0 * reader._
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'
    }

    def "a group with no sport is 400 SESSION_SPORT_REQUIRED"() {
        given:
        asMember(true, null)

        when:
        service.getPlayerAgainst(GROUP, caller, member, other)

        then:
        0 * repository._
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_SPORT_REQUIRED'
    }

    def "a missing sport is the sport service's 404, and the row is not read"() {
        given:
        groupService.isGroupMember(GROUP, caller) >> true
        groupService.getGroup(GROUP, caller) >> GroupResponse.builder().id(GROUP).sportId(SPORT).build()

        when:
        service.getPairs(GROUP, caller, member, other, 0, 20)

        then:
        1 * sportService.isStatisticsEnabled(SPORT) >> { throw new ResourceNotFoundException('SPORT_NOT_FOUND', 'x', null) }
        0 * repository._
        thrown(ResourceNotFoundException)
    }

    def "with the sport's statistics switch off the answer is built from an empty head-to-head and the row is not read"() {
        given:
        asMember(false)
        def answer = new HeadToHeadOpponentsResponse(SPORT, null, [], 0)

        when:
        def result = service.getOpponents(GROUP, caller, member, 2, 10)

        then:
        0 * repository._
        1 * reader.opponents(GROUP, SPORT, member, { it.isEmpty() }, 2, 10) >> answer
        result.is(answer)
    }

    def "the row is read through the one-column lookup, and its h2h is what the reader gets"() {
        given:
        asMember()
        def column = new MemberH2hColumn([seq: 1, opp: ['5': [1, 0, 1]]])

        when:
        service.getPlayerAgainst(GROUP, caller, member, other)

        then:
        1 * repository.findH2hByKey(GROUP, member, SPORT) >> Optional.of(column)
        0 * repository.findViewByKey(*_)
        0 * repository.findById(*_)
        1 * reader.against(GROUP, SPORT, member, other, { it.against(5) != null }) >> new HeadToHeadPlayerResponse(SPORT, null, null, null)
    }

    def "a member with no row reads as no games"() {
        given:
        asMember()

        when:
        service.getPairAgainst(GROUP, caller, member, other, caller, member)

        then:
        1 * repository.findH2hByKey(GROUP, member, SPORT) >> Optional.empty()
        1 * reader.pairAgainst(GROUP, SPORT, member, other, caller, member, { it.isEmpty() }) >> new HeadToHeadPairResponse(SPORT, null, null, [], null, false)
    }

    def "the page and size go to the reader unchanged (it validates them)"() {
        given:
        asMember()
        repository.findH2hByKey(*_) >> Optional.empty()

        when:
        service.getPairs(GROUP, caller, member, other, 3, 7)

        then:
        1 * reader.pairs(GROUP, SPORT, member, other, _, 3, 7) >> new HeadToHeadPairsResponse(SPORT, null, null, [], 0, false)
    }
}
