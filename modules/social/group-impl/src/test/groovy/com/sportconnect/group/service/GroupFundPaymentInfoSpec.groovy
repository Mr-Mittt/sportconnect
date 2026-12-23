package com.sportconnect.group.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.group.api.dto.SetGroupFundPaymentQrRequest
import com.sportconnect.group.api.dto.UpdateGroupFundPaymentInfoRequest
import com.sportconnect.group.entity.GroupFund
import com.sportconnect.group.entity.GroupMember
import com.sportconnect.group.entity.GroupRole
import com.sportconnect.group.repository.GroupFundRepository
import com.sportconnect.group.repository.GroupFundTaskRepository
import com.sportconnect.group.repository.GroupMemberRepository
import com.sportconnect.group.repository.GroupRepository
import com.sportconnect.group.repository.GroupRoleRepository
import com.sportconnect.group.repository.GroupSettingsRepository
import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.service.MediaService
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject

import java.time.Instant

/** B37: the Treasurer's payment details, with every collaborator mocked (the real pipeline is GroupFundPaymentInfoIntegrationTest). */
class GroupFundPaymentInfoSpec extends Specification {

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
    UUID treasurerId = UUID.randomUUID()
    UUID memberId = UUID.randomUUID()
    UUID strangerId = UUID.randomUUID()
    Set<UUID> deactivated = [] as Set
    Map<UUID, String> urls = [:]

    GroupRole ownerRole = GroupRole.builder().id(1).roleName("group_owner").build()
    GroupRole memberRole = GroupRole.builder().id(3).roleName("group_member").build()

    def setup() {
        groupRepository.existsByIdAndIsActiveTrue(groupId) >> true
        roleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        roleRepository.findByRoleName("group_admin") >> Optional.of(GroupRole.builder().id(2).roleName("group_admin").build())
        roleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        [(ownerId): ownerRole, (treasurerId): memberRole, (memberId): memberRole].each { id, role ->
            memberRepository.findByGroupIdAndUserId(groupId, id) >>
                    Optional.of(GroupMember.builder().groupId(groupId).userId(id).roleId(role.id).build())
        }
        memberRepository.findByGroupIdAndUserId(groupId, strangerId) >> Optional.empty()
        mediaService.getUrls(_) >> { urls }
        userService.getActiveUserIds(_) >> { args -> args[0].findAll { !deactivated.contains(it) } as Set }
        userService.getUserSummariesByIds(_) >> { args ->
            args[0].collectEntries { [(it): UserSummaryResponse.builder().id(it).fullName("Name " + it.toString().take(4)).build()] }
        }
    }

    private GroupFund fund(Map extra = [:]) {
        def f = GroupFund.builder().id(1L).groupId(groupId).enabled(true).treasurerId(treasurerId).openingBalance(0).balance(0).build()
        extra.each { k, v -> f."$k" = v }
        f
    }

    private UpdateGroupFundPaymentInfoRequest text(String bank = "VCB", String number = "0123", String holder = "A", String note = "n") {
        UpdateGroupFundPaymentInfoRequest.builder().bankName(bank).accountNumber(number).accountHolder(holder).note(note).build()
    }

    // ─── setPaymentInfo ────────────────────────────────────────────────────────

    def "the Treasurer replaces the four fields, stamped with who and when, and the state carries them"() {
        given:
        def stored = fund()
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)

        when:
        def before = Instant.now()
        def state = service.setPaymentInfo(groupId, treasurerId, text("  Vietcombank ", "0123 456", "NGUYEN VAN A", "Write GROUP 7"))

