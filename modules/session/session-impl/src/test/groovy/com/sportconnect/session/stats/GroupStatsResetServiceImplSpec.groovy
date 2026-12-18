package com.sportconnect.session.stats

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.group.api.dto.GroupResponse
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.session.repository.GroupSessionSettingsRepository
import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.sport.api.service.SportService
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * SESSION-105: every rule of the reset request with mocks: who may ask, what the group must have, the date limits, the single running
 * reset, the no-op, and what a successful request writes (the row, the post). The real pipeline is {@code GroupStatsResetIntegrationTest}.
 */
class GroupStatsResetServiceImplSpec extends Specification {

    GroupStatsResetRepository repository = Mock()
    GroupStatsResetRows rows = Mock()
    GroupService groupService = Mock()
    UserService userService = Mock()
    SportService sportService = Mock()
    PostService postService = Mock()
    GroupSessionSettingsRepository settingsRepository = Mock()
    GroupStatsResetWorker worker = Mock()

    @Subject
    GroupStatsResetServiceImpl service = new GroupStatsResetServiceImpl(repository, rows, groupService, userService, sportService,
            postService, settingsRepository, worker)

    UUID admin = UUID.randomUUID()
    UUID owner = UUID.randomUUID()
    // 2026-12-18 12:00 in Ho Chi Minh (05:00 UTC)
    Instant now = Instant.parse('2026-12-18T05:00:00Z')
    LocalDate today = LocalDate.of(2026, 12, 18)
    GroupStatsReset row = new GroupStatsReset(5L)

    def setup() {
        service.setClock(Clock.fixed(now, ZoneOffset.UTC))
        groupService.isGroupActive(5L) >> true
        groupService.canManageMembers(5L, admin) >> true
        groupService.getGroupOwnerId(5L) >> owner
        groupService.getGroup(5L, admin) >> GroupResponse.builder().id(5L).sportId(3L).timezone('Asia/Ho_Chi_Minh')
                .createdAt(Instant.parse('2026-10-01T00:00:00Z')).build()
        userService.getActiveUserIds([admin]) >> ([admin] as Set)
        userService.getUserSummariesByIds([admin]) >> [(admin): new UserSummaryResponse(fullName: 'Ada Admin')]
        sportService.getStatisticsEnabledSportIds() >> ([3L] as Set)
        settingsRepository.existsByGroupIdAndStatisticsEnabledTrue(5L) >> true
        repository.findForUpdate(5L) >> Optional.of(row)
    }

    def "an unknown or inactive group is a 404 before anything else"() {
        given:
        groupService.isGroupActive(9L) >> false

        when:
        service.requestReset(9L, admin, today)

        then:
        def e = thrown(ResourceNotFoundException)
        e.errorCode == 'GROUP_NOT_FOUND'
    }

    def "a plain member and an outsider are told apart, and a deactivated owner or admin is refused by the service itself"() {
        given:
        def member = UUID.randomUUID()
        def outsider = UUID.randomUUID()
        groupService.canManageMembers(5L, member) >> false
        groupService.isGroupMember(5L, member) >> true
        groupService.canManageMembers(5L, outsider) >> false
        groupService.isGroupMember(5L, outsider) >> false
        def deactivated = UUID.randomUUID()
        groupService.canManageMembers(5L, deactivated) >> true
        userService.getActiveUserIds([deactivated]) >> ([] as Set)

        when:
        service.requestReset(5L, member, today)
        then:
        def e1 = thrown(ForbiddenException)
        e1.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'

        when:
        service.requestReset(5L, outsider, today)
        then:
        def e2 = thrown(ForbiddenException)
        e2.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'

        when:
        service.requestReset(5L, deactivated, today)
        then:
        thrown(ForbiddenException)
        0 * repository.save(_)
    }

