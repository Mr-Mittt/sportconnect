package com.sportconnect.session.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.group.api.dto.GroupResponse;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.location.api.dto.LocationResponse;
import com.sportconnect.location.api.service.LocationService;
import com.sportconnect.session.access.SessionDetailGate;
import com.sportconnect.session.access.SessionGate;
import com.sportconnect.session.access.SessionShareGate;
import com.sportconnect.session.api.dto.CancelSessionRequest;
import com.sportconnect.session.api.dto.CreateSessionRequest;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.GroupAudience;
import com.sportconnect.session.api.dto.GroupSessionHistoryDatesResponse;
import com.sportconnect.session.api.dto.ParticipantAction;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.RejectParticipantRequest;
import com.sportconnect.session.api.dto.SessionDiscoverDateCount;
import com.sportconnect.session.api.dto.SessionDiscoverDateCountsResponse;
import com.sportconnect.session.api.dto.SessionHistoryDateCount;
import com.sportconnect.session.api.dto.SessionHistoryDatesResponse;
import com.sportconnect.session.api.dto.SessionParticipantResponse;
import com.sportconnect.session.api.dto.ThreadPersonResponse;
import com.sportconnect.session.api.dto.SessionResponse;
import com.sportconnect.session.api.dto.SessionShareResponse;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.api.dto.ShareSessionRequest;
import com.sportconnect.session.api.dto.StartTimeFilter;
import com.sportconnect.session.api.dto.UpdateSessionRequest;
import com.sportconnect.session.api.event.SessionCommentCreatedEvent;
import com.sportconnect.session.api.event.SessionGroupCancelledEvent;
import com.sportconnect.session.api.event.SessionGroupCreatedEvent;
import com.sportconnect.session.api.event.SessionInvitationCreatedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestApprovedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestCreatedEvent;
import com.sportconnect.session.api.event.SessionJoinRequestRejectedEvent;
import com.sportconnect.session.api.event.SessionParticipantJoinedEvent;
import com.sportconnect.session.api.event.SessionParticipantLeftEvent;
import com.sportconnect.session.api.event.SessionShareCreatedEvent;
import com.sportconnect.session.api.event.SessionCommentLikeRemovedEvent;
import com.sportconnect.session.api.event.SessionCommentLikedEvent;
import com.sportconnect.session.api.event.SessionLikeRemovedEvent;
import com.sportconnect.session.api.event.SessionLikedEvent;
import com.sportconnect.session.api.event.SessionUpdatedEvent;
import com.sportconnect.session.api.service.SessionService;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionOutboxEvent;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.repository.SessionRepository.SessionDateCountProjection;
import com.sportconnect.session.reminder.SessionReminderMatchRequested;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import com.sportconnect.social.post.api.dto.PostLikeInfoResponse;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.dto.SystemSessionCommentRequest;
import com.sportconnect.social.post.api.service.CommentService;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.sport.api.dto.SportResponse;
import com.sportconnect.sport.api.dto.UserSportProfileResponse;
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Slf4j
@Service
@RequiredArgsConstructor
public class SessionServiceImpl implements SessionService {

    private final SessionRepository sessionRepository;
    private final SessionParticipantRepository sessionParticipantRepository;
    // SESSION-38: as of GroupServiceImpl's new (@Lazy) sessionService field, this IS one side of a
    // real bidirectional dependency (GroupServiceImpl -> SessionService -> SessionServiceImpl ->
    // GroupService -> GroupServiceImpl) — same shape as postService below. @Lazy isn't needed on
    // *this* field specifically only because the cycle is already broken on group-impl's side; only
    // one side of a cycle needs to defer resolution for Spring to start cleanly.
    private final GroupService groupService;
    private final LocationService locationService;
    private final UserService userService;
    // SESSION-66: the caller's friends, for the share check (user-api is one-way; user-impl has no dependency back here)
    private final UserFriendService userFriendService;
    private final SportService sportService;
    private final UserSportProfileService userSportProfileService;
    // SESSION-10/A17: session-impl -> post-api is one-way — post-impl has no dependency back on
    // session-api (PostGate makes SESSION_POST unconditionally unavailable via /api/posts/**), so
    // there's no circular bean dependency here and no @Lazy needed, unlike GroupServiceImpl's own
    // postService field (which mirrors group-impl <-> post-impl's real bidirectional dependency).
    private final PostService postService;
    private final CommentService commentService;
    private final SessionGate sessionGate;
    private final SessionDetailGate sessionDetailGate;
    private final SessionShareGate sessionShareGate;
    private final SessionOutboxEventRepository sessionOutboxEventRepository;
    private final SessionOutboxWriter sessionOutboxWriter;
    // SESSION-23, extracted by SESSION-GROUP-4: the session attribute filter, shared with the group recurrence configurations.
    private final SessionAttributeResolver attributeResolver;
    // SESSION-GROUP-5: who to tell about a group session (shared with the generator) and the generation trigger events.
    private final GroupSessionRecipients groupRecipients;
    private final ApplicationEventPublisher eventPublisher;
    // The viewer's zone as a name the database knows (Asia/Saigon is a name Java accepts and PostgreSQL on Debian 13 does not).
    private final SqlZoneResolver sqlZones;

    /** SESSION-65 — a {@code JOINED} participant may leave only until this long before {@code scheduledStart}.
     * The client mirrors the number ({@code LEAVE_CUTOFF_MINUTES} in {@code leaveCutoff.ts}); this is the authority. */
    static final Duration LEAVE_CUTOFF = Duration.ofMinutes(15);

    /** Replaceable in tests (same pattern as {@code SessionRecordServiceImpl}); not a constructor dependency. */
    private Clock clock = Clock.systemUTC();

    /** SESSION-27 — the session/participant-status populations getUpcomingSessions/
     * getSessionHistory(Dates) query against. Native-query variants need the enum names as
     * plain strings (no @Enumerated context to bind a Java enum directly). */
    private static final List<SessionStatus> UPCOMING_SESSION_STATUSES =
            List.of(SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING);
    private static final List<ParticipantStatus> UPCOMING_PARTICIPANT_STATUSES =
            List.of(ParticipantStatus.JOINED, ParticipantStatus.INVITED);
    private static final List<SessionStatus> HISTORY_SESSION_STATUSES =
            List.of(SessionStatus.CANCELLED, SessionStatus.COMPLETED);
    private static final List<String> HISTORY_SESSION_STATUS_NAMES =
            List.of(SessionStatus.CANCELLED.name(), SessionStatus.COMPLETED.name());
    /** SESSION-GROUP-12 — what each group list may be asked for (any other status is a 400). */
    private static final List<SessionStatus> GROUP_LATER_STATUSES =
            List.of(SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.CANCELLED);
    /** SESSION-GROUP-12 — the longest history window a caller may ask for, in days (the default is the client's 30). */
    static final int GROUP_HISTORY_MAX_DAYS = 90;
    /** SESSION-GROUP-12 — the largest page of {@code /today} (a group has a handful of sessions a day). */
    static final int GROUP_TODAY_MAX_PAGE_SIZE = 100;
    /** SESSION-GROUP-12 — stands for "no group" in an {@code IN :groupIds} clause (an empty list is not portable JPQL/SQL):
     * a real group id is never negative. */
    private static final List<Long> NO_GROUP_IDS = List.of(-1L);
    /** SESSION-42 — {@code /requested}'s own participant-status population, reusing {@link
     * #UPCOMING_SESSION_STATUSES} for the session-status side (same PREPARING/SCHEDULED/ONGOING
     * set as {@code /upcoming} — a REQUESTED row isn't auto-cleared when a session starts, so it
     * must stay visible through ONGOING too, not just PREPARING/SCHEDULED). */
    private static final List<ParticipantStatus> REQUESTED_PARTICIPANT_STATUSES =
            List.of(ParticipantStatus.REQUESTED);
    /** SESSION-42 — Discover's caller-exclusion set, widened from JOINED-only: a session the
     * caller already requested to join or was invited to shouldn't still surface as something to
     * newly discover, same as one they're already JOINED to. Deliberately separate from the
     * JOINED-only {@code ParticipantStatus.JOINED} still passed to {@code findDiscoverSessions}/
     * {@code findDiscoverDateCounts}' own capacity-counting params — see those methods' Javadoc. */
    private static final List<ParticipantStatus> DISCOVER_EXCLUDED_PARTICIPANT_STATUSES =
            List.of(ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED);
    private static final List<String> DISCOVER_EXCLUDED_PARTICIPANT_STATUS_NAMES =
            DISCOVER_EXCLUDED_PARTICIPANT_STATUSES.stream().map(Enum::name).collect(Collectors.toList());

    /** SESSION-34/35 — the {@code viewerZoneId}-accepting methods' fallback zone when the caller
     * omits it (every caller today, until CLIENT-SESSION-24 ships). */
    private static final String DEFAULT_ZONE_ID = "UTC";

    /** SESSION-25 — discoverSessions' default status list when the caller omits/empties
     * {@code statuses}, or when an explicit list is left empty after {@link #resolveDiscoverStatuses}
     * strips {@code ONGOING} out of it (SESSION-37). No longer coincides with
     * {@link #UPCOMING_SESSION_STATUSES} as of SESSION-37 — discover's default dropped
     * {@code ONGOING}, upcoming's inclusion set didn't. */
    private static final List<SessionStatus> DISCOVER_DEFAULT_STATUSES =
            List.of(SessionStatus.PREPARING, SessionStatus.SCHEDULED);

