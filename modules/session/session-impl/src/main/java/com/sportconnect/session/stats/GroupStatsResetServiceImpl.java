package com.sportconnect.session.stats;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.group.api.dto.GroupResponse;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.api.dto.GroupStatsResetResponse;
import com.sportconnect.session.api.service.GroupStatsResetService;
import com.sportconnect.session.repository.GroupSessionSettingsRepository;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * {@inheritDoc}
 *
 * <p><b>Who at once.</b> The request takes the group's reset row {@code FOR UPDATE} (made first if missing): that waits for the statistics counts in
 * flight (they hold it shared), and of two requests the second reads {@code PENDING} and answers 409. Nothing is recounted here: the row says
 * {@code PENDING} with the target, and the worker does the rest after the commit.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GroupStatsResetServiceImpl implements GroupStatsResetService {

    private final GroupStatsResetRepository repository;
    private final GroupStatsResetRows rows;
    private final GroupService groupService;
    private final UserService userService;
    private final SportService sportService;
    private final PostService postService;
    private final GroupSessionSettingsRepository settingsRepository;
    private final GroupStatsResetWorker worker;

    private Clock clock = Clock.systemUTC();

    /** Replaceable in tests; not a constructor dependency. */
    void setClock(Clock clock) {
        this.clock = clock;
    }

    @Override
    @Transactional
    public GroupStatsResetResponse requestReset(Long groupId, UUID callerId, LocalDate resetDate) {
        if (!groupService.isGroupActive(groupId)) {
            throw ResourceNotFoundException.coded("GROUP_NOT_FOUND", "Group not found", null);
        }
        if (!groupService.canManageMembers(groupId, callerId)) {
            if (groupService.isGroupMember(groupId, callerId)) {
                throw new ForbiddenException("SESSION_GROUP_ADMIN_REQUIRED", "Only group owners and admins can reset the leaderboard", null);
            }
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can view this group's session settings", null);
        }
        // a deactivated owner or admin is refused here, not only by the request gate
        if (!userService.getActiveUserIds(List.of(callerId)).contains(callerId)) {
            throw new ForbiddenException("SESSION_GROUP_ADMIN_REQUIRED", "Only an active group owner or admin can reset the leaderboard", null);
        }
        GroupResponse group = groupService.getGroup(groupId, callerId);
        if (group.getSportId() == null || !sportService.getStatisticsEnabledSportIds().contains(group.getSportId())) {
            throw new ConflictException("SESSION_GROUP_STATISTICS_NOT_AVAILABLE", "This group's sport does not have statistics switched on", null);
        }
        if (!settingsRepository.existsByGroupIdAndStatisticsEnabledTrue(groupId)) {
            throw new ConflictException("SESSION_GROUP_STATISTICS_OFF", "This group's statistics are switched off", Map.of());
        }
        ZoneId zone = zoneOf(group);
        Instant target = null;
        if (resetDate != null) {
            LocalDate today = LocalDate.now(clock.withZone(zone));
            LocalDate created = group.getCreatedAt() == null ? null : group.getCreatedAt().atZone(zone).toLocalDate();
            if (resetDate.isAfter(today)) {
                throw invalidDate("FUTURE", resetDate);
            }
            if (created != null && resetDate.isBefore(created)) {
                throw invalidDate("BEFORE_GROUP_CREATED", resetDate);
            }
            target = resetDate.atStartOfDay(zone).toInstant();
        }

        try {
            rows.ensure(groupId);
        } catch (DataIntegrityViolationException e) {
            log.info("Group reset row race absorbed: group {}", groupId);
        }
        GroupStatsReset row = repository.findForUpdate(groupId).orElseThrow();
        if (row.getState() == GroupStatsReset.State.PENDING) {
            throw new ConflictException("SESSION_GROUP_RESET_IN_PROGRESS", "The group's leaderboard is being recounted", Map.of());
        }
        boolean clearing = resetDate == null;
        if (row.getState() == GroupStatsReset.State.READY && Objects.equals(row.getAppliedAt(), target)) {
            return toResponse(row, zone);          // nothing changes: no recount, no post
        }
        Instant now = clock.instant();
        boolean afterFailure = row.getState() == GroupStatsReset.State.FAILED;
        row.setState(GroupStatsReset.State.PENDING);
        row.setTargetAt(target);
        row.setClearing(clearing);
        row.setRebuild(afterFailure);          // a failed run left an unknown base: the next one rebuilds
        row.setToken(row.getToken() + 1);
        row.setAttempts(0);
        row.setNextAttemptAt(now);
        row.setCursorUser(null);
        row.setLastError(null);
        row.setUpdatedAt(now);
        repository.save(row);

        String name = actorName(callerId);
        postService.createSystemPost(groupId, groupService.getGroupOwnerId(groupId),
                clearing ? name + " cleared the leaderboard reset" : name + " reset the leaderboard from " + resetDate,
                SystemCode.GROUP_STATS_RESET, new HashMap<>(Map.of("name", name, "date", clearing ? "" : resetDate.toString())));
        log.info("Group {} leaderboard reset requested by {}: {}", groupId, callerId, clearing ? "cleared" : resetDate);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    worker.nudge();
                }
            });
        } else {
            worker.nudge();
        }
        return toResponse(row, zone);
    }

    @Override
    @Transactional(readOnly = true)
    public GroupStatsResetResponse getReset(Long groupId, UUID callerId) {
        GroupResponse group = groupService.getGroup(groupId, callerId);
        ZoneId zone = zoneOrUtc(group);
        GroupStatsReset row = repository.findById(groupId).orElse(null);
        return row == null ? new GroupStatsResetResponse(groupId, null, null, GroupStatsReset.State.READY.name()) : toResponse(row, zone);
    }

    private static GroupStatsResetResponse toResponse(GroupStatsReset row, ZoneId zone) {
        return new GroupStatsResetResponse(row.getGroupId(),
                row.getAppliedAt() == null ? null : row.getAppliedAt().atZone(zone).toLocalDate(),
                row.getTargetAt() == null ? null : row.getTargetAt().atZone(zone).toLocalDate(),
                row.getState().name());
    }

    private String actorName(UUID actorId) {
        UserSummaryResponse actor = userService.getUserSummariesByIds(List.of(actorId)).get(actorId);
        return actor != null ? actor.getFullName() : "A group admin";
    }

    private static BadRequestException invalidDate(String reason, LocalDate date) {
        return new BadRequestException("SESSION_GROUP_RESET_DATE_INVALID",
                "The reset date must be today or earlier, and not before the group was created", Map.of("reason", reason, "date", date.toString()));
    }

    private static ZoneId zoneOf(GroupResponse group) {
        String timezone = group.getTimezone();
        if (timezone == null || timezone.isBlank()) {
            throw new ConflictException("SESSION_SEASON_TIMEZONE_MISSING", "The group's region has no timezone yet", null);
        }
        try {
            return ZoneId.of(timezone);
        } catch (DateTimeException e) {
            throw new ConflictException("SESSION_SEASON_TIMEZONE_MISSING", "The group's timezone is not valid", Map.of("timezone", timezone));
        }
    }

    private static ZoneId zoneOrUtc(GroupResponse group) {
        try {
            return zoneOf(group);
        } catch (ConflictException e) {
            return ZoneId.of("UTC");
        }
    }
}