    def "a group whose sport has no statistics, or whose own switch is off, answers a 409"() {
        when:
        service.requestReset(5L, admin, today)
        then:
        1 * sportService.getStatisticsEnabledSportIds() >> ([] as Set)
        def e3 = thrown(ConflictException)
        e3.errorCode == 'SESSION_GROUP_STATISTICS_NOT_AVAILABLE'

        when:
        service.requestReset(5L, admin, today)
        then:
        1 * settingsRepository.existsByGroupIdAndStatisticsEnabledTrue(5L) >> false
        def e4 = thrown(ConflictException)
        e4.errorCode == 'SESSION_GROUP_STATISTICS_OFF'
    }

    def "the date is today at the latest and not before the day the group was created, read in the group's timezone"() {
        when: 'tomorrow in the group zone'
        service.requestReset(5L, admin, today.plusDays(1))
        then:
        def future = thrown(BadRequestException)
        future.errorCode == 'SESSION_GROUP_RESET_DATE_INVALID'
        future.errorParams.reason == 'FUTURE'

        when: 'the day before the group was created'
        service.requestReset(5L, admin, LocalDate.of(2026, 9, 30))
        then:
        def e5 = thrown(BadRequestException)
        e5.errorParams.reason == 'BEFORE_GROUP_CREATED'

        when: 'today and the creation day itself are allowed'
        service.requestReset(5L, admin, today)
        row.state = GroupStatsReset.State.READY
        service.requestReset(5L, admin, LocalDate.of(2026, 10, 1))
        then:
        noExceptionThrown()
    }

    def "while a reset is pending a second one is a 409 and nothing is written"() {
        given:
        row.state = GroupStatsReset.State.PENDING

        when:
        service.requestReset(5L, admin, today.minusDays(2))

        then:
        def e6 = thrown(ConflictException)
        e6.errorCode == 'SESSION_GROUP_RESET_IN_PROGRESS'
        0 * repository.save(_)
        0 * postService.createSystemPost(*_)
    }

    def "asking for the date the group already has changes nothing: no recount, no post"() {
        given:
        row.appliedAt = LocalDate.of(2026, 12, 10).atStartOfDay(ZoneId.of('Asia/Ho_Chi_Minh')).toInstant()

        when:
        def answer = service.requestReset(5L, admin, LocalDate.of(2026, 12, 10))

        then:
        answer.resetState() == 'READY'
        answer.resetDate() == LocalDate.of(2026, 12, 10)
        0 * repository.save(_)
        0 * postService.createSystemPost(*_)
        0 * worker.nudge()
    }

    def "a request records the target as the start of that day in the group zone, queues the recount and writes the group post"() {
        when:
        def answer = service.requestReset(5L, admin, LocalDate.of(2026, 12, 10))

        then:
        1 * repository.save({ GroupStatsReset r ->
            r.state == GroupStatsReset.State.PENDING && !r.clearing && !r.rebuild && r.token == 1L && r.attempts == 0 &&
                    r.targetAt == Instant.parse('2026-12-09T17:00:00Z') && r.nextAttemptAt == now && r.cursorUser == null
        })
        1 * postService.createSystemPost(5L, owner, _ as String, SystemCode.GROUP_STATS_RESET, [name: 'Ada Admin', date: '2026-12-10'])
        answer.resetState() == 'PENDING'
        answer.targetDate() == LocalDate.of(2026, 12, 10)
    }

    def "a null date clears the reset, and a new request after a failed run rebuilds from scratch"() {
        given:
        row.state = GroupStatsReset.State.FAILED
        row.appliedAt = Instant.parse('2026-12-01T00:00:00Z')
        row.token = 4L

        when:
        service.requestReset(5L, admin, null)

        then:
        1 * repository.save({ GroupStatsReset r ->
            r.state == GroupStatsReset.State.PENDING && r.clearing && r.rebuild && r.targetAt == null && r.token == 5L
        })
        1 * postService.createSystemPost(5L, owner, _ as String, SystemCode.GROUP_STATS_RESET, [name: 'Ada Admin', date: ''])
    }
}