    @Override
    @Transactional
    public SessionResponse createSession(UUID userId, CreateSessionRequest request) {
        Long groupId = request.getGroupId();
        Long sportId;
        SessionType sessionType;
        // Whether the sport came from the request (and so still has to be an active one): always for a standalone session,
        // for a group session only when the group has no sport of its own.
        boolean sportFromRequest = true;

        if (groupId != null) {
            // SESSION-GROUP-1: any member of the group may create a (custom) session in it, not only an owner or admin.
            // isGroupMember is false for a missing, deleted or inactive group too, so those answer 403 as before.
            if (!groupService.isGroupMember(groupId, userId)) {
                throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can create sessions for this group", null);
            }
            GroupResponse group = groupService.getGroup(groupId, userId);
            // The sport is the group's (the create form hides the field); the request's sportId only fills a group that
            // has none of its own (a group created before that was required).
            sportFromRequest = group.getSportId() == null;
            sportId = sportFromRequest ? request.getSportId() : group.getSportId();
            if (sportId == null) {
                throw new BadRequestException("SESSION_SPORT_REQUIRED", "sportId is required: this group has no sport", null);
            }
            sessionType = SessionType.GROUP_RECURRING;
        } else {
            if (request.getSportId() == null) {
                throw new BadRequestException("SESSION_SPORT_REQUIRED", "sportId is required for a standalone session", null);
            }
            sportId = request.getSportId();
            sessionType = SessionType.STANDALONE;
        }

        // A7: reject a caller-supplied sportId naming a deactivated sport. A group's own sport needs no check here:
        // GroupServiceImpl.createGroup rejects inactive sports, so no new group can carry one (SESSION-GROUP-1: the request's
        // sportId is ignored for a group session that has a sport). A group created before A7 against a since-deactivated
        // sport is pre-existing data and keeps working, same read-path policy as A6.
        if (sportFromRequest) {
            sportService.requireActiveSportById(sportId);
        }

        // SESSION-24: locationId is now optional — a session missing it (or feeType) starts
        // PREPARING instead of SCHEDULED, so the sport-match check only applies once a location
        // is actually supplied.
        if (request.getLocationId() != null) {
            LocationResponse location = locationService.getLocation(request.getLocationId());
            if (!Objects.equals(location.getSportId(), sportId)) {
                throw new BadRequestException("SESSION_LOCATION_SPORT_MISMATCH", "locationId does not match this session's sport", null);
            }
        }
        Instant scheduledEndAt = request.getDurationMinutes() != null
                ? request.getScheduledStart().plus(Duration.ofMinutes(request.getDurationMinutes()))
                : null;

        Long feeAmountVnd = resolveFeeAmountVnd(request.getFeeType(), request.getFeeAmountVnd());
        // SESSION-46: the same readiness rule scheduleSession uses decides the starting status.
        SessionStatus initialStatus = missingForScheduling(request.getLocationId(), request.getFeeType(),
                feeAmountVnd, scheduledEndAt).isEmpty()
                ? SessionStatus.SCHEDULED
                : SessionStatus.PREPARING;
        // SESSION-GROUP-1: a group session auto-approves by default (a member joins at once); a standalone one does not.
        boolean autoApprove = request.getAutoApprove() != null ? request.getAutoApprove() : groupId != null;
        GroupAudience audience = null;
        List<UUID> specificAudience = List.of();
        if (groupId != null) {
            audience = request.getAudience() != null ? request.getAudience() : GroupAudience.ALL_MEMBERS;
            if (audience == GroupAudience.SPECIFIC) {
                specificAudience = resolveSpecificAudience(groupId, userId, request.getAudienceUserIds());
            }
        }
        int initialSlot = request.getInitialSlot() != null ? request.getInitialSlot() : 0;
        validateGenderSlots(request.getMaleSlots(), request.getFemaleSlots(), request.getCapacity(), initialSlot);
        String title = requireTitle(request.getTitle());
        // SESSION-23: filter the submitted attributes against the sport's session schema (replace
        // semantics — the filtered map is the whole stored value). Null when none were supplied,
        // which also short-circuits the schema fetch for a session whose sport carries no schema.
        Map<String, Object> attributes = attributeResolver.resolve(request.getAttributes(), sportId);

        // SESSION-10/A17: the companion SESSION_POST is created first, inline in this same
        // @Transactional method, so a failure here rolls back the whole session creation instead
        // of leaving a session with no comment-thread anchor. post-impl never sees a sessionId —
        // it hands back the new post's id, which becomes this session's own postId.
        Long postId = postService.createSessionPost(userId, "Session: " + title);

        Session session = Session.builder()
                .groupId(groupId)
                // SESSION-69: standalone defaults to public and the creator may make it private; a group session is never public.
                .isPublic(groupId == null && !Boolean.FALSE.equals(request.getIsPublic()))
                .postId(postId)
                .sessionType(sessionType)
                .createdBy(userId)
                .sportId(sportId)
                .title(title)
                .description(request.getDescription())
                .locationId(request.getLocationId())
                .locationNote(request.getLocationNote())
                .scheduledStart(request.getScheduledStart())
                .scheduledEndAt(scheduledEndAt)
                .status(initialStatus)
                .capacity(request.getCapacity())
                .feeType(request.getFeeType())
                .feeAmountVnd(feeAmountVnd)
                .autoApprove(autoApprove)
                .groupAudience(audience)
                // SESSION-GROUP-1: a SPECIFIC audience is kept on the session (read again at a cancel); unique, enforced by the converter.
                .groupAudienceUserIds(specificAudience.isEmpty() ? null : specificAudience)
                .initialSlot(initialSlot)
                .maleSlots(request.getMaleSlots())
                .femaleSlots(request.getFemaleSlots())
                .gameMood(request.getGameMood())
                .feeNote(blankToNull(request.getFeeNote()))
                .attributes(attributes)
                .build();

        Session saved = sessionRepository.save(session);

        List<SessionParticipant> seedParticipants = new ArrayList<>();
        // The creator is JOINED, standalone or group (SESSION-GROUP-1: a group session's creator is a member who plays in
        // it, no longer always an owner or admin who only manages it).
        seedParticipants.add(SessionParticipant.builder()
                .sessionId(saved.getId())
                .userId(userId)
                .status(ParticipantStatus.JOINED)
                .build());
        List<SessionOutboxEvent> inviteOutboxEvents = new ArrayList<>();
        if (request.getInviteeIds() != null) {
            request.getInviteeIds().stream()
                    .filter(inviteeId -> !inviteeId.equals(userId))
                    .distinct()
                    .forEach(inviteeId -> {
                        seedParticipants.add(SessionParticipant.builder()
                                .sessionId(saved.getId())
                                .userId(inviteeId)
                                .status(ParticipantStatus.INVITED)
                                .build());
                        inviteOutboxEvents.add(sessionOutboxWriter.build("session.invitation.created",
                                SessionInvitationCreatedEvent.builder()
                                        .sessionId(saved.getId())
                                        .actorId(userId)
                                        .recipientUserId(inviteeId)
                                        .build()));
                    });
        }
        if (!seedParticipants.isEmpty()) {
            sessionParticipantRepository.saveAll(seedParticipants);
        }
        if (!inviteOutboxEvents.isEmpty()) {
            sessionOutboxEventRepository.saveAll(inviteOutboxEvents);
        }
        if (groupId != null) {
            // SESSION-GROUP-1: tell the audience. The notification is session.group.created, one row per member, in this
            // transaction (a failure rolls back the session too). No INVITED row: every member can see and join and has to
            // click Join to become a participant; the audience only decides who is notified.
            List<UUID> recipients = groupRecipients.of(saved, userId, false);
            if (!recipients.isEmpty()) {
                sessionOutboxEventRepository.saveAll(recipients.stream()
                        .map(recipientId -> sessionOutboxWriter.build("session.group.created",
                                SessionGroupCreatedEvent.builder()
                                        .sessionId(saved.getId())
                                        .actorId(userId)
                                        .recipientUserId(recipientId)
                                        .groupId(groupId)
                                        .build()))
                        .toList());
            }
        }

        requestAnnouncement(saved);
        log.info("Created session {} (type={}, group={})", saved.getId(), saved.getSessionType(), saved.getGroupId());
        return toResponse(saved, userId);
    }

    /**
     * SESSION-40 — gated via {@link SessionDetailGate} (availability: parent group still active;
     * visibility: {@code isPublic}, or a type-specific relationship — participant status for a
     * standalone session, group membership for a group-linked one). Previously ungated entirely —
     * see that gate's own Javadoc for the full rule and why it differs from {@link SessionGate}
     * (comments/likes).
     */
    @Override
    @Transactional(readOnly = true)
    public SessionResponse getSession(Long sessionId, UUID callerId) {
        Session session = sessionRepository.findById(sessionId).orElse(null);
        return toResponse(sessionDetailGate.require(session, callerId,
                "SESSION_NOT_FOUND", "Session not found",
                "SESSION_FORBIDDEN", "You don't have access to this session"), callerId);
    }

    /**
     * SESSION-40 (scope addition, 2026-09-22 user decision): member-only regardless of the
     * group's own public/private flag — widened from the previous {@code groupService.getGroup}
     * delegation, which only gated a <em>private</em> group (a public group's sessions were
     * listable by any authenticated user). {@code isGroupMember} returns {@code false} uniformly
     * for a non-existent, inactive, or non-member-visible group — collapsed into one
     * {@code BadRequestException}, same convention {@code joinSession}'s own group-membership
     * check already uses in this class, rather than distinguishing "doesn't exist" from "exists
     * but you can't see it" the way {@code getGroup} does (arguably the safer choice — it doesn't
     * leak group existence to a non-member either).
     *
     * <p>SESSION-GROUP-2: with a {@code bucket} the page holds only that bucket's statuses, in a fixed order (soonest start
     * first, newest first for {@code HISTORY}); the caller's own {@code Pageable} sort is ignored, as in {@code /upcoming}.
     * Without one it is every status, as before.
     */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getGroupSessions(Long groupId, UUID currentUserId, Pageable pageable) {
        requireGroupMember(groupId, currentUserId);
        return toResponsePage(sessionRepository.findByGroupId(groupId, pageable), currentUserId);
    }

    /**
     * SESSION-GROUP-12 — the group gate every group list shares: {@code isGroupMember} is false for a non-member and for a
     * missing or inactive group alike, and all of them answer the same 403 (a missing group is not told apart, so its
     * existence does not leak).
     */
    private void requireGroupMember(Long groupId, UUID userId) {
        if (!groupService.isGroupMember(groupId, userId)) {
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can view this group's sessions", null);
        }
    }

    /**
     * SESSION-GROUP-12 — the statuses a group list was asked for: not empty, every one in {@code allowed}; duplicates are
     * dropped. Checked after the gate, so a non-member learns nothing from a 400.
     *
     * @throws BadRequestException when the list is empty or holds a status the list does not serve
     */
    private List<SessionStatus> requireStatuses(List<SessionStatus> statuses, List<SessionStatus> allowed) {
        if (statuses == null || statuses.isEmpty()) {
            throw new BadRequestException("status is required");
        }
        if (!allowed.containsAll(statuses)) {
            throw new BadRequestException("status must be one of " + allowed);
        }
        return statuses.stream().distinct().toList();
    }

