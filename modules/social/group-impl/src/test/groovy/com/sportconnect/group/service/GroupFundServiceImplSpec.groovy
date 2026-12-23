package com.sportconnect.group.service

import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.group.api.dto.ChangeGroupFundTreasurerRequest
import com.sportconnect.group.api.dto.UpdateGroupFundRequest
import com.sportconnect.group.entity.GroupFund
import com.sportconnect.group.entity.GroupFundTaskKind
import com.sportconnect.group.entity.GroupFundTaskStatus
import com.sportconnect.group.entity.GroupMember
import com.sportconnect.group.entity.GroupRole
import com.sportconnect.group.repository.GroupFundRepository
import com.sportconnect.group.repository.GroupFundTaskRepository
import com.sportconnect.group.repository.GroupMemberRepository
import com.sportconnect.group.repository.GroupRepository
import com.sportconnect.group.repository.GroupRoleRepository
import com.sportconnect.group.repository.GroupSettingsRepository
import com.sportconnect.media.api.service.MediaService
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject

/** B29: the group fund's settings, the Treasurer change and the leave/remove guard, with every collaborator mocked. */
class GroupFundServiceImplSpec extends Specification {

    GroupFundRepository fundRepository = Mock()
    GroupFundTaskRepository taskRepository = Mock()
    GroupMemberRepository memberRepository = Mock()
    GroupRepository groupRepository = Mock()
    GroupRoleRepository roleRepository = Mock()
    GroupSettingsRepository settingsRepository = Mock()
    UserService userService = Mock()
    GroupOutboxWriter outbox = Mock()
    PostService postService = Mock()
    MediaService mediaService = Mock()

    @Subject
    GroupFundServiceImpl service = new GroupFundServiceImpl(fundRepository, taskRepository, memberRepository,
            groupRepository, roleRepository, settingsRepository, userService, outbox, postService, mediaService)

    Long groupId = 7L
    UUID ownerId = UUID.randomUUID()
    UUID adminId = UUID.randomUUID()
    UUID memberId = UUID.randomUUID()
    UUID treasurerId = UUID.randomUUID()
    UUID strangerId = UUID.randomUUID()
    Set<UUID> deactivated = [] as Set

    GroupRole ownerRole = GroupRole.builder().id(1).roleName("group_owner").build()
    GroupRole adminRole = GroupRole.builder().id(2).roleName("group_admin").build()
    GroupRole memberRole = GroupRole.builder().id(3).roleName("group_member").build()

    def setup() {
        groupRepository.existsByIdAndIsActiveTrue(groupId) >> true
        roleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        roleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        roleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        [(ownerId): ownerRole, (adminId): adminRole, (memberId): memberRole, (treasurerId): memberRole].each { id, role ->
            memberRepository.findByGroupIdAndUserId(groupId, id) >>
                    Optional.of(GroupMember.builder().groupId(groupId).userId(id).roleId(role.id).build())
            memberRepository.findByGroupIdAndUserIdForUpdate(groupId, id) >>
                    Optional.of(GroupMember.builder().groupId(groupId).userId(id).roleId(role.id).build())
        }
        memberRepository.findByGroupIdAndRoleId(groupId, ownerRole.id) >> [GroupMember.builder().groupId(groupId).userId(ownerId).roleId(ownerRole.id).build()]
        memberRepository.findByGroupIdAndUserId(groupId, strangerId) >> Optional.empty()
        memberRepository.findByGroupIdAndUserIdForUpdate(groupId, strangerId) >> Optional.empty()
        userService.getActiveUserIds(_) >> { args -> args[0].findAll { !deactivated.contains(it) } as Set }
        userService.getUserSummariesByIds(_) >> { args ->
            args[0].collectEntries { [(it): UserSummaryResponse.builder().id(it).fullName("Name " + it.toString().take(4)).build()] }
        }
    }

    private GroupFund fund(boolean enabled = true, UUID treasurer = treasurerId, long balance = 500L) {
        GroupFund.builder().id(1L).groupId(groupId).enabled(enabled).treasurerId(treasurer)
                .openingBalance(balance).balance(balance).build()
    }

    // ─── getState ──────────────────────────────────────────────────────────────

    def "getState of a group that never set the fund up is disabled, empty and carries the caller's flags"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        def state = service.getState(groupId, ownerId)

