package com.sportconnect.session.season;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.group.api.dto.GroupResponse;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.api.dto.CreateSeasonRequest;
import com.sportconnect.session.api.dto.FittingSeasonResponse;
import com.sportconnect.session.api.dto.GroupMemberStatisticsResponse;
import com.sportconnect.session.api.dto.GroupStatisticsResponse;
import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse;
import com.sportconnect.session.api.dto.LeaderboardRefreshResponse;
import com.sportconnect.session.api.dto.LeaderboardResponse;
import com.sportconnect.session.api.dto.SeasonCollectionMode;
import com.sportconnect.session.api.dto.SeasonDefaultsResponse;
import com.sportconnect.session.api.dto.SeasonLinkedSessionResponse;
import com.sportconnect.session.api.dto.SeasonLinksRequest;
import com.sportconnect.session.api.dto.SeasonResponse;
import com.sportconnect.session.api.dto.SeasonStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.UpdateSeasonRequest;
import com.sportconnect.session.api.service.GroupSeasonService;
import com.sportconnect.session.entity.GroupSessionSettings;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.repository.GroupSessionSettingsRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.ranking.LeaderboardServiceImpl;
import com.sportconnect.session.stats.SeasonMemberStats;
import com.sportconnect.session.stats.HeadToHeadReader;
import com.sportconnect.session.stats.MemberH2hDoc;
import com.sportconnect.session.stats.MemberStatsView;
import com.sportconnect.session.stats.SeasonMemberStatsRepository;
import com.sportconnect.session.stats.SeasonStatsCounter;
import com.sportconnect.session.stats.SessionStatisticsServiceImpl;
import com.sportconnect.session.stats.SessionStatsJob;
import com.sportconnect.session.stats.SessionStatsJobRepository;
import com.sportconnect.session.stats.StatisticsSchema;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import com.sportconnect.social.post.api.dto.PostLikeInfoResponse;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.service.CommentService;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * SESSION-55 slice 1 - see {@link GroupSeasonService}. Reads are for members of an active group, every write for its owner and admins.
 * A change and the group post that announces it are one transaction. Creating and editing take the group's mutex
 * ({@link SeasonGroupLock}) so two overlapping requests cannot both pass the limit and overlap checks; an edit, a cancel and a link change
 * also take the season's own row lock, the same one the status job takes, so a transition and an edit never interleave.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GroupSeasonServiceImpl implements GroupSeasonService {

    /** At most this many seasons per group in {@code SCHEDULED} or {@code ONGOING} (owner, 2026-11-27). */
    static final int MAX_OPEN = 2;
    /** At most this many ids in each of the add and remove lists of one links call. */
    static final int MAX_LINKS_PER_CALL = 20;

    /** SESSION-92: link edits are taken while the season is scheduled (the owner plans ahead), ongoing or completed; a finalised or cancelled one is frozen. */
    private static final Set<SeasonStatus> LINKS_EDITABLE = EnumSet.of(SeasonStatus.SCHEDULED, SeasonStatus.ONGOING, SeasonStatus.COMPLETED);
    /** The seasons that count sessions; a link made in a scheduled season waits for the start. */
    private static final Set<SeasonStatus> COUNTS = EnumSet.of(SeasonStatus.ONGOING, SeasonStatus.COMPLETED);
    /** The session statuses an AUTO season lists (the adding gate's statuses). */
    private static final Set<SessionStatus> LISTED = EnumSet.of(SessionStatus.SCHEDULED, SessionStatus.ONGOING, SessionStatus.COMPLETED);
    /** What the link call answers: the first page of the season's sessions. */
    private static final int LINKS_ANSWER_SIZE = 20;
    private static final LinkCounts NO_LINKS = new LinkCounts(0, 0);

    /** SESSION-91: how many sessions a season has linked (MANUAL) and unlinked (AUTO). */
    private record LinkCounts(int linked, int unlinked) {
    }

    private final GroupSeasonRepository seasonRepository;
    private final GroupSeasonSessionRepository linkRepository;
    private final SessionRepository sessionRepository;
    private final GroupSessionSettingsRepository settingsRepository;
    private final GroupService groupService;
    private final SportService sportService;
    private final PostService postService;
    private final CommentService commentService;
    private final UserService userService;
    private final SeasonRules seasonRules;
    private final SeasonGroupLock groupLock;
    private final SeasonGate seasonGate;
    private final SeasonAnnouncer announcer;
    private final SeasonRowLock rowLock;
    private final SeasonFinaliser finaliser;
    private final SeasonStatsCounter statsCounter;
    private final SessionStatsJobRepository jobRepository;
    private final SeasonMemberStatsRepository memberStatsRepository;
    // SESSION-76: the season's head-to-head reads (the same reader the group's use)
    private final HeadToHeadReader headToHeadReader;
    private final SessionStatisticsServiceImpl statisticsService;
    private final LeaderboardServiceImpl leaderboardService;

    /** Replaceable in tests, like the other services of this module. */
    private Clock clock = Clock.systemUTC();

    void setClock(Clock clock) {
        this.clock = clock;
    }

    // ---- defaults, create, edit, cancel ----------------------------------------------------------------------------

    @Override
    @Transactional(readOnly = true)
    public SeasonDefaultsResponse getDefaults(Long groupId, UUID callerId) {
        requireManager(groupId, callerId);
        GroupResponse group = groupService.getGroup(groupId, callerId);
        ZoneId zone = zoneOf(group);
        StatisticsSchema sport = sportSchema(group.getSportId());
        Map<String, Object> statsConfig = seasonRules.defaultStatsConfig(sport, groupStatsConfig(groupId));
        Map<String, Object> rule = seasonRules.defaultRankingRule(group.getSportId(), groupId, sport, sport.forGroup(statsConfig));
        return SeasonDefaultsResponse.builder()
                .statsConfig(statsConfig)
                .rankingRule(rule)
                .timezone(zone.getId())
                .today(today(zone))
                .maxDays(SeasonDates.MAX_DAYS)
                .build();
    }

    @Override
    @Transactional
    public SeasonResponse create(Long groupId, UUID callerId, CreateSeasonRequest request) {
        requireManager(groupId, callerId);
        GroupResponse group = groupService.getGroup(groupId, callerId);
        ZoneId zone = zoneOf(group);
        String name = requireName(request.getName());
        SeasonDates.validate(request.getStartDate(), request.getEndDate(), today(zone));
        Instant startAt = SeasonDates.startAt(request.getStartDate(), zone);
        Instant endAt = SeasonDates.endAt(request.getEndDate(), zone);
        Long sportId = requireStatisticsSport(group);
        StatisticsSchema sport = sportSchema(sportId);

        Map<String, Object> statsConfig = request.getStatsConfig() != null
                ? seasonRules.statsConfigOf(request.getStatsConfig(), sport)
                : seasonRules.defaultStatsConfig(sport, groupStatsConfig(groupId));
        StatisticsSchema view = sport.forGroup(statsConfig);
        Map<String, Object> rule = request.getRankingRule() != null
                ? seasonRules.rankingRuleOf(request.getRankingRule(), sport, view)
                : seasonRules.defaultRankingRule(sportId, groupId, sport, view);

        // From here the group's seasons are read under the group's mutex, so two creates cannot both pass.
        groupLock.lock(groupId);
        requireRoom(groupId, null, startAt, endAt, true, zone);

        Instant now = clock.instant();
        Long postId = postService.createSeasonPost(callerId, "Season: " + name);
        GroupSeason season = seasonRepository.save(GroupSeason.builder()
                .groupId(groupId)
                .sportId(sportId)
                .name(name)
                .startAt(startAt)
                .endAt(endAt)
                .status(SeasonStatus.SCHEDULED)
                .collectionMode(request.getCollectionMode() != null ? request.getCollectionMode() : SeasonCollectionMode.AUTO)
                .inheritRanks(Boolean.TRUE.equals(request.getInheritRanks()))
                .statsConfig(statsConfig)
                .rankingRule(rule)
                .postId(postId)
                .createdBy(callerId)
                .createdAt(now)
                .updatedAt(now)
                .build());
        announcer.announce(season, SystemCode.GROUP_SEASON_CREATED, nameOf(callerId));
        log.info("Season {} created in group {} by {} ({} to {}, {})", season.getId(), groupId, callerId,
                request.getStartDate(), request.getEndDate(), season.getCollectionMode());
        return toResponse(season, zone, NO_LINKS, null, null);
    }

    @Override
    @Transactional
    public SeasonResponse update(Long groupId, Long seasonId, UUID callerId, UpdateSeasonRequest request) {
        requireManager(groupId, callerId);
        groupLock.lock(groupId);
        GroupSeason season = lockedSeason(groupId, seasonId);
        // Editable only while it is scheduled AND has not started: the clock decides (the status job can lag by one tick), the status
        // keeps a season cancelled before its start out.
        if (season.getStatus() != SeasonStatus.SCHEDULED || !clock.instant().isBefore(season.getStartAt())) {
            throw new ConflictException("SESSION_SEASON_NOT_EDITABLE", "Only a scheduled season that has not started can be edited",
                    Map.of("status", season.getStatus().name()));
        }
        StatisticsSchema sport = sportSchema(season.getSportId());
        // SESSION-92: what the edit changes decides which link rows go (a name or stat-list edit touches none)
        Instant oldStartAt = season.getStartAt();
        Instant oldEndAt = season.getEndAt();
        boolean modeChanged = request.getCollectionMode() != null && request.getCollectionMode() != season.getCollectionMode();

        GroupResponse group = groupService.getGroup(groupId, callerId);
        ZoneId zone = zoneOrNull(group);
        if (request.getStartDate() != null || request.getEndDate() != null) {
            // a date was sent: both ends are read again in the group's timezone now (an end sent alone keeps the start's date as it reads today)
            ZoneId datesZone = zoneOf(group);
            LocalDate start = request.getStartDate() != null ? request.getStartDate() : SeasonDates.startDate(season.getStartAt(), datesZone);
            LocalDate end = request.getEndDate() != null ? request.getEndDate() : SeasonDates.endDate(season.getEndAt(), datesZone);
            SeasonDates.validate(start, end, today(datesZone));
            Instant startAt = SeasonDates.startAt(start, datesZone);
            Instant endAt = SeasonDates.endAt(end, datesZone);
            requireRoom(groupId, season.getId(), startAt, endAt, false, datesZone);
            season.setStartAt(startAt);
            season.setEndAt(endAt);
        }

        Map<String, Object> statsConfig = request.getStatsConfig() != null
                ? seasonRules.statsConfigOf(request.getStatsConfig(), sport) : season.getStatsConfig();
        StatisticsSchema view = sport.forGroup(statsConfig);
        Map<String, Object> rule;
        if (request.getRankingRule() != null) {
            rule = seasonRules.rankingRuleOf(request.getRankingRule(), sport, view);
        } else if (request.getStatsConfig() != null) {
            // a new stat list: the rule the season keeps must still be one the list can value (the owner sends both when it cannot)
            rule = seasonRules.rankingRuleOf(season.getRankingRule(), sport, view);
        } else {
            rule = season.getRankingRule();
        }

        if (request.getName() != null) {
            season.setName(requireName(request.getName()));
        }
        if (request.getCollectionMode() != null) {
            season.setCollectionMode(request.getCollectionMode());
        }
        if (request.getInheritRanks() != null) {
            season.setInheritRanks(request.getInheritRanks());
        }
        season.setStatsConfig(statsConfig);
        season.setRankingRule(rule);
        season.setUpdatedAt(clock.instant());
        season = seasonRepository.save(season);
        if (modeChanged) {
            // the rows mean the other thing in the other mode (a link, an unlink): a switch drops them all, in both directions
            linkRepository.deleteAll(linkRepository.findBySeasonId(season.getId()));
        } else if (!season.getStartAt().equals(oldStartAt) || !season.getEndAt().equals(oldEndAt)) {
            dropRowsOutsideWindow(season);
        }
        return toResponse(season, zone, linkCountsOf(season.getId()), null, null);
    }

    /**
     * SESSION-92: after a change of the dates, deletes the link rows ({@code LINKED} and {@code UNLINKED}) of the sessions that do not fit the new
     * window (their end is no longer in it, or the session is gone) and keeps the others, so moving a date does not throw away the owner's choices.
     * The sessions of the rows are read in one batch.
     */
    private void dropRowsOutsideWindow(GroupSeason season) {
        List<GroupSeasonSession> rows = linkRepository.findBySeasonId(season.getId());
        if (rows.isEmpty()) {
            return;
        }
        Map<Long, Session> sessions = sessionRepository.findAllById(rows.stream().map(GroupSeasonSession::getSessionId).toList()).stream()
                .collect(Collectors.toMap(Session::getId, Function.identity()));
        linkRepository.deleteAll(rows.stream().filter(row -> {
            Session session = sessions.get(row.getSessionId());
            return session == null || !SeasonDates.contains(season.getStartAt(), season.getEndAt(), session.effectiveEnd());
        }).toList());
    }

    @Override
    @Transactional
    public SeasonResponse cancel(Long groupId, Long seasonId, UUID callerId) {
        requireManager(groupId, callerId);
        GroupSeason season = lockedSeason(groupId, seasonId);
        if (!season.getStatus().isOpen()) {
            throw new ConflictException("SESSION_SEASON_NOT_CANCELLABLE", "Only a scheduled or ongoing season can be cancelled",
                    Map.of("status", season.getStatus().name()));
        }
        Instant now = clock.instant();
        season.setStatus(SeasonStatus.CANCELLED);
        season.setCancelledBy(callerId);
        season.setCancelledAt(now);
        season.setUpdatedAt(now);
        season = seasonRepository.save(season);
        announcer.announce(season, SystemCode.GROUP_SEASON_CANCELLED, nameOf(callerId));
        log.info("Season {} of group {} cancelled by {}", seasonId, groupId, callerId);
        return toResponse(season, zoneOrNull(groupService.getGroup(groupId, callerId)), linkCountsOf(season.getId()), null, null);
    }

    @Override
    @Transactional
    public SeasonResponse finalise(Long groupId, Long seasonId, UUID callerId) {
        requireManager(groupId, callerId);
        GroupSeason season = lockedSeason(groupId, seasonId);
        if (season.getStatus() != SeasonStatus.COMPLETED) {
            throw new ConflictException("SESSION_SEASON_NOT_FINALISABLE", "Only a completed season can be finalised",
                    Map.of("status", season.getStatus().name()));
        }
        // at once, without waiting for the guard: the sessions the engine has not counted yet are counted straight into the season
        finaliser.finalise(season, clock.instant(), nameOf(callerId));
        return toResponse(season, zoneOrNull(groupService.getGroup(groupId, callerId)), linkCountsOf(seasonId), null, null);
    }

    // ---- reads ------------------------------------------------------------------------------------------------------

    @Override
    @Transactional(readOnly = true)
    public SeasonResponse get(Long groupId, Long seasonId, UUID callerId) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        PostLikeInfoResponse like = postService.getSessionPostLikeInfo(List.of(season.getPostId()), callerId).get(season.getPostId());
        return toResponse(season, zoneOrNull(groupService.getGroup(groupId, callerId)), linkCountsOf(seasonId),
                like != null ? like.getLikeCount() : 0L, like != null ? like.getIsLikedByCurrentUser() : Boolean.FALSE);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<SeasonResponse> list(Long groupId, UUID callerId, Set<SeasonStatus> statuses, Pageable pageable) {
        requireMember(groupId, callerId);
        Set<SeasonStatus> wanted = statuses == null || statuses.isEmpty() ? EnumSet.allOf(SeasonStatus.class) : statuses;
        Page<GroupSeason> page = seasonRepository.findByGroupIdAndStatusInOrderByStartAtDescIdDesc(groupId, wanted, pageable);
        // one query for the link counts of the whole page, never one per season
        Map<Long, LinkCounts> counts = new HashMap<>();
        if (!page.isEmpty()) {
            linkRepository.countBySeasonIds(page.getContent().stream().map(GroupSeason::getId).toList()).forEach(row -> counts.merge(
                    row.getSeasonId(),
                    row.getState() == SeasonLinkState.LINKED ? new LinkCounts(row.getCount().intValue(), 0) : new LinkCounts(0, row.getCount().intValue()),
                    (a, b) -> new LinkCounts(a.linked() + b.linked(), a.unlinked() + b.unlinked())));
        }
        ZoneId zone = zoneOrNull(groupService.getGroup(groupId, callerId));
        return page.map(season -> toResponse(season, zone, counts.getOrDefault(season.getId(), NO_LINKS), null, null));
    }

    @Override
    @Transactional(readOnly = true)
    public Page<SeasonLinkedSessionResponse> getLinks(Long groupId, Long seasonId, UUID callerId, Pageable pageable) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return linksOf(season, pageable);
    }

    // ---- links ------------------------------------------------------------------------------------------------------

    @Override
    @Transactional
    public Page<SeasonLinkedSessionResponse> updateLinks(Long groupId, Long seasonId, UUID callerId, SeasonLinksRequest request) {
        requireManager(groupId, callerId);
        GroupSeason season = lockedSeason(groupId, seasonId);
        if (!LINKS_EDITABLE.contains(season.getStatus())) {
            throw new ConflictException("SESSION_SEASON_LINKS_NOT_ALLOWED", "Sessions can be linked or unlinked only while the season is scheduled, ongoing or completed",
                    Map.of("status", season.getStatus().name(), "collectionMode", season.getCollectionMode().name()));
        }
        Set<Long> add = idsOf(request.getAdd());
        Set<Long> remove = idsOf(request.getRemove());
        Set<Long> all = new LinkedHashSet<>(add);
        all.addAll(remove);
        Map<Long, Session> found = all.isEmpty() ? Map.of() : sessionRepository.findAllById(all).stream()
                .collect(Collectors.toMap(Session::getId, Function.identity()));
        // every refusal comes before any write
        add.forEach(sessionId -> requireAddable(season, sessionId, found.get(sessionId)));
        if (season.getCollectionMode() == SeasonCollectionMode.AUTO) {
            // an AUTO season unlinks a session of its own group that ends in its window (no status gate: any session can be left out)
            remove.forEach(sessionId -> requireInWindow(season, sessionId, found.get(sessionId)));
        }
        if (!remove.isEmpty()) {
            unlink(season, remove, callerId);
        }
        if (!add.isEmpty()) {
            link(season, add, found, callerId);
        }
        return linksOf(season, PageRequest.of(0, LINKS_ANSWER_SIZE));
    }

    /** The adding gate (SESSION-91) for one session: it exists, is the season's group's, and passes {@link SeasonLinkRules#addRefusal}. */
    private void requireAddable(GroupSeason season, Long sessionId, Session session) {
        requireOfGroup(season, sessionId, session);
        String refusal = SeasonLinkRules.addRefusal(season.getStartAt(), season.getEndAt(), session.getStatus(), session.effectiveEnd());
        if (refusal != null) {
            throw invalidSession(sessionId, refusal);
        }
    }

    private void requireInWindow(GroupSeason season, Long sessionId, Session session) {
        requireOfGroup(season, sessionId, session);
        if (!SeasonDates.contains(season.getStartAt(), season.getEndAt(), session.effectiveEnd())) {
            throw invalidSession(sessionId, SeasonLinkRules.REASON_OUT_OF_RANGE);
        }
    }

    private static void requireOfGroup(GroupSeason season, Long sessionId, Session session) {
        if (session == null || !season.getGroupId().equals(session.getGroupId())) {
            throw invalidSession(sessionId, session == null ? "NOT_FOUND" : "NOT_IN_GROUP");
        }
    }

    /**
     * Takes sessions out of a season whose row the caller has locked. What the season had counted of them is subtracted in one pass, exactly what
     * its ledger holds (a session it never counted has nothing to take out). Then a MANUAL season deletes the link, and an AUTO season records an
     * {@code UNLINKED} row (once: a session already unlinked is left as it is).
     */
    private void unlink(GroupSeason season, Set<Long> sessionIds, UUID callerId) {
        statsCounter.removeFrom(season, sessionIds);
        if (season.getCollectionMode() == SeasonCollectionMode.AUTO) {
            Set<Long> already = sessionIdsOf(season, SeasonLinkState.UNLINKED);
            Instant now = clock.instant();
            for (Long sessionId : sessionIds) {
                if (!already.contains(sessionId)) {
                    linkRepository.save(new GroupSeasonSession(season.getId(), sessionId, SeasonLinkState.UNLINKED, callerId, now));
                }
            }
        } else {
            linkRepository.deleteBySeasonIdAndSessionIdInAndState(season.getId(), sessionIds, SeasonLinkState.LINKED);
        }
    }

    /**
     * Puts sessions into a season whose row the caller has locked, after the adding gate: a MANUAL season links the ones not linked yet, an AUTO season
     * deletes the {@code UNLINKED} row of the ones that have one (a session with none already counts by range: nothing to do). A session that
     * passes the counting gate and that the statistics engine has already finished is <b>counted at once</b>: the engine ran for it while it was out
     * and skipped it, and nothing wakes it again. Any other is counted by the engine (it re-checks under the season's lock) or by the finalise sweep.
     */
    private void link(GroupSeason season, Set<Long> sessionIds, Map<Long, Session> found, UUID callerId) {
        boolean auto = season.getCollectionMode() == SeasonCollectionMode.AUTO;
        Set<Long> present = sessionIdsOf(season, auto ? SeasonLinkState.UNLINKED : SeasonLinkState.LINKED);
        Set<Long> toApply = new LinkedHashSet<>();
        for (Long sessionId : sessionIds) {
            // AUTO: only a session that has an UNLINKED row changes; MANUAL: only a session that has no link row yet
            if (auto == present.contains(sessionId)) {
                toApply.add(sessionId);
            }
        }
        if (toApply.isEmpty()) {
            return;
        }
        if (auto) {
            linkRepository.deleteBySeasonIdAndSessionIdInAndState(season.getId(), toApply, SeasonLinkState.UNLINKED);
        } else {
            Instant now = clock.instant();
            toApply.forEach(sessionId -> linkRepository.save(new GroupSeasonSession(season.getId(), sessionId, callerId, now)));
        }
        for (Long sessionId : toApply) {
            Session session = found.get(sessionId);
            if (COUNTS.contains(season.getStatus())
                    && SeasonLinkRules.counts(season.getStartAt(), season.getEndAt(), session.getStatus(), session.effectiveEnd()) && engineFinished(sessionId)) {
                statsCounter.countInto(season, session);
            }
        }
    }

    private Set<Long> sessionIdsOf(GroupSeason season, SeasonLinkState state) {
        return linkRepository.findBySeasonIdAndState(season.getId(), state).stream().map(GroupSeasonSession::getSessionId)
                .collect(Collectors.toSet());
    }

    /** Whether the statistics engine is done with the session ({@code DONE}, or {@code SKIPPED}: nothing to count), so nothing will count it into the season later by itself. */
    private boolean engineFinished(Long sessionId) {
        return jobRepository.findById(sessionId)
                .map(job -> job.getStatus() == SessionStatsJob.Status.DONE || job.getStatus() == SessionStatsJob.Status.SKIPPED)
                .orElse(false);
    }

    private static BadRequestException invalidSession(Long sessionId, String reason) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("reason", reason);
        params.put("sessionId", sessionId);
        return new BadRequestException("SESSION_SEASON_SESSION_INVALID",
                "Session " + sessionId + " cannot be linked to this season: " + reason, params);
    }

    private static Set<Long> idsOf(List<Long> ids) {
        if (ids == null) {
            return Set.of();
        }
        Set<Long> unique = new LinkedHashSet<>(ids);
        if (unique.size() > MAX_LINKS_PER_CALL) {
            throw new BadRequestException("SESSION_SEASON_SESSION_INVALID", "At most " + MAX_LINKS_PER_CALL + " sessions per call",
                    Map.of("reason", "TOO_MANY", "max", MAX_LINKS_PER_CALL));
        }
        return unique;
    }

    /**
     * The sessions in the season, a page, newest start first (SESSION-92). MANUAL: the sessions of its {@code LINKED} rows. AUTO: the group's sessions
     * ending in its window with a listed status, less the ones of its {@code UNLINKED} rows (the exclusions are one bounded read, the sessions one
     * paged query, never a read per session). The {@code counted} flag comes from the season's ledger.
     */
    private Page<SeasonLinkedSessionResponse> linksOf(GroupSeason season, Pageable pageable) {
        Pageable unsorted = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
        Page<Session> sessions;
        if (season.getCollectionMode() == SeasonCollectionMode.AUTO) {
            Set<Long> unlinked = sessionIdsOf(season, SeasonLinkState.UNLINKED);
            sessions = sessionRepository.findInSeasonWindow(season.getGroupId(), LISTED, season.getStartAt(), season.getEndAt(),
                    unlinked.isEmpty() ? List.of(-1L) : unlinked, unsorted);
        } else {
            Set<Long> linked = sessionIdsOf(season, SeasonLinkState.LINKED);
            sessions = linked.isEmpty() ? Page.empty(unsorted) : sessionRepository.findByIdsNewestFirst(linked, unsorted);
        }
        Map<String, Object> ledger = season.getCountedSessions();
        return sessions.map(session -> SeasonLinkedSessionResponse.builder()
                .sessionId(session.getId())
                .title(session.getTitle())
                .scheduledStart(session.getScheduledStart())
                .scheduledEndAt(session.effectiveEnd())
                .status(session.getStatus())
                .counted(ledger != null && ledger.containsKey(String.valueOf(session.getId())))
                .build());
    }

    @Override
    @Transactional(readOnly = true)
    public List<FittingSeasonResponse> getFittingSeasons(Long sessionId, UUID callerId) {
        Session session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new NotFoundException("SESSION_NOT_FOUND", "Session not found", null));
        Long groupId = session.getGroupId();
        if (groupId == null) {
            return List.of();
        }
        requireMember(groupId, callerId);
        if (session.getStatus() == SessionStatus.CANCELLED || session.getStatus() == SessionStatus.PREPARING) {
            return List.of();
        }
        List<GroupSeason> seasons = seasonRepository.findContaining(groupId, LINKS_EDITABLE, session.effectiveEnd());
        if (seasons.isEmpty()) {
            return List.of();
        }
        // the session's rows in every season, read once (seasons of a group do not overlap, so there is rarely more than one)
        Map<Long, SeasonLinkState> rowOf = linkRepository.findBySessionId(sessionId).stream()
                .collect(Collectors.toMap(GroupSeasonSession::getSeasonId, GroupSeasonSession::getState));
        ZoneId zone = zoneOrNull(groupService.getGroup(groupId, callerId));
        return seasons.stream().map(season -> FittingSeasonResponse.builder()
                .seasonId(season.getId())
                .name(season.getName())
                .status(season.getStatus())
                .collectionMode(season.getCollectionMode())
                .startDate(zone == null ? null : SeasonDates.startDate(season.getStartAt(), zone))
                .endDate(zone == null ? null : SeasonDates.endDate(season.getEndAt(), zone))
                .timezone(zone == null ? null : zone.getId())
                .inSeason(season.getCollectionMode() == SeasonCollectionMode.AUTO
                        ? rowOf.get(season.getId()) != SeasonLinkState.UNLINKED
                        : rowOf.get(season.getId()) == SeasonLinkState.LINKED)
                .build()).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public GroupStatisticsResponse getStatistics(Long groupId, Long seasonId, UUID callerId, Pageable pageable) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return statisticsService.listMembers(groupId, season.getSportId(), seasonView(season),
                memberStatsRepository.findViewsBySeasonId(seasonId), pageable);
    }

    @Override
    @Transactional(readOnly = true)
    public GroupMemberStatisticsResponse getMemberStatistics(Long groupId, Long seasonId, UUID callerId, UUID memberId, int page, int size) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        Optional<MemberStatsView> row = memberStatsRepository.findViewByKey(seasonId, memberId);
        return statisticsService.memberDetail(groupId, season.getSportId(), seasonView(season), memberId, page, size,
                row.orElseGet(() -> MemberStatsView.blank(memberId)), row.map(MemberStatsView::updatedAt).orElse(null));
    }

    // ---- SESSION-76: the season's head-to-head ----------------------------------------------------------------------------

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadOpponentsResponse getHeadToHeadOpponents(Long groupId, Long seasonId, UUID callerId, UUID userId, int page, int size) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return headToHeadReader.opponents(groupId, season.getSportId(), userId, h2hOf(season, userId), page, size);
    }

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadPlayerResponse getHeadToHeadPlayer(Long groupId, Long seasonId, UUID callerId, UUID userId, UUID opponentId) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return headToHeadReader.against(groupId, season.getSportId(), userId, opponentId, h2hOf(season, userId));
    }

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadPairsResponse getHeadToHeadPairs(Long groupId, Long seasonId, UUID callerId, UUID userId, UUID partnerId, int page, int size) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return headToHeadReader.pairs(groupId, season.getSportId(), userId, partnerId, h2hOf(season, userId), page, size);
    }

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadPairResponse getHeadToHeadPair(Long groupId, Long seasonId, UUID callerId, UUID userId, UUID partnerId, UUID opposingA, UUID opposingB) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return headToHeadReader.pairAgainst(groupId, season.getSportId(), userId, partnerId, opposingA, opposingB, h2hOf(season, userId));
    }

    /** The member's head-to-head in the season: one lookup selecting only that column; empty while the sport's switch is off or the member has no row. */
    private MemberH2hDoc h2hOf(GroupSeason season, UUID userId) {
        if (!sportService.isStatisticsEnabled(season.getSportId())) {
            return MemberH2hDoc.read(null);
        }
        return memberStatsRepository.findH2hByKey(season.getId(), userId)
                .map(column -> MemberH2hDoc.read(column.h2h())).orElseGet(() -> MemberH2hDoc.read(null));
    }

    /** The season's own stat list over the sport's current schema (an empty one, so nothing is shown, while the sport's statistics switch is off). */
    private StatisticsSchema seasonView(GroupSeason season) {
        return sportService.isStatisticsEnabled(season.getSportId())
                ? sportSchema(season.getSportId()).forGroup(season.getStatsConfig()) : StatisticsSchema.of(Map.of());
    }

    @Override
    @Transactional(readOnly = true)
    public LeaderboardResponse getLeaderboard(Long groupId, Long seasonId, UUID callerId, String kind, Integer cursor, int size) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return leaderboardService.getSeasonBoard(season, callerId, kind, cursor, size);
    }

    // not transactional: the build claims, reads and publishes in transactions of its own (as a group's manual refresh does)
    @Override
    public LeaderboardRefreshResponse refreshLeaderboard(Long groupId, Long seasonId, UUID callerId) {
        requireManager(groupId, callerId);
        GroupSeason season = seasonRepository.findByIdAndGroupId(seasonId, groupId)
                .orElseThrow(() -> new NotFoundException("SESSION_SEASON_NOT_FOUND", "Season not found", null));
        return leaderboardService.refreshSeasonBoard(season);
    }

    // ---- the season's thread ----------------------------------------------------------------------------------------

    @Override
    @Transactional(readOnly = true)
    public Page<CommentResponse> getComments(Long groupId, Long seasonId, UUID callerId, Pageable pageable) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return commentService.getSessionPostComments(season.getPostId(), callerId, pageable);
    }

    @Override
    @Transactional
    public CommentResponse createComment(Long groupId, Long seasonId, UUID callerId, CreateCommentRequest request) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        return commentService.createSessionComment(season.getPostId(), callerId, request);
    }

    @Override
    @Transactional
    public void likeComment(Long groupId, Long seasonId, Long commentId, UUID callerId) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        commentService.likeSessionComment(season.getPostId(), commentId, callerId);
    }

    @Override
    @Transactional
    public void unlikeComment(Long groupId, Long seasonId, Long commentId, UUID callerId) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        commentService.unlikeSessionComment(season.getPostId(), commentId, callerId);
    }

    @Override
    @Transactional
    public void like(Long groupId, Long seasonId, UUID callerId) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        postService.likeSessionPost(season.getPostId(), callerId);
    }

    @Override
    @Transactional
    public void unlike(Long groupId, Long seasonId, UUID callerId) {
        GroupSeason season = visibleSeason(groupId, seasonId, callerId);
        postService.unlikeSessionPost(season.getPostId(), callerId);
    }

    // ---- checks and helpers -----------------------------------------------------------------------------------------

    /** The season of this group, or 404 {@code SESSION_SEASON_NOT_FOUND}; then the gate (available, then visible: 404 then 403). */
    private GroupSeason visibleSeason(Long groupId, Long seasonId, UUID callerId) {
        GroupSeason season = seasonRepository.findByIdAndGroupId(seasonId, groupId).orElse(null);
        return seasonGate.require(season, callerId, "SESSION_SEASON_NOT_FOUND", "Season not found",
                "SESSION_GROUP_MEMBER_REQUIRED", "Only group members can view this group's seasons");
    }

    /** The season of this group with its row locked for the rest of the transaction (404 when it is not this group's). */
    private GroupSeason lockedSeason(Long groupId, Long seasonId) {
        GroupSeason season = rowLock.lock(seasonId).orElse(null);
        if (season == null || !season.getGroupId().equals(groupId)) {
            throw new NotFoundException("SESSION_SEASON_NOT_FOUND", "Season not found", null);
        }
        return season;
    }

    /**
     * The group may hold two open seasons ({@code create} only: an edit does not add one) and no two seasons that are not cancelled may
     * share a day. Both are read under the group's lock.
     */
    private void requireRoom(Long groupId, Long selfId, Instant startAt, Instant endAt, boolean counts, ZoneId zone) {
        if (counts && seasonRepository.countByGroupIdAndStatusIn(groupId, EnumSet.of(SeasonStatus.SCHEDULED, SeasonStatus.ONGOING)) >= MAX_OPEN) {
            throw new ConflictException("SESSION_SEASON_LIMIT", "A group can have at most " + MAX_OPEN + " scheduled or ongoing seasons",
                    Map.of("max", MAX_OPEN));
        }
        for (GroupSeason other : seasonRepository.findByGroupIdAndStatusNot(groupId, SeasonStatus.CANCELLED)) {
            if (!other.getId().equals(selfId)
                    && SeasonDates.overlaps(startAt, endAt, other.getStartAt(), other.getEndAt())) {
                Map<String, Object> params = new LinkedHashMap<>();
                params.put("seasonId", other.getId());
                params.put("startDate", SeasonDates.startDate(other.getStartAt(), zone).toString());
                params.put("endDate", SeasonDates.endDate(other.getEndAt(), zone).toString());
                throw new ConflictException("SESSION_SEASON_OVERLAP", "These dates overlap another season of the group", params);
            }
        }
    }

    private void requireActiveGroup(Long groupId) {
        if (!groupService.isGroupActive(groupId)) {
            throw ResourceNotFoundException.coded("GROUP_NOT_FOUND", "Group not found", null);
        }
    }

    private void requireMember(Long groupId, UUID callerId) {
        requireActiveGroup(groupId);
        if (!groupService.isGroupMember(groupId, callerId)) {
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can view this group's seasons", null);
        }
    }

    private void requireManager(Long groupId, UUID callerId) {
        requireActiveGroup(groupId);
        if (!groupService.canManageMembers(groupId, callerId)) {
            if (groupService.isGroupMember(groupId, callerId)) {
                throw new ForbiddenException("SESSION_GROUP_ADMIN_REQUIRED", "Only group owners and admins can change this group's seasons", null);
            }
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can view this group's seasons", null);
        }
    }

    private static String requireName(String name) {
        String trimmed = name == null ? "" : name.trim();
        if (trimmed.isEmpty()) {
            throw new BadRequestException("SESSION_SEASON_NAME_REQUIRED", "A season needs a name", null);
        }
        return trimmed;
    }

    /** The group's current timezone for showing a season's dates, or {@code null} when its region has none (the instants are still answered). */
    private static ZoneId zoneOrNull(GroupResponse group) {
        try {
            return zoneOf(group);
        } catch (ConflictException e) {
            return null;
        }
    }

    /** The group's timezone (B25), or 409: a season's local dates cannot be read without one, and none is guessed. */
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

    private LocalDate today(ZoneId zone) {
        return LocalDate.now(clock.withZone(zone));
    }

    /** The group's sport; a season needs statistics, so the sport must have them switched on (the same code the group setting uses). */
    private Long requireStatisticsSport(GroupResponse group) {
        if (group.getSportId() == null) {
            throw new BadRequestException("SESSION_SPORT_REQUIRED", "This group has no sport", null);
        }
        if (!sportService.isStatisticsEnabled(group.getSportId())) {
            throw new ConflictException("SESSION_GROUP_STATISTICS_NOT_AVAILABLE",
                    "This group's sport does not have statistics switched on", null);
        }
        return group.getSportId();
    }

    private StatisticsSchema sportSchema(Long sportId) {
        try {
            return StatisticsSchema.of(sportService.getResultSchema(sportId));
        } catch (ResourceNotFoundException e) {
            return StatisticsSchema.of(Map.of());
        }
    }

    private Map<String, Object> groupStatsConfig(Long groupId) {
        return settingsRepository.findById(groupId).map(GroupSessionSettings::getStatsConfig).orElse(null);
    }

    private String nameOf(UUID userId) {
        return userService.getUserSummariesByIds(List.of(userId)).values().stream().findFirst()
                .map(UserSummaryResponse::getFullName).orElse("");
    }


    private LinkCounts linkCountsOf(Long seasonId) {
        return new LinkCounts((int) linkRepository.countBySeasonIdAndState(seasonId, SeasonLinkState.LINKED),
                (int) linkRepository.countBySeasonIdAndState(seasonId, SeasonLinkState.UNLINKED));
    }

    private SeasonResponse toResponse(GroupSeason season, ZoneId zone, LinkCounts links, Long likeCount, Boolean liked) {
        return SeasonResponse.builder()
                .id(season.getId())
                .groupId(season.getGroupId())
                .sportId(season.getSportId())
                .name(season.getName())
                .startAt(season.getStartAt())
                .endAt(season.getEndAt())
                .startDate(zone == null ? null : SeasonDates.startDate(season.getStartAt(), zone))
                .endDate(zone == null ? null : SeasonDates.endDate(season.getEndAt(), zone))
                .timezone(zone == null ? null : zone.getId())
                .status(season.getStatus())
                .collectionMode(season.getCollectionMode())
                .inheritRanks(season.isInheritRanks())
                .statsConfig(season.getStatsConfig())
                .rankingRule(season.getRankingRule())
                .postId(season.getPostId())
                .createdBy(season.getCreatedBy())
                .createdAt(season.getCreatedAt())
                .cancelledAt(season.getCancelledAt())
                .finalisedAt(season.getFinalisedAt())
                .linkedSessionCount(links.linked())
                .unlinkedSessionCount(links.unlinked())
                .likeCount(likeCount != null ? likeCount : 0L)
                .isLikedByCurrentUser(liked != null ? liked : Boolean.FALSE)
                .build();
    }

}