    /** The viewer's today in {@code zone}, from the (replaceable) clock. */
    private LocalDate todayIn(ZoneId zone) {
        return LocalDate.now(clock.withZone(zone));
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: gate, statuses, then the viewer's day as two instants ({@code atStartOfDay}, so a daylight-saving day is the
     * 23 or 25 hours it really is) and one query; the page is capped at {@link #GROUP_TODAY_MAX_PAGE_SIZE} and the caller's
     * own sort is ignored (the order is fixed in the query).
     */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getGroupTodaySessions(
            Long groupId, UUID currentUserId, List<SessionStatus> statuses, String viewerZoneId, Pageable pageable) {
        requireGroupMember(groupId, currentUserId);
        List<SessionStatus> wanted = requireStatuses(statuses, List.of(SessionStatus.values()));
        ZoneId zone = resolveZone(viewerZoneId);
        LocalDate today = todayIn(zone);
        Pageable fixed = PageRequest.of(pageable.getPageNumber(), Math.min(pageable.getPageSize(), GROUP_TODAY_MAX_PAGE_SIZE));
        Page<Session> page = sessionRepository.findGroupSessionsToday(groupId, wanted,
                today.atStartOfDay(zone).toInstant(), today.plusDays(1).atStartOfDay(zone).toInstant(),
                SessionStatus.ONGOING, SessionStatus.SCHEDULED, SessionStatus.PREPARING, SessionStatus.COMPLETED, fixed);
        return toResponsePage(page, currentUserId);
    }

    /** {@inheritDoc} Flow: gate, statuses (PREPARING, SCHEDULED, CANCELLED), the start of tomorrow in the viewer's zone, one query. */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getGroupLaterSessions(
            Long groupId, UUID currentUserId, List<SessionStatus> statuses, String viewerZoneId, Pageable pageable) {
        requireGroupMember(groupId, currentUserId);
        List<SessionStatus> wanted = requireStatuses(statuses, GROUP_LATER_STATUSES);
        ZoneId zone = resolveZone(viewerZoneId);
        Instant tomorrow = todayIn(zone).plusDays(1).atStartOfDay(zone).toInstant();
        return toResponsePage(sessionRepository.findGroupSessionsLater(groupId, wanted, tomorrow, unsorted(pageable)), currentUserId);
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: gate, statuses (COMPLETED, CANCELLED), {@code days} (not positive: 400; above {@link #GROUP_HISTORY_MAX_DAYS}:
     * cut to it), the window {@code [before - days, before)} with {@code before} at most today, the date counts of the
     * window (one native query), and one existence query for {@code hasMore}. The window is bounded by instants; the date is
     * only the grouping key, in the viewer's zone, like the history of "My sessions".
     */
    @Override
    @Transactional(readOnly = true)
    public GroupSessionHistoryDatesResponse getGroupHistoryDates(
            Long groupId, UUID currentUserId, List<SessionStatus> statuses, LocalDate before, int days, String viewerZoneId) {
        requireGroupMember(groupId, currentUserId);
        List<SessionStatus> wanted = requireStatuses(statuses, HISTORY_SESSION_STATUSES);
        if (days <= 0) {
            throw new BadRequestException("days must be positive");
        }
        ZoneId zone = resolveZone(viewerZoneId);
        LocalDate today = todayIn(zone);
        LocalDate windowEndDay = before == null || before.isAfter(today) ? today : before;
        LocalDate windowStartDay = windowEndDay.minusDays(Math.min(days, GROUP_HISTORY_MAX_DAYS));
        Instant windowStart = windowStartDay.atStartOfDay(zone).toInstant();
        List<SessionDateCountProjection> rows = sessionRepository.findGroupHistoryDateCounts(groupId,
                wanted.stream().map(SessionStatus::name).toList(), sqlZones.toSqlZone(zone).getId(), windowStart,
                windowEndDay.atStartOfDay(zone).toInstant());
        return GroupSessionHistoryDatesResponse.builder()
                .dates(rows.stream()
                        .map(row -> SessionHistoryDateCount.builder().date(row.getSessionDate()).count(row.getCount()).build())
                        .toList())
                .hasMore(sessionRepository.existsGroupSessionEndingBefore(groupId, wanted, windowStart))
                .nextBefore(windowStartDay)
                .build();
    }

    /** {@inheritDoc} Flow: gate, statuses, {@code date} before today (a finished session of today is in /today), one query on the day's instants. */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getGroupHistorySessions(
            Long groupId, UUID currentUserId, LocalDate date, List<SessionStatus> statuses, String viewerZoneId, Pageable pageable) {
        requireGroupMember(groupId, currentUserId);
        List<SessionStatus> wanted = requireStatuses(statuses, HISTORY_SESSION_STATUSES);
        ZoneId zone = resolveZone(viewerZoneId);
        if (!date.isBefore(todayIn(zone))) {
            throw new BadRequestException("date must be before today");
        }
        Page<Session> page = sessionRepository.findGroupSessionsEndingOn(groupId, wanted,
                date.atStartOfDay(zone).toInstant(), date.plusDays(1).atStartOfDay(zone).toInstant(), unsorted(pageable));
        return toResponsePage(page, currentUserId);
    }

    /**
     * SESSION-35: {@code date}'s day boundary is computed in {@code viewerZoneId} (falling back to
     * {@link #DEFAULT_ZONE_ID} when omitted, via {@link #resolveZone}) rather than the JVM's own
     * zone — a caller-relative "today" the same way {@code discoverSessions}'/
     * {@code getSessionHistory}'s {@code date} filters are. No-op when {@code date} is null, since
     * {@code findUpcomingSessions} (the no-date branch) has no day boundary to compute at all.
     *
     * <p>SESSION-43: {@code sportId} (nullable — {@code null} means all sports) is passed straight
     * to the repository as a plain equality filter. Deliberately not narrowed to the caller's active
     * sport profiles the way {@code discoverSessions}' is ({@code resolveEffectiveSportIds}): this
     * list is scoped by the caller's own participant row, so a since-dropped sport profile must not
     * hide sessions they already joined.
     *
     * @throws BadRequestException if {@code viewerZoneId} is non-null but not a valid IANA zone id
     */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getUpcomingSessions(
            UUID userId, LocalDate date, String viewerZoneId, Long sportId, Pageable pageable) {
        Pageable effectivePageable = unsorted(pageable);
        Page<Session> sessions;
        if (date != null) {
            ZoneId zone = resolveZone(viewerZoneId);
            sessions = sessionRepository.findUpcomingSessionsByDate(UPCOMING_SESSION_STATUSES, userId,
                    UPCOMING_PARTICIPANT_STATUSES, SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                    date.atStartOfDay(zone).toInstant(),
                    date.plusDays(1).atStartOfDay(zone).toInstant(), sportId, memberGroupIds(userId), effectivePageable);
        } else {
            sessions = sessionRepository.findUpcomingSessions(UPCOMING_SESSION_STATUSES, userId,
                    UPCOMING_PARTICIPANT_STATUSES, SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                    sportId, memberGroupIds(userId), effectivePageable);
        }
        return toResponsePage(sessions, userId);
    }

    /**
     * SESSION-42 — "my pending requests": every session (standalone or group-linked) where the
     * caller currently holds a {@code REQUESTED} participant row, restricted to {@code
     * PREPARING}/{@code SCHEDULED}/{@code ONGOING} (the same {@link #UPCOMING_SESSION_STATUSES}
     * set {@code /upcoming} uses — a {@code REQUESTED} row is never auto-cleared when a session
     * starts, so it must stay visible through {@code ONGOING} too, not just pre-start). Reuses
     * {@code findUpcomingSessions} unchanged (already generic over {@code participantStatuses}) —
     * no new repository method. Sort is {@code scheduledStart ASC} with the same
     * {@code PREPARING}→{@code SCHEDULED}→{@code ONGOING} tiebreak, non-overridable by the
     * caller's own {@code Pageable} sort, same precedent as {@code getUpcomingSessions}.
     *
     * <p><b>Known gap, not handled here:</b> a {@code REQUESTED} row for a session that later goes
     * {@code CANCELLED}/{@code COMPLETED} is never auto-cleared and isn't covered by this method
     * (non-terminal statuses only) or {@code getSessionHistory} ({@code JOINED}-only) — see
     * SESSION-42's own ticket doc.
     */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getRequestedSessions(UUID userId, Pageable pageable) {
        Page<Session> sessions = sessionRepository.findUpcomingSessions(UPCOMING_SESSION_STATUSES, userId,
                REQUESTED_PARTICIPANT_STATUSES, SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                null, memberGroupIds(userId), unsorted(pageable));
        return toResponsePage(sessions, userId);
    }

    /**
     * SESSION-35: {@code date}'s day boundary is computed in {@code viewerZoneId} (falling back to
     * {@link #DEFAULT_ZONE_ID} when omitted, via {@link #resolveZone}) rather than the JVM's own
     * zone — same caller-relative treatment as {@code discoverSessions}'/
     * {@code getUpcomingSessions}'s {@code date} filters.
     *
     * <p>SESSION-43: {@code sportId} (required) is a plain equality filter — no active-sport-profile
     * gate, same reasoning as {@link #getUpcomingSessions}.
     *
     * @throws BadRequestException if {@code viewerZoneId} is non-null but not a valid IANA zone id
     */
    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getSessionHistory(
            UUID userId, LocalDate date, String viewerZoneId, Long sportId, Pageable pageable) {
        ZoneId zone = resolveZone(viewerZoneId);
        Instant dayStart = date.atStartOfDay(zone).toInstant();
        Instant dayEnd = date.plusDays(1).atStartOfDay(zone).toInstant();
        Page<Session> sessions = sessionRepository.findHistorySessionsByDate(
                HISTORY_SESSION_STATUSES, userId, ParticipantStatus.JOINED, dayStart, dayEnd, sportId,
                memberGroupIds(userId), unsorted(pageable));
        return toResponsePage(sessions, userId);
    }

    /**
     * SESSION-34/35 — resolves the caller-supplied {@code viewerZoneId} query param shared by
     * every zone-aware listing method ({@code discoverSessions}, {@code getSessionHistory},
     * {@code getUpcomingSessions}, {@code getSessionHistoryDates}): {@code null} falls back to
     * {@link #DEFAULT_ZONE_ID} rather than failing the request (every caller omits it today, until
     * CLIENT-SESSION-24 ships); a non-null value is validated via {@link ZoneId#of}.
     *
     * @throws BadRequestException if {@code viewerZoneId} is non-null but not a valid IANA zone id
     */
    private ZoneId resolveZone(String viewerZoneId) {
        if (viewerZoneId == null) {
            return ZoneId.of(DEFAULT_ZONE_ID);
        }
        try {
            return ZoneId.of(viewerZoneId);
        } catch (DateTimeException e) {
            log.warn("Rejected invalid viewerZoneId: {}", viewerZoneId);
            throw new BadRequestException("viewerZoneId is not a valid IANA zone id: " + viewerZoneId);
        }
    }

    /**
     * SESSION-27/34. Fetches one extra row so {@code hasMore} can be computed without a separate
     * count query. Dates are bucketed by {@code viewerZoneId} — the viewer's own <em>current</em>
     * zone, not the session's location/origin zone — since a personal history reads oddest when a
     * date is pinned to somewhere the viewer no longer is (a completed session can even appear "in
     * the future" relative to the viewer's own current clock, if the viewer has since moved to a
     * very different zone). Falls back to {@link #DEFAULT_ZONE_ID} when {@code viewerZoneId}
     * is omitted (every caller today, until CLIENT-SESSION-24 ships) rather than failing the
     * request outright.
     *
     * <p>SESSION-43: only {@code sportId}'s sessions (required) are counted, so a date holding
     * solely other sports' sessions never appears and {@code hasMore}/the {@code before} cursor stay
     * consistent with {@link #getSessionHistory}. Plain equality, no active-sport-profile gate.
     *
     * @throws BadRequestException if {@code viewerZoneId} is non-null but not a valid IANA zone id
     */
    @Override
    @Transactional(readOnly = true)
    public SessionHistoryDatesResponse getSessionHistoryDates(
            UUID userId, int dateCount, LocalDate before, String viewerZoneId, Long sportId) {
        String zoneId = sqlZones.toSqlZone(resolveZone(viewerZoneId)).getId();
        List<SessionDateCountProjection> rows = sessionRepository.findHistoryDateCounts(
                HISTORY_SESSION_STATUS_NAMES, userId, ParticipantStatus.JOINED.name(), before, zoneId,
                sportId, memberGroupIds(userId), dateCount + 1);
        boolean hasMore = rows.size() > dateCount;
        List<SessionHistoryDateCount> dates = rows.stream()
                .limit(dateCount)
                .map(row -> SessionHistoryDateCount.builder()
                        .date(row.getSessionDate())
                        .count(row.getCount())
                        .build())
                .collect(Collectors.toList());
        return SessionHistoryDatesResponse.builder().dates(dates).hasMore(hasMore).build();
    }

    /**
     * SESSION-GROUP-12 — the groups whose sessions a list may show for {@code userId}: the active groups they belong to (one
     * ids-only query through {@code group-api}, once per request, never per row). A standalone session has no group and is
     * always listed; a group session is listed only while the caller is a member, so a group left (or deleted) takes its
     * sessions off the Upcoming, Requested and History lists even though the participant rows stay. Never empty: no group
     * is {@link #NO_GROUP_IDS}, which matches nothing.
     */
    private List<Long> memberGroupIds(UUID userId) {
        List<Long> ids = groupService.getActiveGroupIdsForMember(userId);
        return ids == null || ids.isEmpty() ? NO_GROUP_IDS : ids;
    }

    /** SESSION-27 — strips any client-supplied {@code Sort} down to just {@code page}/{@code size}.
     * {@code getUpcomingSessions}/{@code getSessionHistory}'s ordering is a static, non-negotiable
     * part of the query (see {@code SessionRepository.findUpcomingSessions}'s Javadoc) — this ticket
     * exists specifically because the old {@code /mine} endpoint's implicit, unrequested ordering
     * silently dropped sessions past page 0, so the fix does not leave the order caller-overridable
     * either. */
    private Pageable unsorted(Pageable pageable) {
        return PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: load, {@link #requireCanModify}, 409 {@code SESSION_NOT_PREPARING} unless {@code PREPARING}; snapshot the
     * editable fields; apply every non-null request field; save; {@link #writeFieldChangeComments} (SESSION-67); write
     * the field-agnostic {@code session.details.updated} event; map the response.
     */
    @Override
    @Transactional
    public SessionResponse updateSession(Long sessionId, UUID userId, UpdateSessionRequest request) {
        Session session = findSessionOrThrow(sessionId);
        requireCanModify(session, userId);

        // SESSION-46: PREPARING is the only editable state - the whole call is refused otherwise,
        // before any field is applied, so a rejected request leaves the session untouched.
        if (session.getStatus() != SessionStatus.PREPARING) {
            throw new ConflictException("SESSION_NOT_PREPARING",
                    "This session can no longer be edited", Map.of("status", session.getStatus().name()));
        }
        // SESSION-67: what the session looked like before this edit, for the per-field system comments below.
        SessionFieldChanges.Snapshot before = SessionFieldChanges.snapshot(session);

        if (request.getTitle() != null) {
            session.setTitle(requireTitle(request.getTitle()));
        }
        if (request.getDescription() != null) {
            session.setDescription(request.getDescription());
        }
        if (request.getLocationId() != null) {
            LocationResponse location = locationService.getLocation(request.getLocationId());
            if (!Objects.equals(location.getSportId(), session.getSportId())) {
                throw new BadRequestException("SESSION_LOCATION_SPORT_MISMATCH", "locationId does not match this session's sport", null);
            }
            session.setLocationId(request.getLocationId());
        }
        if (request.getLocationNote() != null) {
            session.setLocationNote(request.getLocationNote());
        }
        if (request.getScheduledStart() != null) {
            // A start-only edit keeps the duration: the end moves by the same amount. A sent
            // durationMinutes (below) overrides this; a session without an end stays without one.
            if (session.getScheduledEndAt() != null && request.getDurationMinutes() == null) {
                Duration shift = Duration.between(session.getScheduledStart(), request.getScheduledStart());
                session.setScheduledEndAt(session.getScheduledEndAt().plus(shift));
            }
            session.setScheduledStart(request.getScheduledStart());
        }
        if (request.getDurationMinutes() != null) {
            session.setScheduledEndAt(session.getScheduledStart().plus(Duration.ofMinutes(request.getDurationMinutes())));
        }
        if (request.getCapacity() != null) {
            session.setCapacity(request.getCapacity());
        }
        if (request.getFeeType() != null) {
            session.setFeeType(request.getFeeType());
        }
        if (request.getFeeAmountVnd() != null) {
            session.setFeeAmountVnd(request.getFeeAmountVnd());
        }
        if (request.getFeeNote() != null) {
            session.setFeeNote(blankToNull(request.getFeeNote()));
        }
        if (request.getAutoApprove() != null) {
            session.setAutoApprove(request.getAutoApprove());
        }
        // SESSION-69: public/private is a standalone session's own setting; a group-linked one is never public, so it is ignored.
        if (request.getIsPublic() != null && session.getGroupId() == null) {
            session.setIsPublic(request.getIsPublic());
        }
        if (request.getInitialSlot() != null) {
            session.setInitialSlot(request.getInitialSlot());
        }
        if (request.getMaleSlots() != null) {
            session.setMaleSlots(request.getMaleSlots() == 0 ? null : request.getMaleSlots());
        }
        if (request.getFemaleSlots() != null) {
            session.setFemaleSlots(request.getFemaleSlots() == 0 ? null : request.getFemaleSlots());
        }
        if (request.getGameMood() != null) {
            session.setGameMood(request.getGameMood());
        }
        // Checked on the resulting values: capacity and initialSlot may have changed too.
        validateGenderSlots(session.getMaleSlots(), session.getFemaleSlots(), session.getCapacity(), session.getInitialSlot());
        // SESSION-23: replace semantics - a non-null map is filtered and stored wholesale; a null
        // (or omitted) map leaves the stored attributes untouched, so a plain title/time edit
        // never fetches the schema (and so never 404s on a since-deactivated sport). An explicit
        // empty map filters to empty and clears them.
        if (request.getAttributes() != null) {
            session.setAttributes(attributeResolver.resolve(request.getAttributes(), session.getSportId()));
        }
        // Re-resolved unconditionally so the FIXED/feeAmountVnd invariant holds regardless of
        // which fee field (if either) this request touched - catches "switched to FIXED without
        // an amount" and clears a stale amount when switching away from FIXED.
        session.setFeeAmountVnd(resolveFeeAmountVnd(session.getFeeType(), session.getFeeAmountVnd()));

        Session saved = sessionRepository.save(session);

        // SESSION-67: one system comment per field whose value really changed (compared on the stored values, so a
        // request that re-sends the same values writes nothing), in the same transaction: a failed write rolls the
        // edit back. Written before the notification event, which stays field-agnostic.
        writeFieldChangeComments(saved, userId, before);

        // SESSION-24: field-agnostic — fires on every successful update, fanned out to the
        // session's currently-JOINED participants (actor excluded at consume time).
        sessionOutboxWriter.record("session.details.updated", SessionUpdatedEvent.builder()
                .sessionId(saved.getId())
                .actorId(userId)
                .build());

        return toResponse(saved, userId);
    }

    /**
     * SESSION-67: writes one {@code SESSION_*_CHANGED} system comment per field the edit really changed, as one batch
     * ({@code createSystemSessionComments}: one insert for all of them). The editor's name and, when the location
     * changed, both location names are resolved once and only when something changed, and baked into the params. The
     * comments are authored by the session's creator like every session system comment, and do not emit
     * {@code session.comment.created} (the edit already notifies through {@code session.details.updated}).
     */
    private void writeFieldChangeComments(Session saved, UUID editorId, SessionFieldChanges.Snapshot before) {
        SessionFieldChanges.Snapshot after = SessionFieldChanges.snapshot(saved);
        List<SessionFieldChanges.Change> changes = SessionFieldChanges.diff(before, after,
                () -> resolveParticipantName(editorId),
                () -> locationService.getLocationsByIds(Stream.of(before.locationId(), after.locationId())
                        .filter(Objects::nonNull).distinct().collect(Collectors.toList())));
        if (changes.isEmpty()) {
            return;
        }
        commentService.createSystemSessionComments(changes.stream()
                .map(change -> SystemSessionCommentRequest.builder()
                        .postId(saved.getPostId())
                        .authorUserId(saved.getCreatedBy())
                        .content(change.content())
                        .systemCode(change.code())
                        .systemParams(change.params())
                        .build())
                .collect(Collectors.toList()));
    }

    /** Enforces "feeAmountVnd is meaningful only when feeType is FIXED": returns candidateAmount
     * for FIXED (rejecting a null candidate), null for FREE/SPLIT regardless of what was passed. */
    private Long resolveFeeAmountVnd(FeeType feeType, Long candidateAmount) {
        if (feeType == FeeType.FIXED) {
            if (candidateAmount == null) {
                throw new BadRequestException("SESSION_FEE_AMOUNT_REQUIRED", "feeAmountVnd is required when feeType is FIXED", null);
            }
            return candidateAmount;
        }
        return null;
    }

    /**
     * SESSION-46 - moves a {@code PREPARING} session to {@code SCHEDULED}.
     *
     * <p>Flow: load, {@link #requireCanModify}, 409 {@code SESSION_NOT_PREPARING} unless
     * {@code PREPARING}, 400 {@code SESSION_NOT_READY} listing what {@link #missingForScheduling}
     * found, otherwise set {@code SCHEDULED}. No outbox event yet (NOTIF-10).
     */
    @Override
    @Transactional
    public SessionResponse scheduleSession(Long sessionId, UUID userId) {
        Session session = findSessionOrThrow(sessionId);
        requireCanModify(session, userId);
        if (session.getStatus() != SessionStatus.PREPARING) {
            throw new ConflictException("SESSION_NOT_PREPARING",
                    "Only a session that is still being prepared can be scheduled",
                    Map.of("status", session.getStatus().name()));
        }
        List<String> missing = missingForScheduling(session.getLocationId(), session.getFeeType(),
                session.getFeeAmountVnd(), session.getScheduledEndAt());
        if (!missing.isEmpty()) {
            throw new BadRequestException("SESSION_NOT_READY",
                    "The session is missing: " + String.join(", ", missing),
                    Map.of("missing", missing));
        }
        session.setStatus(SessionStatus.SCHEDULED);
        Session scheduled = sessionRepository.save(session);
        requestAnnouncement(scheduled);
        return toResponse(scheduled, userId);
    }

    /**
     * SESSION-100: asks for the announcement post of a session that is now {@code SCHEDULED}, standalone and public (and, SESSION-111,
     * for the matching of the players' reminders). Only publishes the two events; {@link SessionAnnouncementListener} runs after this transaction commits, on another thread, and a failure there
     * never reaches the session. A {@code PREPARING} session is never announced: it gets here when {@link #scheduleSession}
     * moves it.
     */
    private void requestAnnouncement(Session session) {
        if (session.getStatus() == SessionStatus.SCHEDULED && session.getGroupId() == null
                && Boolean.TRUE.equals(session.getIsPublic())) {
            eventPublisher.publishEvent(new SessionAnnouncementRequested(session.getId()));
            // SESSION-111: the same moment, the same after-commit rule: match the players' reminders against the new session.
            eventPublisher.publishEvent(new SessionReminderMatchRequested(session.getId()));
        }
    }

    /** SESSION-46 - what a session still lacks before it can be {@code SCHEDULED}: {@code location},
     * {@code fee} (no fee type, or {@code FIXED} without an amount) and {@code duration} (no end).
     * One rule for the status {@code createSession} starts with and for {@code scheduleSession}. */
    private List<String> missingForScheduling(Long locationId, FeeType feeType, Long feeAmountVnd, Instant scheduledEndAt) {
        List<String> missing = new ArrayList<>();
        if (locationId == null) {
            missing.add("location");
        }
        if (feeType == null || (feeType == FeeType.FIXED && feeAmountVnd == null)) {
            missing.add("fee");
        }
        if (scheduledEndAt == null) {
            missing.add("duration");
        }
        return missing;
    }

    /** SESSION-46 - {@code maleSlots + femaleSlots} (nulls count as 0) must fit in the open seats,
     * {@code capacity - initialSlot}. 400 {@code SESSION_GENDER_SLOTS_EXCEED_OPEN} otherwise. */
    private void validateGenderSlots(Integer maleSlots, Integer femaleSlots, Integer capacity, Integer initialSlot) {
        int requested = (maleSlots != null ? maleSlots : 0) + (femaleSlots != null ? femaleSlots : 0);
        if (requested == 0) {
            return;
        }
        int open = capacity - (initialSlot != null ? initialSlot : 0);
        if (requested > open) {
            throw new BadRequestException("SESSION_GENDER_SLOTS_EXCEED_OPEN",
                    "maleSlots + femaleSlots must not exceed the open slots (capacity - initialSlot)",
                    Map.of("requested", requested, "open", Math.max(open, 0)));
        }
    }

    /** Trims; a blank result is null. */
    /** SESSION-49: the trimmed title; a missing or blank one is {@code SESSION_TITLE_REQUIRED} (400). */
    private static String requireTitle(String value) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.isEmpty()) {
            throw new BadRequestException("SESSION_TITLE_REQUIRED", "A session needs a title", null);
        }
        return trimmed;
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    @Override
    @Transactional
    public SessionResponse cancelSession(Long sessionId, UUID userId, CancelSessionRequest request) {
        // SESSION-114: the row is locked until the commit, as in joinSession and approveParticipant, so a join and this cancel
        // run one after the other and the participant check below reads what the join left (or the join reads CANCELLED).
        Session session = findSessionForUpdateOrThrow(sessionId);
        requireCanModify(session, userId);
        if (session.getStatus() == SessionStatus.COMPLETED || session.getStatus() == SessionStatus.CANCELLED) {
            throw new ConflictException("SESSION_NOT_CANCELLABLE", "Cannot cancel a session that is already " + session.getStatus(), Map.of("status", session.getStatus().name()));
        }
        if (session.getGroupId() == null) {
            // SESSION-114: a standalone session is cancelled by its host only before it starts and only while no one else has
            // joined (INVITED and REQUESTED rows do not count: nobody has committed). A group session keeps its own rule.
            if (session.getStatus() == SessionStatus.ONGOING) {
                throw new ConflictException("SESSION_NOT_CANCELLABLE", "Cannot cancel a session that is already " + session.getStatus(), Map.of("status", session.getStatus().name()));
            }
            if (sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(sessionId, ParticipantStatus.JOINED, userId)) {
                throw new ConflictException("SESSION_CANCEL_HAS_PARTICIPANTS", "Cannot cancel a session that other players have joined", null);
            }
        }

        session.setStatus(SessionStatus.CANCELLED);
        session.setCancelReason(request != null ? request.getReason() : null);
        session.setCancelledBy(userId);
        session.setCancelledAt(clock.instant());
        session.endAtStartIfMissing();
        Session saved = sessionRepository.save(session);
        // SESSION-113: a cancelled session's announcement post leaves the feed once this transaction commits.
        eventPublisher.publishEvent(new SessionAnnouncementsEnded(List.of(saved.getId())));

        if (saved.getGroupId() != null) {
            // SESSION-GROUP-1: tell the audience and the players (a cancel told nobody before). Standalone is unchanged.
            List<UUID> recipients = groupRecipients.of(saved, userId, true);
            if (!recipients.isEmpty()) {
                sessionOutboxEventRepository.saveAll(recipients.stream()
                        .map(recipientId -> sessionOutboxWriter.build("session.group.cancelled",
                                SessionGroupCancelledEvent.builder()
                                        .sessionId(saved.getId())
                                        .actorId(userId)
                                        .recipientUserId(recipientId)
                                        .groupId(saved.getGroupId())
                                        .build()))
                        .toList());
            }
            // SESSION-GROUP-5: the end of a regular session may be the end of its day: queue the next day once this commits
            // (nothing is queued when generation is off).
            if (saved.getRecurrenceId() != null) {
                eventPublisher.publishEvent(new GroupSessionGenerationEvents.RegularSessionsEnded(List.of(
                        new GroupSessionGenerationEvents.GroupDay(saved.getGroupId(), saved.getOccurrenceDate()))));
            }
        }
        return toResponse(saved, userId);
    }

    @Override
    @Transactional
    public void joinSession(Long sessionId, UUID userId) {
        // SESSION-114: locked until the commit, so a join and a host's cancel of a session with no other player run one after
        // the other (see cancelSession).
        Session session = findSessionForUpdateOrThrow(sessionId);
        // SESSION-69: a private standalone session is joinable only by someone who already holds a row on it (an invitee accepting,
        // or a participant who asked before it went private); checked first, so a stranger learns nothing else about it (not even
        // that it is cancelled). The row is read only for a private session, so a public one costs nothing extra.
        if (session.getGroupId() == null && Boolean.FALSE.equals(session.getIsPublic())
                && sessionParticipantRepository.findBySessionIdAndUserId(sessionId, userId)
                        .filter(SessionDetailGate::grantsAccess).isEmpty()) {
            throw new ForbiddenException("SESSION_FORBIDDEN", "You don't have access to this session", null);
        }
        if (session.getStatus() == SessionStatus.CANCELLED) {
            throw new ConflictException("SESSION_CANCELLED", "Cannot join a cancelled session", null);
        }
        if (session.getGroupId() != null && !groupService.isGroupMember(session.getGroupId(), userId)) {
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can join this session", null);
        }

        Optional<SessionParticipant> existingParticipant = sessionParticipantRepository
                .findBySessionIdAndUserId(sessionId, userId);
        // SESSION-15: read BEFORE falling back to the builder below — SessionParticipant.status
        // carries @Builder.Default = JOINED, so a brand-new (no prior row) participant built via
        // that fallback would otherwise misreport its own "previous" status as JOINED.
        ParticipantStatus previousStatus = existingParticipant.map(SessionParticipant::getStatus).orElse(null);

        // SESSION-16: an already-JOINED caller re-invoking join is a no-op — without this, the
        // ternary below never special-cased "already JOINED" and would demote them back to
        // REQUESTED on a non-autoApprove session.
        if (previousStatus == ParticipantStatus.JOINED) {
            return;
        }

        SessionParticipant participant = existingParticipant
                .orElseGet(() -> SessionParticipant.builder()
                        .sessionId(sessionId)
                        .userId(userId)
                        .build());

        // An INVITED row (from CreateSessionRequest.inviteeIds) always resolves straight to
        // JOINED — the invitee's own call here IS their acceptance, no creator decision needed.
        // Everything else goes through the autoApprove gate. Re-resolved fresh on every call, so
        // re-clicking join while REQUESTED is a harmless no-op, and once a row leaves INVITED
        // (accepted or otherwise) a later leave-and-rejoin goes through the normal gate.
        ParticipantStatus targetStatus = participant.getStatus() == ParticipantStatus.INVITED
                || Boolean.TRUE.equals(session.getAutoApprove())
                ? ParticipantStatus.JOINED
                : ParticipantStatus.REQUESTED;
        participant.setStatus(targetStatus);
        sessionParticipantRepository.save(participant);

        // SESSION-15: only fire on a genuine state transition. previousStatus is guaranteed not
        // JOINED here (SESSION-16's early return above catches that case), so no extra guard is
        // needed to avoid double-firing on an already-JOINED caller.
        if (targetStatus == ParticipantStatus.REQUESTED && previousStatus != ParticipantStatus.REQUESTED) {
            sessionOutboxWriter.record("session.join_request.created", SessionJoinRequestCreatedEvent.builder()
                    .sessionId(sessionId)
                    .actorId(userId)
                    .recipientUserId(session.getCreatedBy())
                    .build());
        } else if (targetStatus == ParticipantStatus.JOINED) {
            recordJoined(session, userId);
        }
    }

    /**
     * The two effects of a genuine move to {@code JOINED}, shared by the member's own join and the owner/admin's
     * {@code IN} (SESSION-104): the {@code session.participant.joined} outbox row (the member is the actor, as in
     * {@code approveParticipant}) and the system comment (rule 9).
     */
    private void recordJoined(Session session, UUID userId) {
        sessionOutboxWriter.record("session.participant.joined", SessionParticipantJoinedEvent.builder()
                .sessionId(session.getId())
                .actorId(userId)
                .build());
        writeParticipantComment(session, userId, SystemCode.SESSION_JOINED, " joined the session");
    }

    /** {@inheritDoc} */
    @Override
    @Transactional
    public void setParticipant(Long sessionId, UUID callerId, UUID targetUserId, ParticipantAction action) {
        // Availability first: the session exists and, for a group session, its group is still active. The row is locked
        // for the rest of the call, so two calls on one session run one after the other (SESSION-104, "two at once").
        Session session = sessionRepository.findByIdForUpdate(sessionId)
                .orElseThrow(() -> ResourceNotFoundException.coded("SESSION_NOT_FOUND", "Session not found with id: '" + sessionId + "'", null));
        Long groupId = session.getGroupId();
        if (groupId != null && !groupService.isGroupActive(groupId)) {
            throw ResourceNotFoundException.coded("SESSION_NOT_FOUND", "Session not found with id: '" + sessionId + "'", null);
        }
        // Visibility: an active account that owns or admins the group. A standalone session has no group, so nobody
        // passes: the same 403 as a plain member, which also tells a stranger nothing about a private session. A deactivated
        // caller is refused by an explicit check, not by the request filter (CLAUDE.md, account lifecycle).
        if (groupId == null
                || !userService.getActiveUserIds(List.of(callerId)).contains(callerId)
                || !groupService.canManageMembers(groupId, callerId)) {
            throw new ForbiddenException("SESSION_GROUP_ADMIN_REQUIRED",
                    "Only an owner or admin of the session's group can put a member in or out", null);
        }
        if (session.getStatus() != SessionStatus.SCHEDULED && session.getStatus() != SessionStatus.PREPARING) {
            throw new ConflictException("SESSION_PARTICIPANT_EDIT_NOT_ALLOWED",
                    "The player list can be changed only while the session is scheduled or being prepared", null);
        }
        // A new interaction with the target: an active member of an active account (a display lookup would not do).
        if (!groupService.isGroupMember(groupId, targetUserId)
                || !userService.getActiveUserIds(List.of(targetUserId)).contains(targetUserId)) {
            throw new ConflictException("SESSION_TARGET_NOT_GROUP_MEMBER",
                    "The user is not an active member of this group", null);
        }

        Optional<SessionParticipant> existing = sessionParticipantRepository.findBySessionIdAndUserId(sessionId, targetUserId);
        ParticipantStatus previous = existing.map(SessionParticipant::getStatus).orElse(null);
        if (action == ParticipantAction.IN) {
            if (previous == ParticipantStatus.JOINED) {
                throw new ConflictException("SESSION_ALREADY_PARTICIPANT", "The member is already on the player list", null);
            }
            SessionParticipant participant = existing.orElseGet(() -> SessionParticipant.builder()
                    .sessionId(sessionId)
                    .userId(targetUserId)
                    .build());
            participant.setStatus(ParticipantStatus.JOINED);
            try {
                // Flushed now so a row the member's own (unlocked) join made a moment ago is the 409 it should be, here,
                // and not a duplicate-key error at commit time.
                sessionParticipantRepository.saveAndFlush(participant);
            } catch (DataIntegrityViolationException e) {
                throw new ConflictException("SESSION_ALREADY_PARTICIPANT", "The member is already on the player list", null);
            }
            recordJoined(session, targetUserId);
        } else {
            if (previous != ParticipantStatus.JOINED) {
                throw new ConflictException("SESSION_NOT_PARTICIPANT", "Not currently a participant in this session", null);
            }
            leaveJoined(session, existing.get());
        }
    }

    /** {@inheritDoc} */
    @Override
    @Transactional
    public SessionShareResponse shareSession(Long sessionId, UUID callerId, ShareSessionRequest request) {
        // Availability (404) before visibility (403): every refusal comes before any read of recipients' state and
        // before any write, so a refused call leaves nothing behind. Any caller may share a public standalone session in
        // any status; a private one is refused (SESSION_SHARE_NOT_ALLOWED); a group session is shareable by its members
        // only (SESSION-GROUP-3: a non-member gets SESSION_GROUP_MEMBER_REQUIRED, as on join, because they could not open it).
        Session session = sessionRepository.findById(sessionId).orElse(null);
        boolean groupSession = session != null && session.getGroupId() != null;
        sessionShareGate.require(session, callerId,
                "SESSION_NOT_FOUND", "Session not found",
                groupSession ? "SESSION_GROUP_MEMBER_REQUIRED" : "SESSION_SHARE_NOT_ALLOWED",
                groupSession ? "Only group members can share this session" : "A private session cannot be shared");

        List<UUID> requested = request.getUserIds().stream().distinct().toList();

        // Who the caller may reach: their friends for a standalone session (one query, never areFriends per recipient),
        // the other members of the group for a group session (one query, SESSION-GROUP-3: friends are not the audience
        // there). Anyone outside that set is silently ignored (owner, 2026-11-18): counted in skipped, never notified, so a
        // share cannot reach a stranger and the answer does not tell them from the allowed. The caller's own id falls out
        // of the friend list by itself and is removed from the member list.
        Set<UUID> reachable = groupSession
                ? new HashSet<>(groupService.getMemberUserIds(session.getGroupId()))
                : new HashSet<>(userFriendService.getAcceptedFriendIds(callerId));
        reachable.remove(callerId);
        List<UUID> friends = requested.stream().filter(reachable::contains).toList();

        List<UUID> recipients = List.of();
        if (!friends.isEmpty()) {
            // Already in (or asked to be in) the session: nothing to share. LEFT is not "in", so it is notified again.
            Set<UUID> alreadyIn = sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(sessionId,
                            List.of(ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED), friends)
                    .stream().map(SessionParticipant::getUserId).collect(Collectors.toSet());
            List<UUID> candidates = friends.stream().filter(id -> !alreadyIn.contains(id)).toList();
            if (!candidates.isEmpty()) {
                // One query for which of them are active accounts, selecting only ids (no user row is loaded). A
                // deactivated friend, or an id with no account, is dropped here silently: skipped, never notified. (The
                // friend list the client shows is active-only, so this only happens when the account was deactivated
                // after the list was loaded.)
                Set<UUID> active = userService.getActiveUserIds(candidates);
                recipients = candidates.stream().filter(active::contains).toList();
            }
        }

        if (!recipients.isEmpty()) {
            // Its own event (session.share.created), not the invitation one: the friend reads "shared ... with you";
            // the outbox rows ride this transaction, so a failure rolls the whole share back.
            sessionOutboxEventRepository.saveAll(recipients.stream()
                    .map(recipientId -> sessionOutboxWriter.build("session.share.created",
                            SessionShareCreatedEvent.builder()
                                    .sessionId(sessionId)
                                    .actorId(callerId)
                                    .recipientUserId(recipientId)
                                    .build()))
                    .toList());
        }
        log.info("Session {} shared by {} with {} friend(s), {} skipped", sessionId, callerId, recipients.size(),
                requested.size() - recipients.size());
        return SessionShareResponse.builder()
                .sent(recipients.size())
                .skipped(requested.size() - recipients.size())
                .build();
    }

    @Override
    @Transactional
    public void leaveSession(Long sessionId, UUID userId) {
        // Also doubles as "decline" (INVITED) and "cancel my request" (REQUESTED) — SESSION-9.
        // Same LEFT target for all three; the client picks the button label from the caller's
        // current status, same as "Accept" already reusing this endpoint's sibling, joinSession.
        // SESSION-14: a standalone session's creator is auto-JOINED at creation (createSession)
        // and can't leave via this endpoint — cancelSession is their only way out. Scoped to
        // standalone only: a group-linked session's creator isn't auto-joined, and if they later
        // join like a normal member (joinSession never blocks the creator), they can leave like
        // one too — their real ownership lever there is group role, not this participant row.
        Session session = findSessionOrThrow(sessionId);
        if (session.getGroupId() == null && userId.equals(session.getCreatedBy())) {
            throw new BadRequestException("SESSION_CREATOR_CANNOT_LEAVE", "The creator cannot leave their own session — cancel it instead", null);
        }

        SessionParticipant participant = sessionParticipantRepository
                .findBySessionIdAndUserId(sessionId, userId)
                .filter(p -> p.getStatus() == ParticipantStatus.JOINED
                        || p.getStatus() == ParticipantStatus.INVITED
                        || p.getStatus() == ParticipantStatus.REQUESTED)
                .orElseThrow(() -> new ConflictException("SESSION_NOT_PARTICIPANT", "Not currently a participant in this session", null));
        if (participant.getStatus() == ParticipantStatus.JOINED) {
            leaveJoined(session, participant);
            return;
        }
        // INVITED -> LEFT (declining an invite) and REQUESTED -> LEFT (cancelling a join request): not giving up a place
        // anyone counted on (SESSION-65), so no cutoff; SESSION-19: and deliberately no event and no comment, no one was
        // ever counting on a person who had not actually joined.
        participant.setStatus(ParticipantStatus.LEFT);
        sessionParticipantRepository.save(participant);
    }

    /**
     * A {@code JOINED} participant leaves, shared by the member's own leave and the owner/admin's {@code OUT}
     * (SESSION-104). SESSION-65: held to the cutoff in every session status (CANCELLED included) and for group sessions
     * alike, refused BEFORE any write so a refused call leaves no row change, event or comment. SESSION-19: a genuine
     * {@code JOINED -> LEFT} notifies the others ({@code session.participant.left}, the member is the actor) and writes
     * the system comment (rule 9).
     */
    private void leaveJoined(Session session, SessionParticipant participant) {
        Instant cutoffAt = session.getScheduledStart().minus(LEAVE_CUTOFF);
        if (clock.instant().isAfter(cutoffAt)) {
            throw new ConflictException("SESSION_LEAVE_TOO_LATE",
                    "You can leave only until 15 minutes before the session starts",
                    Map.of("cutoffAt", cutoffAt.toString()));
        }
        participant.setStatus(ParticipantStatus.LEFT);
        sessionParticipantRepository.save(participant);
        sessionOutboxWriter.record("session.participant.left", SessionParticipantLeftEvent.builder()
                .sessionId(session.getId())
                .actorId(participant.getUserId())
                .build());
        writeParticipantComment(session, participant.getUserId(), SystemCode.SESSION_LEFT, " left the session");
    }

    @Override
    @Transactional(readOnly = true)
    public Page<SessionParticipantResponse> getSessionParticipants(
            Long sessionId, UUID callerId, ParticipantStatus status, Pageable pageable) {
        ParticipantStatus effectiveStatus = status != null ? status : ParticipantStatus.JOINED;
        // SESSION-69: the player list is part of the session's detail, so it follows the detail gate (404, then 403): a private
        // session's players, and a group session's, are not readable by anyone who may not open it.
        Session session = sessionRepository.findById(sessionId).orElse(null);
        sessionDetailGate.require(session, callerId,
                "SESSION_NOT_FOUND", "Session not found",
                "SESSION_FORBIDDEN", "You don't have access to this session");
        if (effectiveStatus != ParticipantStatus.JOINED) {
            requireCanModify(session, callerId);
        }

        Page<SessionParticipant> participants = sessionParticipantRepository
                .findBySessionIdAndStatus(sessionId, effectiveStatus, pageable);

        List<UUID> userIds = participants.getContent().stream()
                .map(SessionParticipant::getUserId)
                .distinct()
                .collect(Collectors.toList());
        // U18: only fullName/avatarUrl are read below — getUserSummariesByIds, not getUsersByIds.
        Map<UUID, UserSummaryResponse> users = userIds.isEmpty() ? Collections.emptyMap() : userService.getUserSummariesByIds(userIds);

        return participants.map(p -> {
            UserSummaryResponse user = users.get(p.getUserId());
            return SessionParticipantResponse.builder()
                    .id(p.getId())
                    .sessionId(p.getSessionId())
                    .userId(p.getUserId())
                    .userFullName(user != null ? user.getFullName() : null)
                    .userAvatarUrl(user != null ? user.getAvatarUrl() : null)
                    .status(p.getStatus())
                    .rejectReason(p.getRejectReason())
                    .createdAt(p.getCreatedAt())
                    .build();
        });
    }

    @Override
    @Transactional
    public void approveParticipant(Long sessionId, UUID callerId, UUID userId) {
        // SESSION-114: an approval writes a JOINED row, so it takes the same session lock as joinSession and cancelSession.
        Session session = findSessionForUpdateOrThrow(sessionId);
        SessionParticipant participant = requireRequestedParticipant(session, callerId, userId);
        participant.setStatus(ParticipantStatus.JOINED);
        sessionParticipantRepository.save(participant);

        // Two distinct recipients: the requester (their request was approved) and every other
        // currently-JOINED participant (a new member joined) — requireRequestedParticipant
        // guarantees this is always a REQUESTED->JOINED transition, unlike joinSession.
        sessionOutboxWriter.record("session.join_request.approved", SessionJoinRequestApprovedEvent.builder()
                .sessionId(sessionId)
                .actorId(callerId)
                .recipientUserId(userId)
                .build());
        sessionOutboxWriter.record("session.participant.joined", SessionParticipantJoinedEvent.builder()
                .sessionId(sessionId)
                .actorId(userId)
                .build());
        writeParticipantComment(session, userId, SystemCode.SESSION_JOINED, " joined the session");
    }

    @Override
    @Transactional
    public void rejectParticipant(Long sessionId, UUID callerId, UUID userId, RejectParticipantRequest request) {
        SessionParticipant participant = requireRequestedParticipant(findSessionOrThrow(sessionId), callerId, userId);
        String reason = request != null ? request.getReason() : null;
        participant.setStatus(ParticipantStatus.LEFT);
        participant.setRejectReason(reason);
        sessionParticipantRepository.save(participant);

        sessionOutboxWriter.record("session.join_request.rejected", SessionJoinRequestRejectedEvent.builder()
                .sessionId(sessionId)
                .actorId(callerId)
                .recipientUserId(userId)
                .reason(reason)
                .build());
    }

    /** Shared gating + lookup for approveParticipant/rejectParticipant: same creator/owner-admin
     * gate as cancelSession/updateSession, rejects a CANCELLED session, and requires an existing
     * REQUESTED row (an INVITED row isn't approvable here — only the invitee's own joinSession
     * call resolves it). Takes the already-resolved {@code Session} rather than an id (SESSION-21)
     * so {@code approveParticipant}, which needs it for the system comment, doesn't fetch it
     * twice. */
    private SessionParticipant requireRequestedParticipant(Session session, UUID callerId, UUID userId) {
        Long sessionId = session.getId();
        requireCanModify(session, callerId);
        if (session.getStatus() == SessionStatus.CANCELLED) {
            throw new ConflictException("SESSION_CANCELLED", "Cannot approve or reject participants for a cancelled session", null);
        }
        return sessionParticipantRepository.findBySessionIdAndUserId(sessionId, userId)
                .filter(p -> p.getStatus() == ParticipantStatus.REQUESTED)
                .orElseThrow(() -> ResourceNotFoundException.coded("SESSION_JOIN_REQUEST_NOT_FOUND", "No pending join request for this user", null));
    }

    /**
     * SESSION-35: {@code date}'s day boundary and {@code startTime}'s time-of-day comparison are
     * both evaluated in {@code viewerZoneId} (falling back to {@link #DEFAULT_ZONE_ID} when
     * omitted, via {@link #resolveZone}) — a "sessions starting before 9am" filter is inherently
     * caller-relative, not server-relative. Replaces the previous JVM-zone placeholder
     * ({@code date}) and the JVM-offset {@code zoneOffsetSeconds}/{@code MOD} correction
     * ({@code startTime}) with the same correction computed from the caller's own zone instead —
     * see {@code SessionRepository.findDiscoverSessions}' Javadoc for exactly what this does and
     * does not fix (correct unconditionally for a non-DST zone; a known, accepted residual gap for
     * a DST-observing zone when a candidate session's date sits in the other DST season than the
     * moment of the request — a real per-row fix was evaluated and rejected as too large a rewrite
     * for this ticket, see that Javadoc).
     *
     * <p><b>SESSION-37 final decision — supersedes SESSION-35's exact-day match:</b>
     * {@code date} is still required, but its resolved time range is no longer a plain
     * {@code [dayStart, dayEnd)} exact-day window:
     * <ul>
     *   <li>{@code date < today} (in {@code viewerZoneId}) — silently clamped to today's own
     *       semantics below, never a 400 and never simply ignored.</li>
     *   <li>{@code date == today} — {@code [now(), dayEnd(today))}, excluding sessions that
     *       already started earlier today.</li>
     *   <li>{@code date > today} — {@code [dayStart(date), dayEnd(date))}, unchanged from
     *       SESSION-35.</li>
     * </ul>
     * {@code status}'s default also drops {@code ONGOING} (now {@code {PREPARING, SCHEDULED}});
     * an explicit list containing {@code ONGOING} has it silently stripped rather than rejected,
     * falling back to the default if stripping empties the list. {@code startTimeFilter}/
     * {@code startTime} are no longer a strict pair (the controller's old "must be given together"
     * 400 is gone): {@code startTime} alone defaults its filter direction to
     * {@code AFTER_OR_EQUAL}; {@code startTimeFilter} alone is silently ignored (already the
     * existing behavior below, since both {@code startTimeBeforeOrEqual}/
     * {@code startTimeAfterOrEqual} require a non-null {@code startTime} to ever populate).
     *
     * @throws BadRequestException if {@code viewerZoneId} is non-null but not a valid IANA zone id
     */
    /** SESSION-37 — {@code ONGOING} is no longer part of {@code /discover}'s default status list,
     * but an explicit list naming it isn't a 400 either (unlike a genuinely invalid value, which
     * the controller still rejects before this method ever runs) — it's silently stripped instead.
     * A null/empty {@code statuses} uses the default directly; stripping {@code ONGOING} out of a
     * non-empty explicit list falls back to the default only if that empties the list entirely. */
    private List<SessionStatus> resolveDiscoverStatuses(List<SessionStatus> statuses) {
        if (statuses == null || statuses.isEmpty()) {
            return DISCOVER_DEFAULT_STATUSES;
        }
        List<SessionStatus> stripped = statuses.stream()
                .filter(status -> status != SessionStatus.ONGOING)
                .distinct()
                .collect(Collectors.toList());
        return stripped.isEmpty() ? DISCOVER_DEFAULT_STATUSES : stripped;
    }

    /** SESSION-25/39 — {@code discoverSessions}' and {@code getSessionDiscoverDateCounts}'
     * shared "which sports gate this caller's Discover results" resolution: the caller's own
     * active {@code UserSportProfile} sport ids, narrowed to just {@code sportId} when given (or
     * emptied out entirely if {@code sportId} isn't one of the caller's active sports — never a
     * silent fallback to "all of them"). An empty result means "no matches, don't even query." */
    private List<Long> resolveEffectiveSportIds(UUID callerId, Long sportId) {
        List<Long> activeSportIds = userSportProfileService.getUserProfiles(callerId).stream()
                .map(UserSportProfileResponse::getSportId)
                .distinct()
                .collect(Collectors.toList());
        return sportId != null
                ? (activeSportIds.contains(sportId) ? List.of(sportId) : List.of())
                : activeSportIds;
    }

    /** SESSION-25/39 — {@code discoverSessions}' and {@code getSessionDiscoverDateCounts}' shared
     * {@code startTimeFilter}/{@code startTime} resolution, reconstructing wall-clock
     * seconds-of-day via {@code MOD} arithmetic against {@code zoneOffsetSeconds} rather than
     * shifting the parameter itself (see {@code SessionRepository.findDiscoverSessions}' Javadoc:
     * shifting the parameter instead breaks the "any date" cyclic comparison whenever it crosses
     * the wrap point the shift introduces — confirmed via a real repro, {@code AFTER_OR_EQUAL
     * 00:00} inverted against an 18:00 session). {@code startTime} given alone defaults the
     * direction to {@code AFTER_OR_EQUAL}; {@code startTimeFilter} given alone is a no-op (both
     * {@code startTimeBeforeOrEqual}/{@code startTimeAfterOrEqual} require a non-null
     * {@code startTime} to ever populate). {@code zoneOffsetSeconds} is computed from {@code now()},
     * not each row's own date — see that same Javadoc for the accepted DST-across-seasons gap this
     * implies for a DST-observing {@code zone}; SESSION-39 keeps this mechanism deliberately (the
     * ADR's benchmarked "Query C" shape) rather than switching to a direct {@code AT TIME ZONE}
     * extraction even though its own query is native. */
    private record StartTimeFilterResolution(
            Integer startTimeBeforeOrEqual, Integer startTimeAfterOrEqual, Integer zoneOffsetSeconds) {
    }

    private StartTimeFilterResolution resolveStartTimeFilter(
            StartTimeFilter startTimeFilter, LocalTime startTime, ZoneId zone) {
        StartTimeFilter effectiveStartTimeFilter = (startTimeFilter == null && startTime != null)
                ? StartTimeFilter.AFTER_OR_EQUAL : startTimeFilter;
        Integer startTimeBeforeOrEqual = effectiveStartTimeFilter == StartTimeFilter.BEFORE_OR_EQUAL && startTime != null
                ? startTime.toSecondOfDay() : null;
        Integer startTimeAfterOrEqual = effectiveStartTimeFilter == StartTimeFilter.AFTER_OR_EQUAL && startTime != null
                ? startTime.toSecondOfDay() : null;
        Integer zoneOffsetSeconds = (startTimeBeforeOrEqual != null || startTimeAfterOrEqual != null)
                ? zone.getRules().getOffset(Instant.now()).getTotalSeconds()
                : null;
        return new StartTimeFilterResolution(startTimeBeforeOrEqual, startTimeAfterOrEqual, zoneOffsetSeconds);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> discoverSessions(
            UUID callerId, Long sportId, String title, List<Long> locationIds, Integer minOpenSlots,
            FeeType feeType, Long maxFeeAmountVnd, LocalDate date,
            StartTimeFilter startTimeFilter, LocalTime startTime, String viewerZoneId,
            List<SessionStatus> statuses, Pageable pageable) {
        List<Long> effectiveSportIds = resolveEffectiveSportIds(callerId, sportId);
        if (effectiveSportIds.isEmpty()) {
            return Page.empty(pageable);
        }

        List<SessionStatus> effectiveStatuses = resolveDiscoverStatuses(statuses);
        ZoneId zone = resolveZone(viewerZoneId);
        // SESSION-37: date < today clamps to today; date == today floors at now() instead of
        // today's own dayStart (excludes sessions that already started); date > today is the
        // plain [dayStart, dayEnd) window SESSION-35 shipped. Still a plain instant comparison —
        // no query-side change needed, unlike startTime below (see
        // SessionRepository.findDiscoverSessions' Javadoc for why the two differ: date is a
        // caller-known range, startTime is a per-row time-of-day extraction).
        LocalDate today = LocalDate.now(zone);
        LocalDate effectiveDate = date.isBefore(today) ? today : date;
        Instant dayEnd = effectiveDate.plusDays(1).atStartOfDay(zone).toInstant();
        Instant dayStart = effectiveDate.equals(today)
                ? Instant.now()
                : effectiveDate.atStartOfDay(zone).toInstant();
        StartTimeFilterResolution startTimeResolution = resolveStartTimeFilter(startTimeFilter, startTime, zone);

        boolean hasLocationIds = locationIds != null && !locationIds.isEmpty();
        List<Long> effectiveLocationIds = hasLocationIds ? locationIds : NO_LOCATION_FILTER_SENTINEL;

        Page<Object[]> rows = sessionRepository.findDiscoverSessions(
                effectiveStatuses, effectiveSportIds, callerId, ParticipantStatus.JOINED,
                DISCOVER_EXCLUDED_PARTICIPANT_STATUSES, null,
                title, hasLocationIds, effectiveLocationIds, feeType, maxFeeAmountVnd, dayStart, dayEnd,
                startTimeResolution.startTimeBeforeOrEqual(), startTimeResolution.startTimeAfterOrEqual(),
                startTimeResolution.zoneOffsetSeconds(), minOpenSlots, unsorted(pageable));
        Page<Session> sessions = rows.map(row -> (Session) row[0]);
        return toResponsePage(sessions, callerId);
    }

    /** SESSION-39 — the {@code locationIds} sentinel passed to {@code
     * SessionRepository.findDiscoverDateCounts} when the caller omits {@code locationId}
     * entirely: never a real id (ids are positive, auto-incrementing), and never actually matched
     * against since {@code hasLocationIds=false} short-circuits that clause — exists purely so the
     * native query always binds a valid, non-empty collection to {@code IN (:locationIds)}. */
    private static final List<Long> NO_LOCATION_FILTER_SENTINEL = List.of(-1L);

    @Override
    @Transactional(readOnly = true)
    public SessionDiscoverDateCountsResponse getSessionDiscoverDateCounts(
            UUID callerId, Long sportId, String title, List<Long> locationIds, Integer minOpenSlots,
            FeeType feeType, Long maxFeeAmountVnd, List<LocalDate> dates,
            StartTimeFilter startTimeFilter, LocalTime startTime, String viewerZoneId,
            List<SessionStatus> statuses) {
        ZoneId zone = resolveZone(viewerZoneId);
        LocalDate today = LocalDate.now(zone);

        // Effective date list: omitted/empty -> default 8-day window; given -> drop any date
        // strictly before today (silent clamp, same spirit as discoverSessions' own `date`), sorted
        // ascending. If every given date was in the past, the survivor list is empty and this
        // returns an empty result immediately — the default window is NOT substituted (2026-09-22
        // user decision) and no query is made.
        List<LocalDate> effectiveDates = (dates == null || dates.isEmpty())
                ? Stream.iterate(today, d -> d.plusDays(1)).limit(8).collect(Collectors.toList())
                : dates.stream().filter(d -> !d.isBefore(today)).distinct().sorted().collect(Collectors.toList());
        if (effectiveDates.isEmpty()) {
            return SessionDiscoverDateCountsResponse.builder().counts(List.of()).build();
        }

        List<Long> effectiveSportIds = resolveEffectiveSportIds(callerId, sportId);
        if (effectiveSportIds.isEmpty()) {
            return SessionDiscoverDateCountsResponse.builder()
                    .counts(effectiveDates.stream()
                            .map(d -> SessionDiscoverDateCount.builder().date(d).count(0).build())
                            .collect(Collectors.toList()))
                    .build();
        }

        List<SessionStatus> effectiveStatuses = resolveDiscoverStatuses(statuses);
        List<String> statusNames = effectiveStatuses.stream().map(Enum::name).collect(Collectors.toList());
        StartTimeFilterResolution startTimeResolution = resolveStartTimeFilter(startTimeFilter, startTime, zone);

        List<String> dateStrings = effectiveDates.stream().map(LocalDate::toString).collect(Collectors.toList());
        String todayStr = today.toString();
        Instant lowerBound = effectiveDates.get(0).equals(today)
                ? Instant.now()
                : effectiveDates.get(0).atStartOfDay(zone).toInstant();
        Instant upperBound = effectiveDates.get(effectiveDates.size() - 1).plusDays(1).atStartOfDay(zone).toInstant();

        boolean hasLocationIds = locationIds != null && !locationIds.isEmpty();
        List<Long> effectiveLocationIds = hasLocationIds ? locationIds : NO_LOCATION_FILTER_SENTINEL;

        List<SessionDateCountProjection> rows = sessionRepository.findDiscoverDateCounts(
                statusNames, effectiveSportIds, callerId, ParticipantStatus.JOINED.name(),
                DISCOVER_EXCLUDED_PARTICIPANT_STATUS_NAMES,
                lowerBound, upperBound, dateStrings, todayStr, Instant.now(),
                title, hasLocationIds, effectiveLocationIds, feeType != null ? feeType.name() : null,
                maxFeeAmountVnd, minOpenSlots,
                startTimeResolution.startTimeBeforeOrEqual(), startTimeResolution.startTimeAfterOrEqual(),
                startTimeResolution.zoneOffsetSeconds(), sqlZones.toSqlZone(zone).getId());

        // The query's GROUP BY naturally omits a date with zero matching sessions — backfill every
        // effective date not present in the row set with count=0 rather than relying on the row set.
        Map<LocalDate, Long> countsByDate = rows.stream()
                .collect(Collectors.toMap(SessionDateCountProjection::getSessionDate, SessionDateCountProjection::getCount));
        List<SessionDiscoverDateCount> counts = effectiveDates.stream()
                .map(d -> SessionDiscoverDateCount.builder().date(d).count(countsByDate.getOrDefault(d, 0L)).build())
                .collect(Collectors.toList());
        return SessionDiscoverDateCountsResponse.builder().counts(counts).build();
    }

    @Override
    @Transactional(readOnly = true)
    public Page<SessionResponse> getJoinedSessions(UUID userId, SessionStatus status, Pageable pageable) {
        Page<Session> sessions = status != null
                ? sessionRepository.findJoinedSessionsByStatus(status, userId, ParticipantStatus.JOINED, pageable)
                : sessionRepository.findJoinedSessions(userId, ParticipantStatus.JOINED, pageable);
        return toResponsePage(sessions, userId);
    }

    @Override
    @Transactional
    public CommentResponse createSessionComment(Long sessionId, UUID userId, CreateCommentRequest request) {
        Session session = requireSessionAccess(sessionId, userId);
        CommentResponse response = commentService.createSessionComment(session.getPostId(), userId, request);

        sessionOutboxWriter.record("session.comment.created", SessionCommentCreatedEvent.builder()
                .sessionId(sessionId)
                .actorId(userId)
                .commentId(response.getId())
                .build());

        return response;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<CommentResponse> getSessionComments(Long sessionId, UUID callerId, Pageable pageable) {
        Session session = requireSessionAccess(sessionId, callerId);
        return commentService.getSessionPostComments(session.getPostId(), callerId, pageable);
    }

    /** SESSION-GL-64: what {@link #searchThreadPeople} returns when the caller sends no size, and the most it ever returns. */
    static final int THREAD_PEOPLE_DEFAULT_SIZE = 5;
    static final int THREAD_PEOPLE_MAX_SIZE = 20;

    /** SESSION-GL-64: a longer typed query is cut (a name has far fewer characters; the user search caps its words too). */
    private static final int THREAD_PEOPLE_MAX_QUERY_LENGTH = 100;

    @Override
    @Transactional(readOnly = true)
    public List<ThreadPersonResponse> searchThreadPeople(Long sessionId, UUID callerId, String query, Integer size) {
        Session session = requireSessionAccess(sessionId, callerId);
        int limit = size == null ? THREAD_PEOPLE_DEFAULT_SIZE : Math.max(1, Math.min(size, THREAD_PEOPLE_MAX_SIZE));
        String typed = query != null && query.length() > THREAD_PEOPLE_MAX_QUERY_LENGTH
                ? query.substring(0, THREAD_PEOPLE_MAX_QUERY_LENGTH)
                : query;

        // Tier 1: the people in the session (the same statuses SessionGate lets read the thread).
        List<UUID> participantIds = sessionParticipantRepository.findBySessionIdAndStatusIn(
                        sessionId, List.of(ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED))
                .stream().map(SessionParticipant::getUserId).distinct().toList();
        List<UserSummaryResponse> people = new ArrayList<>(userService.searchUserSummaries(participantIds, typed, limit));

        // Tier 2: a group session's other members, only for what tier 1 left free. A participant who did not match is not
        // searched again as a member: same person, same name, same rule.
        if (people.size() < limit && session.getGroupId() != null) {
            Set<UUID> inSession = new HashSet<>(participantIds);
            List<UUID> otherMembers = groupService.getMemberUserIds(session.getGroupId()).stream()
                    .filter(memberId -> !inSession.contains(memberId))
                    .distinct()
                    .toList();
            people.addAll(userService.searchUserSummaries(otherMembers, typed, limit - people.size()));
        }

        return people.stream()
                .map(person -> ThreadPersonResponse.builder()
                        .userId(person.getId())
                        .fullName(person.getFullName())
                        .avatarUrl(person.getAvatarUrl())
                        .build())
                .toList();
    }

    @Override
    @Transactional
    public void likeSessionComment(Long sessionId, Long commentId, UUID userId) {
        Session session = requireSessionAccess(sessionId, userId);
        UUID commentAuthorId = commentService.likeSessionComment(session.getPostId(), commentId, userId);
        // SESSION-96: tell the comment's author, never for one's own comment. The like is already stored, so a refused like (409) wrote nothing.
        if (commentAuthorId != null && !commentAuthorId.equals(userId)) {
            sessionOutboxWriter.record("session.comment_like.created", SessionCommentLikedEvent.builder()
                    .sessionId(sessionId).commentId(commentId).actorId(userId).recipientUserId(commentAuthorId).build());
        }
    }

    @Override
    @Transactional
    public void unlikeSessionComment(Long sessionId, Long commentId, UUID userId) {
        Session session = requireSessionAccess(sessionId, userId);
        UUID commentAuthorId = commentService.unlikeSessionComment(session.getPostId(), commentId, userId);
        if (commentAuthorId != null && !commentAuthorId.equals(userId)) {
            sessionOutboxWriter.record("session.comment_like.removed", SessionCommentLikeRemovedEvent.builder()
                    .sessionId(sessionId).commentId(commentId).actorId(userId).recipientUserId(commentAuthorId).build());
        }
    }

    @Override
    @Transactional
    public void likeSession(Long sessionId, UUID userId) {
        Session session = requireSessionAccess(sessionId, userId);
        postService.likeSessionPost(session.getPostId(), userId);
        // SESSION-96: tell the creator, never for their own like.
        if (!userId.equals(session.getCreatedBy())) {
            sessionOutboxWriter.record("session.like.created", SessionLikedEvent.builder()
                    .sessionId(sessionId).actorId(userId).recipientUserId(session.getCreatedBy()).build());
        }
    }

    @Override
    @Transactional
    public void unlikeSession(Long sessionId, UUID userId) {
        Session session = requireSessionAccess(sessionId, userId);
        postService.unlikeSessionPost(session.getPostId(), userId);
        if (!userId.equals(session.getCreatedBy())) {
            sessionOutboxWriter.record("session.like.removed", SessionLikeRemovedEvent.builder()
                    .sessionId(sessionId).actorId(userId).recipientUserId(session.getCreatedBy()).build());
        }
    }

    @Override
    @Transactional(readOnly = true)
    public List<UUID> getParticipantIdsByStatuses(Long sessionId,
                                                  List<ParticipantStatus> participantStatuses,
                                                  List<SessionStatus> allowedSessionStatuses) {
        Session session = sessionRepository.findById(sessionId).orElse(null);
        if (session == null || !allowedSessionStatuses.contains(session.getStatus())) {
            return Collections.emptyList();
        }
        return sessionParticipantRepository.findBySessionIdAndStatusIn(sessionId, participantStatuses).stream()
                .map(SessionParticipant::getUserId)
                .distinct()
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, String> getSessionTitlesByIds(List<Long> sessionIds) {
        // SESSION-49: the title is required again (V088), but a null one must never fail the whole caller (the
        // notification list 500'd on one): a session without a title is simply left out of the map.
        return sessionRepository.findAllById(sessionIds).stream()
                .filter(session -> session.getTitle() != null)
                .collect(Collectors.toMap(Session::getId, Session::getTitle));
    }

    /** SESSION-10/A17 — the sole gate standing between a caller and a session's comment thread or
     * its own like, since post-impl's own PostGate makes SESSION_POST unconditionally unavailable.
     * Delegates to SessionGate (this module's own ResourceGate&lt;Session&gt;, same shape as
     * post-impl's PostGate) rather than reimplementing the two-question logic here. */
    private Session requireSessionAccess(Long sessionId, UUID callerId) {
        Session session = sessionRepository.findById(sessionId).orElse(null);
        return sessionGate.require(session, callerId,
                "SESSION_NOT_FOUND", "Session not found",
                "SESSION_FORBIDDEN", "You don't have access to this session");
    }

    private Session findSessionOrThrow(Long sessionId) {
        return sessionRepository.findById(sessionId)
                .orElseThrow(() -> ResourceNotFoundException.coded("SESSION_NOT_FOUND", "Session not found with id: '" + sessionId + "'", null));
    }

    /**
     * SESSION-114: the session row under a write lock held until the transaction ends. Used by the three calls that must not
     * run at once on one session: {@code joinSession} and {@code approveParticipant} (they write a {@code JOINED} row) and
     * {@code cancelSession} (it refuses when someone else has joined). The loser waits, then reads the winner's committed state.
     */
    private Session findSessionForUpdateOrThrow(Long sessionId) {
        return sessionRepository.findByIdForUpdate(sessionId)
                .orElseThrow(() -> ResourceNotFoundException.coded("SESSION_NOT_FOUND", "Session not found with id: '" + sessionId + "'", null));
    }

    /**
     * SESSION-21 — writes one system entry into this session's discussion thread (the companion
     * {@code SESSION_POST}'s comment list), for the three moments that already emit an outbox
     * event: a participant joined, a participant left, and the session started.
     *
     * <p>Authored by the session's own {@code createdBy}, never the participant the entry is
     * <em>about</em>. A system comment has no real author, and this codebase resolves that by
     * putting a real user in the NOT NULL column and letting a type discriminator carry the
     * "this is a system entry" signal — B9's {@code GROUP_SYSTEM} precedent, where the group's
     * owner authors a welcome post about someone else — rather than making the column nullable.
     *
     * <p><b>Deliberately does not emit {@code session.comment.created}.</b> All three trigger
     * points already notify through their own event ({@code participant.joined}/{@code .left},
     * {@code status.started}); firing a comment notification too would ping every participant
     * twice for one occurrence. This is a confirmed product decision, not an oversight — see
     * {@code modules/session/docs/MVP/SESSION-21_SYSTEM_COMMENTS_IN_SESSION_THREAD.md}.
     */
    private void writeSystemComment(Session session, String content, SystemCode systemCode, Map<String, String> params) {
        commentService.createSystemSessionComment(session.getPostId(), session.getCreatedBy(), content, systemCode, params);
    }

    /**
     * SESSION-GL-63: a participant entry ("Alex joined the session"): the name is resolved once, baked into both the
     * English fallback {@code content} and the {@code name} param of the code the client localises.
     */
    private void writeParticipantComment(Session session, UUID userId, SystemCode systemCode, String englishSuffix) {
        String name = resolveParticipantName(userId);
        writeSystemComment(session, name + englishSuffix, systemCode, Map.of("name", name));
    }

    /**
     * Resolves a participant's display name for a system comment's server-templated content, via
     * the same batch cross-domain call the response mappers use. Falls back to a neutral label
     * rather than throwing, so an unresolvable user can never fail an otherwise valid join/leave.
     * The name is baked in at write time (same as {@code GroupServiceImpl.postWelcomeMessage}), so
     * a later rename won't rewrite history in the thread.
     */
    private String resolveParticipantName(UUID userId) {
        UserSummaryResponse user = userService.getUserSummariesByIds(List.of(userId)).get(userId);
        return user != null ? user.getFullName() : "A participant";
    }

    private void requireCanModify(Session session, UUID userId) {
        if (session.getGroupId() == null) {
            if (!session.getCreatedBy().equals(userId)) {
                throw new ForbiddenException("SESSION_CREATOR_REQUIRED", "Only the creator can modify this session", null);
            }
        } else {
            // SESSION-GROUP-1: a group session is managed by its creator, for as long as they are still a member of the
            // group (a creator who left loses the right), and by the group's owner and admins.
            boolean creatorWhileMember = session.getCreatedBy().equals(userId)
                    && groupService.isGroupMember(session.getGroupId(), userId);
            if (!creatorWhileMember && !groupService.canManageMembers(session.getGroupId(), userId)) {
                throw new ForbiddenException("SESSION_GROUP_ADMIN_REQUIRED",
                        "Only the creator or a group owner or admin can modify this session", null);
            }
        }
    }

    /** SESSION-GROUP-1 — the validated members of a {@code SPECIFIC} audience (the rule lives in {@link GroupAudiences}). */
    private List<UUID> resolveSpecificAudience(Long groupId, UUID creatorId, List<UUID> requested) {
        return GroupAudiences.validateSpecific(requested, creatorId, new HashSet<>(groupService.getMemberUserIds(groupId)));
    }

    private SessionResponse toResponse(Session session, UUID callerId) {
        return mapToResponses(List.of(session), callerId).get(0);
    }

    private Page<SessionResponse> toResponsePage(Page<Session> sessions, UUID callerId) {
        List<SessionResponse> mapped = mapToResponses(sessions.getContent(), callerId);
        return new PageImpl<>(mapped, sessions.getPageable(), sessions.getTotalElements());
    }

    /**
     * Batch-resolves creator/sport/location/participant-count/caller's-own-participation/
     * SESSION_POST-like-info for a list of sessions in one round trip each — never per-row calls
     * in a loop, per the no-N+1 rule. callerId (SESSION-9) resolves each
     * SessionResponse.callerParticipation and (session-like heart button) whose posts callerId
     * has liked.
     */
    private List<SessionResponse> mapToResponses(List<Session> sessions, UUID callerId) {
        if (sessions.isEmpty()) {
            return Collections.emptyList();
        }

        List<UUID> userIds = sessions.stream()
                .flatMap(s -> Stream.of(s.getCreatedBy(), s.getCancelledBy()))
                .filter(Objects::nonNull)
                .distinct()
                .collect(Collectors.toList());
        List<Long> sportIds = sessions.stream().map(Session::getSportId).distinct().collect(Collectors.toList());
        // SESSION-24: locationId is nullable (a PREPARING session may not have one yet) — filtered
        // before the batch lookup, same as userIds above, since a null id has no meaning to pass on.
        List<Long> locationIds = sessions.stream().map(Session::getLocationId)
                .filter(Objects::nonNull).distinct().collect(Collectors.toList());
        List<Long> sessionIds = sessions.stream().map(Session::getId).collect(Collectors.toList());
        List<Long> postIds = sessions.stream().map(Session::getPostId).distinct().collect(Collectors.toList());

        // U18: createdByFullName/cancelledByFullName below read only fullName.
        Map<UUID, UserSummaryResponse> users = userService.getUserSummariesByIds(userIds);
        Map<Long, SportResponse> sports = sportIds.isEmpty() ? Collections.emptyMap() : sportService.getActiveSportsByIds(sportIds);
        Map<Long, LocationResponse> locations = locationService.getLocationsByIds(locationIds);
        Map<Long, Long> participantCounts = sessionParticipantRepository
                .countBySessionIdsAndStatus(sessionIds, ParticipantStatus.JOINED).stream()
                .collect(Collectors.toMap(
                        SessionParticipantRepository.SessionParticipantCount::getSessionId,
                        SessionParticipantRepository.SessionParticipantCount::getCount));
        // Caller's own row per session, if any — not enriched with userFullName/userAvatarUrl
        // (it's always the caller's own identity, which they already know client-side).
        Map<Long, SessionParticipantResponse> callerParticipations = sessionParticipantRepository
                .findBySessionIdInAndUserId(sessionIds, callerId).stream()
                .collect(Collectors.toMap(SessionParticipant::getSessionId, p -> SessionParticipantResponse.builder()
                        .id(p.getId())
                        .sessionId(p.getSessionId())
                        .userId(p.getUserId())
                        .status(p.getStatus())
                        .rejectReason(p.getRejectReason())
                        .createdAt(p.getCreatedAt())
                        .build()));
        Map<Long, PostLikeInfoResponse> postLikeInfo = postService.getSessionPostLikeInfo(postIds, callerId);

        return sessions.stream()
                .map(session -> SessionResponse.builder()
                        .id(session.getId())
                        .postId(session.getPostId())
                        .groupId(session.getGroupId())
                        .sessionType(session.getSessionType())
                        .createdBy(session.getCreatedBy())
                        .createdByFullName(Optional.ofNullable(users.get(session.getCreatedBy()))
                                .map(UserSummaryResponse::getFullName).orElse(null))
                        .sportId(session.getSportId())
                        .sportName(Optional.ofNullable(session.getSportId())
                                .map(sports::get).map(SportResponse::getName).orElse(null))
                        .title(session.getTitle())
                        .description(session.getDescription())
                        .location(locations.get(session.getLocationId()))
                        .locationNote(session.getLocationNote())
                        .scheduledStart(session.getScheduledStart())
                        .scheduledEndAt(session.getScheduledEndAt())
                        .status(session.getStatus())
                        .cancelReason(session.getCancelReason())
                        .cancelledBy(session.getCancelledBy())
                        .cancelledByFullName(Optional.ofNullable(session.getCancelledBy())
                                .map(users::get).map(UserSummaryResponse::getFullName).orElse(null))
                        .cancelledAt(session.getCancelledAt())
                        // initialSlot (participants already accounted for outside the app) sits on
                        // top of the real JOINED count — not a raw participant-table count.
                        .participantCount(participantCounts.getOrDefault(session.getId(), 0L)
                                + session.getInitialSlot())
                        .capacity(session.getCapacity())
                        .feeType(session.getFeeType())
                        .feeAmountVnd(session.getFeeAmountVnd())
                        .autoApprove(session.getAutoApprove())
                        .isPublic(session.getIsPublic())
                        .initialSlot(session.getInitialSlot())
                        .maleSlots(session.getMaleSlots())
                        .femaleSlots(session.getFemaleSlots())
                        .gameMood(session.getGameMood())
                        .feeNote(session.getFeeNote())
                        .callerParticipation(callerParticipations.get(session.getId()))
                        .likeCount(Optional.ofNullable(postLikeInfo.get(session.getPostId()))
                                .map(PostLikeInfoResponse::getLikeCount).orElse(0L))
                        .isLikedByCurrentUser(Optional.ofNullable(postLikeInfo.get(session.getPostId()))
                                .map(PostLikeInfoResponse::getIsLikedByCurrentUser).orElse(false))
                        // SESSION-23 — column on the already-loaded entity; no extra query, no N+1.
                        .attributes(session.getAttributes())
                        .createdAt(session.getCreatedAt())
                        .updatedAt(session.getUpdatedAt())
                        .build())
                .collect(Collectors.toList());
    }
}