        then:
        !state.setUp
        !state.enabled
        state.treasurerId == null
        state.ownerOrAdmin
    }

    def "getState of an enabled fund shows Treasurer, balance and the caller being the Treasurer"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund())

        when:
        def state = service.getState(groupId, treasurerId)

        then:
        state.setUp && state.enabled
        state.treasurerId == treasurerId
        state.treasurerName.startsWith("Name ")
        state.balance == 500L
        state.openingBalance == 500L
        state.currency == "VND"
        state.treasurer
        !state.ownerOrAdmin
    }

    def "getState hides a disabled fund from a plain member but not from an admin"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund(false))

        when:
        def asMember = service.getState(groupId, memberId)
        def asAdmin = service.getState(groupId, adminId)

        then:
        asMember.setUp && !asMember.enabled
        asMember.treasurerId == null && asMember.balance == null
        asAdmin.treasurerId == treasurerId && asAdmin.balance == 500L
    }

    def "getState refuses a non-member with GROUP_MEMBER_REQUIRED"() {
        when:
        service.getState(groupId, strangerId)

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "GROUP_MEMBER_REQUIRED"
    }

    def "every method answers 404 GROUP_NOT_FOUND for an inactive group before any permission check"() {
        given:
        groupRepository.existsByIdAndIsActiveTrue(99L) >> false

        when:
        service.getState(99L, strangerId)

        then:
        def e1 = thrown(NotFoundException)
        e1.errorCode == "GROUP_NOT_FOUND"

        when:
        service.updateFund(99L, strangerId, new UpdateGroupFundRequest(enabled: true))

        then:
        thrown(NotFoundException)

        when:
        service.changeTreasurer(99L, strangerId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        thrown(NotFoundException)
    }

    // ─── updateFund ────────────────────────────────────────────────────────────

    def "the first enable by the owner creates the fund with the Treasurer and the opening balance as the stored balance"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        def state = service.updateFund(groupId, ownerId,
                new UpdateGroupFundRequest(enabled: true, treasurerId: treasurerId, openingBalance: 250_000L))

        then:
        1 * settingsRepository.findByGroupIdForUpdate(groupId)
        1 * fundRepository.save({ GroupFund f ->
            f.groupId == groupId && f.enabled && f.treasurerId == treasurerId &&
                    f.openingBalance == 250_000L && f.balance == 250_000L && f.currency == "VND"
        }) >> { GroupFund f -> f.id = 1L; f }
        state.enabled && state.balance == 250_000L
    }

    def "the first enable tells the new Treasurer once and posts it in the group, authored by the owner"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()
        fundRepository.save(_) >> { GroupFund f -> f.id = 1L; f }

        when:
        service.updateFund(groupId, adminId, new UpdateGroupFundRequest(enabled: true, treasurerId: treasurerId))

        then:
        1 * outbox.record("group.fund.treasurer.assigned", { it.recipientUserId == treasurerId && it.actorId == adminId && it.groupId == groupId })
        1 * postService.createSystemPost(groupId, ownerId, _ as String, SystemCode.GROUP_FUND_ON,
                { it.name == "Name " + adminId.toString().take(4) && it.treasurer == "Name " + treasurerId.toString().take(4) })
    }

    def "an owner who makes themself the Treasurer on the first enable is told nothing, the group still sees the post"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()
        fundRepository.save(_) >> { GroupFund f -> f.id = 1L; f }

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true, treasurerId: ownerId))

        then:
        0 * outbox.record(_, _)
        1 * postService.createSystemPost(groupId, ownerId, _ as String, SystemCode.GROUP_FUND_ON, _)
    }

    def "turning the fund off and on again each post once, and notify nobody"() {
        given:
        fundRepository.findByGroupId(groupId) >>> [Optional.of(fund(true)), Optional.of(fund(false))]

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: false))
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true))

        then:
        1 * postService.createSystemPost(groupId, ownerId, _ as String, SystemCode.GROUP_FUND_OFF, { it.name != null && it.treasurer == null })
        1 * postService.createSystemPost(groupId, ownerId, _ as String, SystemCode.GROUP_FUND_ON, { it.treasurer != null })
        0 * outbox.record(_, _)
    }

    def "a switch that changes nothing posts nothing"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund(true))

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true))

        then:
        0 * postService.createSystemPost(*_)
    }

    def "the first enable without an opening balance starts at zero"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true, treasurerId: treasurerId))

        then:
        1 * fundRepository.save({ GroupFund f -> f.openingBalance == 0L && f.balance == 0L }) >> { GroupFund f -> f }
    }

    def "the first enable by an admin works like the owner's"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        def state = service.updateFund(groupId, adminId,
                new UpdateGroupFundRequest(enabled: true, treasurerId: treasurerId, openingBalance: 10L))

        then:
        1 * fundRepository.save({ GroupFund f -> f.treasurerId == treasurerId && f.balance == 10L }) >> { GroupFund f -> f }
        state.enabled
    }

    def "the first enable without a Treasurer is a 400 GROUP_FUND_TREASURER_REQUIRED"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_FUND_TREASURER_REQUIRED"
    }

    def "the first enable with a Treasurer who is not a member is refused GROUP_MEMBER_NOT_FOUND"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true, treasurerId: strangerId))

        then:
        def e = thrown(NotFoundException)
        e.errorCode == "GROUP_MEMBER_NOT_FOUND"
        0 * fundRepository.save(_)
    }

    def "the first enable with a deactivated member as Treasurer is refused"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()
        deactivated << memberId

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true, treasurerId: memberId))

        then:
        def e = thrown(NotFoundException)
        e.errorCode == "GROUP_MEMBER_NOT_FOUND"
    }

    def "disabling a fund that was never set up is a 409 GROUP_FUND_NOT_SET_UP"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: false))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "GROUP_FUND_NOT_SET_UP"
    }

    def "an admin can disable and re-enable; the Treasurer, the balance and the extra fields are left alone"() {
        given:
        def existing = fund(true)
        fundRepository.findByGroupId(groupId) >> Optional.of(existing)

        when:
        service.updateFund(groupId, adminId, new UpdateGroupFundRequest(enabled: false))

        then:
        1 * fundRepository.save({ GroupFund f -> !f.enabled && f.treasurerId == treasurerId && f.balance == 500L }) >> { GroupFund f -> f }

        when: "re-enabled with a different treasurerId and opening balance, both ignored"
        existing.enabled = false
        service.updateFund(groupId, adminId, new UpdateGroupFundRequest(enabled: true, treasurerId: memberId, openingBalance: 9L))

        then:
        1 * fundRepository.save({ GroupFund f -> f.enabled && f.treasurerId == treasurerId && f.openingBalance == 500L && f.balance == 500L }) >> { GroupFund f -> f }
    }

    def "setting the switch to the value it already has writes nothing"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund(true))

        when:
        service.updateFund(groupId, ownerId, new UpdateGroupFundRequest(enabled: true))

        then:
        0 * fundRepository.save(_)
    }

    def "a plain member and a non-member cannot switch the fund"() {
        when:
        service.updateFund(groupId, (who == "member" ? memberId : strangerId), new UpdateGroupFundRequest(enabled: true, treasurerId: treasurerId))

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "GROUP_ADMIN_REQUIRED"

        where:
        who << ["member", "stranger"]
    }

    // ─── changeTreasurer ───────────────────────────────────────────────────────

    def "the owner changes the Treasurer: both task halves move for OPEN, DONE and DECLINED, then the fund row is saved and the new Treasurer is told"() {
        given:
        def existing = fund()
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(existing)

        when:
        def state = service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        1 * taskRepository.moveAuthored(groupId, GroupFundTaskKind.IN, treasurerId, memberId,
                [GroupFundTaskStatus.OPEN, GroupFundTaskStatus.DONE, GroupFundTaskStatus.DECLINED], _ as java.time.Instant) >> 2
        1 * taskRepository.moveAssigned(groupId, GroupFundTaskKind.OUT, treasurerId, memberId,
                [GroupFundTaskStatus.OPEN, GroupFundTaskStatus.DONE, GroupFundTaskStatus.DECLINED], _ as java.time.Instant) >> 1
        1 * fundRepository.save({ GroupFund f -> f.treasurerId == memberId }) >> { GroupFund f -> f }
        1 * outbox.record("group.fund.task.transferred", { it.recipientUserId == memberId && it.movedCount == 3 && it.groupId == groupId && it.actorId == ownerId })
        state.treasurerId == memberId
    }

    def "a change that moved no task still tells the new Treasurer they were assigned, and sends no transfer message"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())
        taskRepository.moveAuthored(*_) >> 0
        taskRepository.moveAssigned(*_) >> 0

        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        1 * outbox.record("group.fund.treasurer.assigned", { it.recipientUserId == memberId && it.actorId == ownerId })
        0 * outbox.record("group.fund.task.transferred", _)
    }

    def "a change that moved tasks sends only the transfer message, not a second one"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())
        taskRepository.moveAuthored(*_) >> 1
        taskRepository.moveAssigned(*_) >> 0

        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        1 * outbox.record("group.fund.task.transferred", _)
        0 * outbox.record("group.fund.treasurer.assigned", _)
    }

    def "a Treasurer change is posted in the group with the old and the new Treasurer"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())

        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        1 * postService.createSystemPost(groupId, ownerId, _ as String, SystemCode.GROUP_FUND_TREASURER_CHANGED,
                { it.oldTreasurer == "Name " + treasurerId.toString().take(4) && it.newTreasurer == "Name " + memberId.toString().take(4) && it.name != null })
    }

    def "choosing the same Treasurer posts and notifies nothing"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())

        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: treasurerId))

        then:
        0 * postService.createSystemPost(*_)
        0 * outbox.record(_, _)
    }

    def "changing to the same Treasurer moves nothing"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())

        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: treasurerId))

        then:
        0 * taskRepository._
        0 * fundRepository.save(_)
    }

    def "an admin changes the Treasurer too"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())

        when:
        def state = service.changeTreasurer(groupId, adminId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        1 * taskRepository.moveAuthored(*_) >> 0
        2 * taskRepository.moveAssigned(*_) >> 0
        1 * fundRepository.save({ GroupFund f -> f.treasurerId == memberId }) >> { GroupFund f -> f }
        state.treasurerId == memberId
    }

    def "a plain member and a non-member cannot change the Treasurer"() {
        when:
        service.changeTreasurer(groupId, (who == "member" ? memberId : strangerId),
                new ChangeGroupFundTreasurerRequest(treasurerId: treasurerId))

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "GROUP_ADMIN_REQUIRED"
        0 * taskRepository._

        where:
        who << ["member", "stranger"]
    }

    def "the new Treasurer must be an active member"() {
        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: strangerId))

        then:
        def e = thrown(NotFoundException)
        e.errorCode == "GROUP_MEMBER_NOT_FOUND"
        0 * taskRepository._
    }

    def "changing the Treasurer of a fund never set up is a 409"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.empty()

        when:
        service.changeTreasurer(groupId, ownerId, new ChangeGroupFundTreasurerRequest(treasurerId: memberId))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "GROUP_FUND_NOT_SET_UP"
    }

    // ─── requireMemberMayLeave ─────────────────────────────────────────────────

    def "a member's row is locked before the fund is read"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.empty()

        when:
        service.requireMemberMayLeave(groupId, memberId, false)

        then:
        1 * memberRepository.findByGroupIdAndUserIdForUpdate(groupId, memberId) >>
                Optional.of(GroupMember.builder().groupId(groupId).userId(memberId).roleId(3).build())

        then:
        1 * fundRepository.findByGroupId(groupId) >> Optional.empty()
    }

    def "the Treasurer cannot leave and cannot be removed, with their own code each"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund())

        when:
        service.requireMemberMayLeave(groupId, treasurerId, removal)

        then:
        def e = thrown(ConflictException)
        e.errorCode == code
        0 * taskRepository.existsTaskOfUser(*_)

        where:
        removal | code
        false   | "GROUP_FUND_TREASURER_CANNOT_LEAVE"
        true    | "GROUP_FUND_TREASURER_CANNOT_BE_REMOVED"
    }

    def "a member with an OPEN or DONE task is refused, even when the fund is disabled"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund(false))
        taskRepository.existsTaskOfUser(groupId, memberId, [GroupFundTaskStatus.OPEN, GroupFundTaskStatus.DONE]) >> true

        when:
        service.requireMemberMayLeave(groupId, memberId, false)

        then:
        def e = thrown(ConflictException)
        e.errorCode == "GROUP_FUND_MEMBER_HAS_OPEN_TASKS"
    }

    def "a member with no blocking task, or in a group with no fund, may leave"() {
        given:
        fundRepository.findByGroupId(groupId) >>> [Optional.of(fund()), Optional.empty()]
        taskRepository.existsTaskOfUser(groupId, memberId, _) >> false

        when:
        service.requireMemberMayLeave(groupId, memberId, false)
        service.requireMemberMayLeave(groupId, memberId, true)

        then:
        noExceptionThrown()
    }

    def "a user who is not a member passes the guard untouched (the caller decides what a missing member means)"() {
        when:
        service.requireMemberMayLeave(groupId, strangerId, false)

        then:
        noExceptionThrown()
        0 * fundRepository._
    }
}
