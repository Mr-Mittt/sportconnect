package com.sportconnect.group.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.group.api.dto.ChangeGroupFundTreasurerRequest;
import com.sportconnect.group.api.dto.GroupFundPaymentInfoResponse;
import com.sportconnect.group.api.dto.GroupFundStateResponse;
import com.sportconnect.group.api.dto.SetGroupFundPaymentQrRequest;
import com.sportconnect.group.api.dto.UpdateGroupFundPaymentInfoRequest;
import com.sportconnect.group.api.dto.UpdateGroupFundRequest;
import com.sportconnect.group.api.event.GroupFundEventTypes;
import com.sportconnect.group.api.event.GroupFundTaskEvent;
import com.sportconnect.group.api.service.GroupFundService;
import com.sportconnect.group.entity.GroupFund;
import com.sportconnect.group.entity.GroupFundTaskKind;
import com.sportconnect.group.entity.GroupFundTaskStatus;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupRole;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupFundTaskRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.repository.GroupRoleRepository;
import com.sportconnect.group.repository.GroupSettingsRepository;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import org.springframework.context.annotation.Lazy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * B29: the group fund's settings. Written against the repositories (not {@code GroupService}) because {@code GroupServiceImpl}
 * calls {@link #requireMemberMayLeave} from {@code leaveMember} and {@code removeMember}: depending back on it would be a cycle.
 *
 * <p>Concurrency: the Treasurer change and the leave/remove guard both lock the affected member's row first
 * ({@code findByGroupIdAndUserIdForUpdate}), so "make X Treasurer" and "X leaves" run one after the other and the second one
 * re-reads the first one's result. The first enable locks the group's settings row (the same lock {@code enforceMemberCapacity}
 * uses), so two simultaneous first enables cannot both create the row.
 */
@Slf4j
@Service
public class GroupFundServiceImpl implements GroupFundService {

    /** A member holding a task in one of these statuses cannot leave or be removed. */
    static final List<GroupFundTaskStatus> BLOCKING_STATUSES = List.of(GroupFundTaskStatus.OPEN, GroupFundTaskStatus.DONE);

    /**
     * B31: the statuses a Treasurer change moves to the new Treasurer. A declined InFlow is still open to its author (verify with no
     * money, or cancel), so it moves too; it does not block leaving, hence a constant of its own.
     */
    static final List<GroupFundTaskStatus> MOVABLE_STATUSES =
            List.of(GroupFundTaskStatus.OPEN, GroupFundTaskStatus.DONE, GroupFundTaskStatus.DECLINED);

    private final GroupFundRepository groupFundRepository;
    private final GroupFundTaskRepository groupFundTaskRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final GroupRepository groupRepository;
    private final GroupRoleRepository groupRoleRepository;
    private final GroupSettingsRepository groupSettingsRepository;
    private final UserService userService;
    private final GroupOutboxWriter outbox;
    private final PostService postService;
    private final MediaService mediaService;

    /**
     * Explicit constructor because {@code postService} is {@code @Lazy}: PostServiceImpl depends on GroupService, which depends on this
     * service (the leave guard), so eager construction would be a cycle (the same reason as {@code GroupServiceImpl}'s).
     */
    public GroupFundServiceImpl(GroupFundRepository groupFundRepository, GroupFundTaskRepository groupFundTaskRepository,
                                GroupMemberRepository groupMemberRepository, GroupRepository groupRepository,
                                GroupRoleRepository groupRoleRepository, GroupSettingsRepository groupSettingsRepository,
                                UserService userService, GroupOutboxWriter outbox, @Lazy PostService postService,
                                MediaService mediaService) {
        this.groupFundRepository = groupFundRepository;
        this.groupFundTaskRepository = groupFundTaskRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.groupRepository = groupRepository;
        this.groupRoleRepository = groupRoleRepository;
        this.groupSettingsRepository = groupSettingsRepository;
        this.userService = userService;
        this.outbox = outbox;
        this.postService = postService;
        this.mediaService = mediaService;
    }

    @Override
    @Transactional(readOnly = true)
    public GroupFundStateResponse getState(Long groupId, UUID callerId) {
        requireActiveGroup(groupId);
        GroupMember caller = groupMemberRepository.findByGroupIdAndUserId(groupId, callerId)
                .orElseThrow(() -> new ForbiddenException("GROUP_MEMBER_REQUIRED", "Only group members can view the group fund", null));
        return buildState(groupId, callerId, caller, groupFundRepository.findByGroupId(groupId).orElse(null));
    }

    @Override
    @Transactional
    public GroupFundStateResponse updateFund(Long groupId, UUID callerId, UpdateGroupFundRequest request) {
        requireActiveGroup(groupId);
        GroupMember caller = groupMemberRepository.findByGroupIdAndUserId(groupId, callerId).orElse(null);
        if (!isOwnerOrAdmin(caller)) {
            throw new ForbiddenException("GROUP_ADMIN_REQUIRED", "Only group owner or admin can change the group fund", null);
        }
        boolean enable = Boolean.TRUE.equals(request.getEnabled());

        // The first enable creates the row: lock the group's settings row so two of them serialise, then look again.
        GroupFund fund = groupFundRepository.findByGroupId(groupId).orElse(null);
        if (fund == null) {
            groupSettingsRepository.findByGroupIdForUpdate(groupId);
            fund = groupFundRepository.findByGroupId(groupId).orElse(null);
        }

        if (fund == null) {
            if (!enable) {
                throw new ConflictException("GROUP_FUND_NOT_SET_UP", "The group fund has not been set up yet", null);
            }
            if (request.getTreasurerId() == null) {
                throw new BadRequestException("GROUP_FUND_TREASURER_REQUIRED", "Choose a Treasurer to set up the group fund", null);
            }
            requireActiveMemberLocked(groupId, request.getTreasurerId());
            long opening = request.getOpeningBalance() == null ? 0L : request.getOpeningBalance();
            fund = groupFundRepository.save(GroupFund.builder()
                    .groupId(groupId)
                    .enabled(true)
                    .treasurerId(request.getTreasurerId())
                    .openingBalance(opening)
                    .balance(opening)
                    .build());
            announceSwitch(groupId, callerId, true, fund.getTreasurerId());
            // The first enable names a Treasurer: tell them (nothing when they set themselves up).
            recordTreasurerAssigned(groupId, callerId, fund.getTreasurerId());
            log.info("Group {} fund set up by {}: Treasurer {}, opening balance {}", groupId, callerId, fund.getTreasurerId(), opening);
        } else if (fund.isEnabled() != enable) {
            fund.setEnabled(enable);
            groupFundRepository.save(fund);
            announceSwitch(groupId, callerId, enable, fund.getTreasurerId());
            log.info("Group {} fund {} by {}", groupId, enable ? "enabled" : "disabled", callerId);
        }
        return buildState(groupId, callerId, caller, fund);
    }

    @Override
    @Transactional
    public GroupFundStateResponse changeTreasurer(Long groupId, UUID callerId, ChangeGroupFundTreasurerRequest request) {
        requireActiveGroup(groupId);
        GroupMember caller = groupMemberRepository.findByGroupIdAndUserId(groupId, callerId).orElse(null);
        if (!isOwnerOrAdmin(caller)) {
            throw new ForbiddenException("GROUP_ADMIN_REQUIRED", "Only group owner or admin can change the Treasurer", null);
        }
        UUID newId = request.getTreasurerId();
        // Lock order: the new Treasurer's member row (the leave guard's lock), then the fund row.
        requireActiveMemberLocked(groupId, newId);
        GroupFund fund = groupFundRepository.findByGroupIdForUpdate(groupId)
                .orElseThrow(() -> new ConflictException("GROUP_FUND_NOT_SET_UP", "The group fund has not been set up yet", null));

        UUID oldId = fund.getTreasurerId();
        if (!oldId.equals(newId)) {
            Instant now = Instant.now();
            int movedIn = groupFundTaskRepository.moveAuthored(groupId, GroupFundTaskKind.IN, oldId, newId, MOVABLE_STATUSES, now);
            // the requests AND the contributions the old Treasurer was the assignee of: both wait for the Treasurer's answer
            int movedOut = groupFundTaskRepository.moveAssigned(groupId, GroupFundTaskKind.OUT, oldId, newId, MOVABLE_STATUSES, now)
                    + groupFundTaskRepository.moveAssigned(groupId, GroupFundTaskKind.CONTRIBUTION, oldId, newId, MOVABLE_STATUSES, now);
            fund.setTreasurerId(newId);
            groupFundRepository.save(fund);
            if (movedIn + movedOut > 0 && !newId.equals(callerId)) {
                // B31: tell the new Treasurer what they inherited, in this transaction (nothing when they did it themselves)
                outbox.record(GroupFundEventTypes.TASK_TRANSFERRED, GroupFundTaskEvent.builder()
                        .groupId(groupId).actorId(callerId).recipientUserId(newId).movedCount(movedIn + movedOut).build());
            } else if (movedIn + movedOut == 0) {
                // Nothing moved, so no transfer message: the new Treasurer still hears that they were made the Treasurer.
                recordTreasurerAssigned(groupId, callerId, newId);
            }
            announceTreasurerChanged(groupId, callerId, oldId, newId);
            log.info("Group {} fund Treasurer changed {} -> {} by {} ({} InFlows and {} OutFlow requests moved)",
                    groupId, oldId, newId, callerId, movedIn, movedOut);
        }
        return buildState(groupId, callerId, caller, fund);
    }

    @Override
    @Transactional
    public GroupFundStateResponse setPaymentInfo(Long groupId, UUID callerId, UpdateGroupFundPaymentInfoRequest request) {
        GroupMember caller = requireMember(groupId, callerId);
        GroupFund fund = lockFundForTreasurer(groupId, callerId);
        // clean every field first: a too-long value refuses the whole request, nothing is half written
        String bank = GroupFundPaymentText.singleLine(GroupFundPaymentText.BANK_NAME, request.getBankName(), GroupFundPaymentText.BANK_NAME_MAX);
        String number = GroupFundPaymentText.singleLine(GroupFundPaymentText.ACCOUNT_NUMBER, request.getAccountNumber(), GroupFundPaymentText.ACCOUNT_NUMBER_MAX);
        String holder = GroupFundPaymentText.singleLine(GroupFundPaymentText.ACCOUNT_HOLDER, request.getAccountHolder(), GroupFundPaymentText.ACCOUNT_HOLDER_MAX);
        String note = GroupFundPaymentText.multiLine(GroupFundPaymentText.NOTE, request.getNote(), GroupFundPaymentText.NOTE_MAX);
        fund.setPaymentBankName(bank);
        fund.setPaymentAccountNumber(number);
        fund.setPaymentAccountHolder(holder);
        fund.setPaymentNote(note);
        stampPaymentInfo(fund, callerId);
        groupFundRepository.save(fund);
        // never the values: an account number is personal data
        log.info("Group {} fund payment details set by Treasurer {} (bank {}, number {}, holder {}, note {})", groupId, callerId,
                bank != null, number != null, holder != null, note != null);
        return buildState(groupId, callerId, caller, fund);
    }

    @Override
    @Transactional
    public GroupFundStateResponse setPaymentQr(Long groupId, UUID callerId, SetGroupFundPaymentQrRequest request) {
        GroupMember caller = requireMember(groupId, callerId);
        GroupFund fund = lockFundForTreasurer(groupId, callerId);
        UUID mediaId = request.getMediaId();
        if (!mediaId.equals(fund.getPaymentQrMediaId())) {
            // claim and release join this transaction, so a failure after them undoes both
            mediaService.claim(mediaId, callerId, MediaPurpose.GROUP_FUND_QR);
            if (fund.getPaymentQrMediaId() != null) {
                mediaService.release(fund.getPaymentQrMediaId());
            }
            fund.setPaymentQrMediaId(mediaId);
            stampPaymentInfo(fund, callerId);
            groupFundRepository.save(fund);
            log.info("Group {} fund payment QR set by Treasurer {}", groupId, callerId);
        }
        return buildState(groupId, callerId, caller, fund);
    }

    @Override
    @Transactional
    public GroupFundStateResponse removePaymentQr(Long groupId, UUID callerId) {
        GroupMember caller = requireMember(groupId, callerId);
        GroupFund fund = lockFundForTreasurer(groupId, callerId);
        if (fund.getPaymentQrMediaId() != null) {
            mediaService.release(fund.getPaymentQrMediaId());
            fund.setPaymentQrMediaId(null);
            stampPaymentInfo(fund, callerId);
            groupFundRepository.save(fund);
            log.info("Group {} fund payment QR removed by Treasurer {}", groupId, callerId);
        }
        return buildState(groupId, callerId, caller, fund);
    }

    /** 404 GROUP_NOT_FOUND, then 403 GROUP_MEMBER_REQUIRED. */
    private GroupMember requireMember(Long groupId, UUID callerId) {
        requireActiveGroup(groupId);
        return groupMemberRepository.findByGroupIdAndUserId(groupId, callerId)
                .orElseThrow(() -> new ForbiddenException("GROUP_MEMBER_REQUIRED", "Only group members can view the group fund", null));
    }

    /**
     * B37: the fund row, locked, for a write by its Treasurer. 409 GROUP_FUND_NOT_SET_UP when there is none, then 403
     * GROUP_FUND_TREASURER_ONLY for anyone but the Treasurer or a deactivated caller (checked explicitly, not left to the request
     * filter). The Treasurer is read <b>under the lock</b>: {@link #changeTreasurer} takes the same lock, so an old Treasurer's edit
     * racing a change reads the new Treasurer and loses. The member row is never locked here (lock order stays member, then fund).
     */
    private GroupFund lockFundForTreasurer(Long groupId, UUID callerId) {
        GroupFund fund = groupFundRepository.findByGroupIdForUpdate(groupId)
                .orElseThrow(() -> new ConflictException("GROUP_FUND_NOT_SET_UP", "The group fund has not been set up yet", null));
        if (!callerId.equals(fund.getTreasurerId()) || !userService.getActiveUserIds(List.of(callerId)).contains(callerId)) {
            throw new ForbiddenException("GROUP_FUND_TREASURER_ONLY", "Only the group fund's Treasurer can change its payment details", null);
        }
        return fund;
    }

    private static void stampPaymentInfo(GroupFund fund, UUID callerId) {
        fund.setPaymentUpdatedBy(callerId);
        fund.setPaymentUpdatedAt(Instant.now());
    }

    @Override
    @Transactional
    public void requireMemberMayLeave(Long groupId, UUID memberId, boolean removal) {
        // Same lock as changeTreasurer, taken before anything is read, so the two cannot interleave.
        Optional<GroupMember> member = groupMemberRepository.findByGroupIdAndUserIdForUpdate(groupId, memberId);
        if (member.isEmpty()) {
            return;
        }
        Optional<GroupFund> fund = groupFundRepository.findByGroupId(groupId);
        if (fund.isEmpty()) {
            return;
        }
        if (memberId.equals(fund.get().getTreasurerId())) {
            if (removal) {
                throw new ConflictException("GROUP_FUND_TREASURER_CANNOT_BE_REMOVED",
                        "The Treasurer of the group fund cannot be removed. Change the Treasurer first.", null);
            }
            throw new ConflictException("GROUP_FUND_TREASURER_CANNOT_LEAVE",
                    "The Treasurer of the group fund cannot leave. Ask the owner or an admin to change the Treasurer first.", null);
        }
        if (groupFundTaskRepository.existsTaskOfUser(groupId, memberId, BLOCKING_STATUSES)) {
            throw new ConflictException("GROUP_FUND_MEMBER_HAS_OPEN_TASKS",
                    "This member still has open group fund tasks", null);
        }
    }

    // ---------------------------------------------------------------- helpers

    private void requireActiveGroup(Long groupId) {
        if (!groupRepository.existsByIdAndIsActiveTrue(groupId)) {
            throw new NotFoundException("GROUP_NOT_FOUND", "Group not found", null);
        }
    }

    /** The new Treasurer is told once, in the caller's transaction, never when they made themselves the Treasurer. */
    private void recordTreasurerAssigned(Long groupId, UUID callerId, UUID treasurerId) {
        if (treasurerId.equals(callerId)) {
            return;
        }
        outbox.record(GroupFundEventTypes.TREASURER_ASSIGNED, GroupFundTaskEvent.builder()
                .groupId(groupId).actorId(callerId).recipientUserId(treasurerId).build());
    }

    /** The group post "X turned the group fund on/off" (a {@code GROUP_SYSTEM} post, written like the statistics switch's). */
    private void announceSwitch(Long groupId, UUID callerId, boolean on, UUID treasurerId) {
        Map<UUID, UserSummaryResponse> names = userService.getUserSummariesByIds(List.of(callerId, treasurerId));
        String name = displayName(names, callerId);
        Map<String, String> params = new HashMap<>();
        params.put("name", name);
        if (on) {
            String treasurer = displayName(names, treasurerId);
            params.put("treasurer", treasurer);
            postSystem(groupId, SystemCode.GROUP_FUND_ON, name + " turned on the group fund. The Treasurer is " + treasurer, params);
        } else {
            postSystem(groupId, SystemCode.GROUP_FUND_OFF, name + " turned off the group fund", params);
        }
    }

    private void announceTreasurerChanged(Long groupId, UUID callerId, UUID oldId, UUID newId) {
        Map<UUID, UserSummaryResponse> names = userService.getUserSummariesByIds(List.of(callerId, oldId, newId));
        String name = displayName(names, callerId);
        String oldName = displayName(names, oldId);
        String newName = displayName(names, newId);
        Map<String, String> params = new HashMap<>();
        params.put("name", name);
        params.put("oldTreasurer", oldName);
        params.put("newTreasurer", newName);
        postSystem(groupId, SystemCode.GROUP_FUND_TREASURER_CHANGED,
                name + " changed the Treasurer of the group fund from " + oldName + " to " + newName, params);
    }

    private static String displayName(Map<UUID, UserSummaryResponse> names, UUID userId) {
        UserSummaryResponse summary = names.get(userId);
        return summary == null ? "" : summary.getFullName();
    }

    /** Authored by the group's current owner, like every server-written group post (there is no system user). */
    private void postSystem(Long groupId, SystemCode code, String content, Map<String, String> params) {
        GroupRole ownerRole = groupRoleRepository.findByRoleName("group_owner")
                .orElseThrow(() -> new NotFoundException("Group owner role not found"));
        UUID ownerId = groupMemberRepository.findByGroupIdAndRoleId(groupId, ownerRole.getId()).stream()
                .findFirst().map(GroupMember::getUserId)
                .orElseThrow(() -> new NotFoundException("Group owner not found"));
        postService.createSystemPost(groupId, ownerId, content, code, params);
    }

    /** Locks the membership row of the would-be Treasurer and requires it to exist and belong to an active account. */
    private void requireActiveMemberLocked(Long groupId, UUID userId) {
        groupMemberRepository.findByGroupIdAndUserIdForUpdate(groupId, userId)
                .orElseThrow(() -> new NotFoundException("GROUP_MEMBER_NOT_FOUND", "Member not found", null));
        Set<UUID> active = userService.getActiveUserIds(List.of(userId));
        if (!active.contains(userId)) {
            throw new NotFoundException("GROUP_MEMBER_NOT_FOUND", "Member not found", null);
        }
    }

    private boolean isOwnerOrAdmin(GroupMember member) {
        return member != null && (hasRole(member, "group_owner") || hasRole(member, "group_admin"));
    }

    private boolean hasRole(GroupMember member, String roleName) {
        return groupRoleRepository.findByRoleName(roleName)
                .map(GroupRole::getId)
                .map(id -> id.equals(member.getRoleId()))
                .orElse(false);
    }

    /**
     * The state for the caller. A plain member sees nothing of a disabled fund beyond {@code enabled = false}; the Treasurer's name is a
     * display lookup (a deactivated Treasurer keeps their real name).
     */
    private GroupFundStateResponse buildState(Long groupId, UUID callerId, GroupMember caller, GroupFund fund) {
        boolean ownerOrAdmin = isOwnerOrAdmin(caller);
        if (fund == null) {
            return GroupFundStateResponse.builder().ownerOrAdmin(ownerOrAdmin).build();
        }
        boolean treasurer = callerId.equals(fund.getTreasurerId());
        if (!fund.isEnabled() && !ownerOrAdmin) {
            // B37: a plain member sees nothing of a disabled fund; the Treasurer still gets the payment details (and only those)
            return GroupFundStateResponse.builder().setUp(true).enabled(false).ownerOrAdmin(false).treasurer(treasurer)
                    .paymentInfo(treasurer ? paymentInfoOf(fund, Map.of()) : null).build();
        }
        // one display lookup for the Treasurer and whoever set the payment details (a deactivated person keeps their real name)
        List<UUID> nameIds = fund.getPaymentUpdatedBy() == null || fund.getPaymentUpdatedBy().equals(fund.getTreasurerId())
                ? List.of(fund.getTreasurerId()) : List.of(fund.getTreasurerId(), fund.getPaymentUpdatedBy());
        Map<UUID, UserSummaryResponse> names = userService.getUserSummariesByIds(nameIds);
        UserSummaryResponse treasurerSummary = names.get(fund.getTreasurerId());
        return GroupFundStateResponse.builder()
                .setUp(true)
                .enabled(fund.isEnabled())
                .treasurerId(fund.getTreasurerId())
                .treasurerName(treasurerSummary == null ? null : treasurerSummary.getFullName())
                .currency(fund.getCurrency())
                .openingBalance(fund.getOpeningBalance())
                .balance(fund.getBalance())
                .ownerOrAdmin(ownerOrAdmin)
                .treasurer(treasurer)
                .paymentInfo(paymentInfoOf(fund, names))
                .build();
    }

    /**
     * B37: the details as a reader gets them, or null when nothing is set. The QR is one {@code getUrls} call for the one picture (a
     * signed, expiring URL, never stored); {@code names} may be empty (the disabled-fund Treasurer view), then the name is looked up.
     */
    private GroupFundPaymentInfoResponse paymentInfoOf(GroupFund fund, Map<UUID, UserSummaryResponse> names) {
        UUID qr = fund.getPaymentQrMediaId();
        if (qr == null && fund.getPaymentBankName() == null && fund.getPaymentAccountNumber() == null
                && fund.getPaymentAccountHolder() == null && fund.getPaymentNote() == null) {
            return null;
        }
        String qrUrl = qr == null ? null : mediaService.getUrls(List.of(qr)).get(qr);
        UUID updatedBy = fund.getPaymentUpdatedBy();
        UserSummaryResponse updater = null;
        if (updatedBy != null) {
            updater = names.containsKey(updatedBy) ? names.get(updatedBy)
                    : userService.getUserSummariesByIds(List.of(updatedBy)).get(updatedBy);
        }
        return GroupFundPaymentInfoResponse.builder()
                .bankName(fund.getPaymentBankName())
                .accountNumber(fund.getPaymentAccountNumber())
                .accountHolder(fund.getPaymentAccountHolder())
                .note(fund.getPaymentNote())
                .qrUrl(qrUrl)
                .updatedById(updatedBy)
                .updatedByName(updater == null ? null : updater.getFullName())
                .updatedAt(fund.getPaymentUpdatedAt())
                .build();
    }
}