        then:
        1 * fundRepository.save(stored) >> stored
        stored.paymentBankName == "Vietcombank"
        stored.paymentAccountNumber == "0123 456"
        stored.paymentAccountHolder == "NGUYEN VAN A"
        stored.paymentNote == "Write GROUP 7"
        stored.paymentUpdatedBy == treasurerId
        !stored.paymentUpdatedAt.isBefore(before)
        state.paymentInfo.bankName == "Vietcombank"
        state.paymentInfo.updatedById == treasurerId
        state.paymentInfo.updatedByName.startsWith("Name ")
        state.treasurer
    }

    def "a blank field empties it, and all four blank leaves no payment info in the state"() {
        given:
        def stored = fund(paymentBankName: "VCB", paymentAccountNumber: "1", paymentAccountHolder: "A", paymentNote: "n")
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)

        when:
        def state = service.setPaymentInfo(groupId, treasurerId, text("  ", null, "", "\n"))

        then:
        stored.paymentBankName == null && stored.paymentAccountNumber == null
        stored.paymentAccountHolder == null && stored.paymentNote == null
        state.paymentInfo == null
    }

    def "a too-long value refuses the whole request and nothing is saved"() {
        given:
        def stored = fund(paymentBankName: "OLD")
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)

        when:
        service.setPaymentInfo(groupId, treasurerId, text("VCB", "1" * 51, "A", "n"))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_FUND_PAYMENT_FIELD_TOO_LONG"
        e.errorParams.field == "accountNumber"
        0 * fundRepository.save(_)
        stored.paymentBankName == "OLD"
        stored.paymentUpdatedBy == null
    }

    def "only the Treasurer may write: the owner, a member and a stranger are refused, in the documented order"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())

        when:
        service.setPaymentInfo(groupId, [owner: ownerId, member: memberId, stranger: strangerId][who], text())

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == code
        0 * fundRepository.save(_)

        where:
        who        | code
        "owner"    | "GROUP_FUND_TREASURER_ONLY"
        "member"   | "GROUP_FUND_TREASURER_ONLY"
        "stranger" | "GROUP_MEMBER_REQUIRED"
    }

    def "no fund is GROUP_FUND_NOT_SET_UP, checked after membership and before the Treasurer rule"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.empty()

        when:
        service.setPaymentInfo(groupId, memberId, text())

        then:
        thrown(ConflictException)
    }

    def "a deactivated Treasurer is refused even though they are still the Treasurer"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())
        deactivated << treasurerId

        when:
        service.setPaymentInfo(groupId, treasurerId, text())

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "GROUP_FUND_TREASURER_ONLY"
        0 * fundRepository.save(_)
    }

    def "an unknown group is 404 before anything else"() {
        given:
        def other = 99L
        groupRepository.existsByIdAndIsActiveTrue(other) >> false

        when:
        service.setPaymentInfo(other, treasurerId, text())

        then:
        thrown(NotFoundException)
        0 * fundRepository._
    }

    def "the fund is read through the row lock and the Treasurer is checked on that locked row"() {
        when:
        service.setPaymentInfo(groupId, treasurerId, text())

        then:
        1 * fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund())
        0 * fundRepository.findByGroupId(_)
        0 * memberRepository.findByGroupIdAndUserIdForUpdate(_, _)
    }

    // ─── setPaymentQr / removePaymentQr ────────────────────────────────────────

    def "a new picture is claimed for the caller with the QR purpose, then stored and stamped"() {
        given:
        def stored = fund()
        def media = UUID.randomUUID()
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)

        when:
        def state = service.setPaymentQr(groupId, treasurerId, SetGroupFundPaymentQrRequest.builder().mediaId(media).build())

        then:
        1 * mediaService.claim(media, treasurerId, MediaPurpose.GROUP_FUND_QR)
        0 * mediaService.release(_)
        stored.paymentQrMediaId == media
        stored.paymentUpdatedBy == treasurerId
        1 * fundRepository.save(stored) >> stored
        1 * mediaService.getUrls([media]) >> [(media): "https://signed/qr"]
        state.paymentInfo.qrUrl == "https://signed/qr"
    }

    def "replacing a picture claims the new one and releases the old one, in that order"() {
        given:
        def old = UUID.randomUUID()
        def fresh = UUID.randomUUID()
        def stored = fund(paymentQrMediaId: old)
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)

        when:
        service.setPaymentQr(groupId, treasurerId, SetGroupFundPaymentQrRequest.builder().mediaId(fresh).build())

        then:
        1 * mediaService.claim(fresh, treasurerId, MediaPurpose.GROUP_FUND_QR)

        then:
        1 * mediaService.release(old)
        stored.paymentQrMediaId == fresh
    }

    def "the same picture again changes nothing and claims nothing"() {
        given:
        def same = UUID.randomUUID()
        def stored = fund(paymentQrMediaId: same)
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)

        when:
        service.setPaymentQr(groupId, treasurerId, SetGroupFundPaymentQrRequest.builder().mediaId(same).build())

        then:
        0 * mediaService.claim(*_)
        0 * mediaService.release(_)
        0 * fundRepository.save(_)
        stored.paymentUpdatedBy == null
    }

    def "a refused claim stores nothing (the media code reaches the caller)"() {
        given:
        def stored = fund()
        def media = UUID.randomUUID()
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(stored)
        mediaService.claim(media, treasurerId, MediaPurpose.GROUP_FUND_QR) >> { throw new NotFoundException("MEDIA_NOT_FOUND", "no", null) }

        when:
        service.setPaymentQr(groupId, treasurerId, SetGroupFundPaymentQrRequest.builder().mediaId(media).build())

        then:
        thrown(NotFoundException)
        stored.paymentQrMediaId == null
        0 * fundRepository.save(_)
    }

    def "only the Treasurer may attach or remove a picture; nothing is claimed or released for anyone else"() {
        given:
        fundRepository.findByGroupIdForUpdate(groupId) >> Optional.of(fund(paymentQrMediaId: UUID.randomUUID()))

        when:
        service.setPaymentQr(groupId, ownerId, SetGroupFundPaymentQrRequest.builder().mediaId(UUID.randomUUID()).build())

        then:
        thrown(ForbiddenException)

        when:
        service.removePaymentQr(groupId, memberId)

        then:
        thrown(ForbiddenException)
        0 * mediaService.claim(*_)
        0 * mediaService.release(_)
    }

    def "removing releases the picture, clears it and stamps; removing when none is stored is a no-op"() {
        given:
        def old = UUID.randomUUID()
        def withQr = fund(paymentQrMediaId: old)
        def without = fund()
        fundRepository.findByGroupIdForUpdate(groupId) >>> [Optional.of(withQr), Optional.of(without)]

        when:
        service.removePaymentQr(groupId, treasurerId)

        then:
        1 * mediaService.release(old)
        withQr.paymentQrMediaId == null
        withQr.paymentUpdatedBy == treasurerId
        1 * fundRepository.save(withQr) >> withQr

        when:
        service.removePaymentQr(groupId, treasurerId)

        then:
        0 * mediaService.release(_)
        0 * fundRepository.save(_)
        without.paymentUpdatedBy == null
    }

    // ─── the state ─────────────────────────────────────────────────────────────

    def "a member reads the details of an enabled fund; a fund with none shows payment info null"() {
        given:
        def media = UUID.randomUUID()
        fundRepository.findByGroupId(groupId) >>> [
                Optional.of(fund(paymentBankName: "VCB", paymentQrMediaId: media, paymentUpdatedBy: treasurerId)),
                Optional.of(fund())]
        urls[media] = "https://signed/qr"

        when:
        def withDetails = service.getState(groupId, memberId)
        def without = service.getState(groupId, memberId)

        then:
        withDetails.paymentInfo.bankName == "VCB"
        withDetails.paymentInfo.qrUrl == "https://signed/qr"
        without.paymentInfo == null
    }

    def "a disabled fund: a plain member sees no details, the Treasurer sees only the details"() {
        given:
        fundRepository.findByGroupId(groupId) >> Optional.of(fund(enabled: false, paymentBankName: "VCB", paymentUpdatedBy: treasurerId))

        when:
        def asMember = service.getState(groupId, memberId)
        def asTreasurer = service.getState(groupId, treasurerId)
        def asOwner = service.getState(groupId, ownerId)

        then:
        asMember.paymentInfo == null
        asTreasurer.paymentInfo.bankName == "VCB"
        asTreasurer.treasurerId == null && asTreasurer.balance == null
        asOwner.paymentInfo.bankName == "VCB" && asOwner.balance == 0L
    }

    def "names come from one batch lookup (the Treasurer and the person who set the details), and a picture costs one URL call"() {
        given:
        def previous = UUID.randomUUID()
        def media = UUID.randomUUID()
        fundRepository.findByGroupId(groupId) >> Optional.of(fund(paymentBankName: "VCB", paymentQrMediaId: media, paymentUpdatedBy: previous))

        when:
        def state = service.getState(groupId, memberId)

        then:
        1 * userService.getUserSummariesByIds({ it as Set == [treasurerId, previous] as Set }) >> [
                (treasurerId): UserSummaryResponse.builder().id(treasurerId).fullName("The Treasurer").build(),
                (previous): UserSummaryResponse.builder().id(previous).fullName("Previous Treasurer").build()]
        1 * mediaService.getUrls([media]) >> [(media): "u"]
        state.treasurerName == "The Treasurer"
        state.paymentInfo.updatedByName == "Previous Treasurer"
        state.paymentInfo.updatedById == previous
    }
}
