package com.sportconnect.session.stats;

import com.sportconnect.group.api.service.GroupMemberNumberService;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.entity.GroupSessionSettings;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.ranking.LeaderboardRanker;
import com.sportconnect.session.record.RecordReaders;
import com.sportconnect.session.record.RecordTypeReader;
import com.sportconnect.session.repository.GroupSessionSettingsRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.sport.api.service.SportService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * SESSION-105: the recount behind a group's leaderboard reset. It moves each member's {@code current_stats} from the group's applied reset date to
 * the requested one, in batches, without ever touching the all-time {@code stats}, the history or the head-to-head.
 *
 * <p><b>What it counts.</b> The group's sessions that ended in a date range (the engine's own end rule), counted again from the job results'
 * counted record ids (the {@code g} marker says whether the group's rows received the session: {@code 0} no, absent means counted before this
 * ticket and is assumed counted, SESSION-106 is the clean-up) through the group's stat list, into scratch documents per member. The counters are
 * sums and counts, so adding and taking out a range is exact. <b>Both sides are counted when it picks the cheaper one</b>: moving the date from
 * {@code old} to {@code new} is a delta over the sessions between the two dates (added when the date moves earlier, taken out when it moves
 * later; from no reset, the sessions before the date are taken off a copy of the all-time counters), or a rebuild of {@code current} from the
 * sessions on or after the new date; whichever lists fewer sessions runs.
 *
 * <p><b>Safe to repeat.</b> Each member row carries the run's token once it is done, in the same transaction as its change, so a retry skips
 * the rows already handled and continues after the cursor. A batch locks the group's reset row first (the same lock the engine share-locks while it
 * counts, and the request takes to flip the state), so a count and a batch never interleave, and a batch of a run whose token was replaced
 * stops at once. The row's {@code next_attempt_at} is the lease of the instance running it.
 *
 * <p><b>Failure.</b> A failed attempt is retried after 1, 5, 15 and 60 minutes; the fifth failure leaves {@code FAILED} (reads and the engine stay
 * paused for the group), which the tick still retries every six hours and a new request restarts from scratch ({@code rebuild}).
 */
@Slf4j
@Service
public class GroupStatsResetRecount {

    static final Duration LEASE = Duration.ofMinutes(10);
    static final int BATCH = 100;
    static final int MAX_ATTEMPTS = 5;
    private static final long[] BACKOFF_MINUTES = {1, 5, 15, 60};
    private static final Duration FAILED_WAIT = Duration.ofHours(6);
    private static final Instant FLOOR = Instant.parse("1900-01-01T00:00:00Z");
    private static final Instant CEIL = Instant.parse("9999-01-01T00:00:00Z");
    private static final UUID FIRST = new UUID(0L, 0L);

    /** How a member's {@code current} node is changed. */
    enum Mode {
        /** Start blank and add the sessions on or after the new date. */
        REBUILD,
        /** The date moved earlier: add the sessions between the two dates. */
        ADD,
        /** The date moved later: take the sessions between the two dates out. */
        SUBTRACT,
        /** From no reset: copy the all-time counters and take the sessions before the date off. */
        SUBTRACT_FROM_ALL_TIME
    }

    private record Claim(Long groupId, long token, Instant appliedAt, Instant targetAt, boolean clearing, boolean rebuild, UUID cursor) {
    }

    private record Plan(Mode mode, Instant from, Instant to, long sessions) {
    }

    /** The run's token was replaced (a new request) or the reset finished elsewhere: this run stops, nothing is recorded. */
    static class StaleRunException extends RuntimeException {
        StaleRunException() {
            super("The leaderboard reset run is no longer current");
        }
    }

    private final GroupStatsResetRepository resetRepository;
    private final GroupMemberStatsRepository memberRepository;
    private final SessionStatsJobRepository jobRepository;
    private final SessionRepository sessionRepository;
    private final GroupSessionSettingsRepository settingsRepository;
    private final SessionGames sessionGames;
    private final RecordReaders readers;
    private final SportService sportService;
    private final GroupService groupService;
    private final GroupMemberNumberService memberNumbers;
    private final StatBoardRunRepository boardRunRepository;
    private final SessionStatsWriter boardWriter;
    private final LeaderboardRanker ranker;
    private final TransactionTemplate transaction;

    private java.time.Clock clock = java.time.Clock.systemUTC();

    public GroupStatsResetRecount(GroupStatsResetRepository resetRepository, GroupMemberStatsRepository memberRepository,
                                  SessionStatsJobRepository jobRepository, SessionRepository sessionRepository,
                                  GroupSessionSettingsRepository settingsRepository, SessionGames sessionGames, RecordReaders readers,
                                  SportService sportService, GroupService groupService, GroupMemberNumberService memberNumbers,
                                  StatBoardRunRepository boardRunRepository, SessionStatsWriter boardWriter,
                                  LeaderboardRanker ranker,
                                  PlatformTransactionManager transactionManager) {
        this.resetRepository = resetRepository;
        this.memberRepository = memberRepository;
        this.jobRepository = jobRepository;
        this.sessionRepository = sessionRepository;
        this.settingsRepository = settingsRepository;
        this.sessionGames = sessionGames;
        this.readers = readers;
        this.sportService = sportService;
        this.groupService = groupService;
        this.memberNumbers = memberNumbers;
        this.boardRunRepository = boardRunRepository;
        this.boardWriter = boardWriter;
        this.ranker = ranker;
        this.transaction = new TransactionTemplate(transactionManager);
        // every step is its own transaction, also when the recount is started from inside another one's after-commit callback
        this.transaction.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Replaceable in tests; not a constructor dependency. */
    void setClock(java.time.Clock clock) {
        this.clock = clock;
    }

    /**
     * Runs the recount of one group if it is due and nobody else holds its lease.
     *
     * @return {@code true} when the reset finished ({@code READY})
     */
    public boolean run(Long groupId) {
        Claim claim = transaction.execute(status -> claim(groupId));
        if (claim == null) {
            return false;
        }
        try {
            recount(claim);
            return true;
        } catch (StaleRunException e) {
            log.info("Leaderboard reset of group {} stopped: {}", groupId, e.getMessage());
            return false;
        } catch (RuntimeException e) {
            log.warn("Leaderboard reset of group {} failed", groupId, e);
            fail(claim, e);
            return false;
        }
    }

    // ---- the run ------------------------------------------------------------------------------------------------------

    private Claim claim(Long groupId) {
        Instant now = clock.instant();
        GroupStatsReset row = resetRepository.findForUpdate(groupId).orElse(null);
        if (row == null || row.getState() == GroupStatsReset.State.READY
                || row.getNextAttemptAt() == null || row.getNextAttemptAt().isAfter(now)) {
            return null;
        }
        row.setNextAttemptAt(now.plus(LEASE));
        row.setUpdatedAt(now);
        resetRepository.save(row);
        return new Claim(groupId, row.getToken(), row.getAppliedAt(), row.getTargetAt(), row.isClearing(), row.isRebuild(), row.getCursorUser());
    }

    private void recount(Claim claim) {
        Long groupId = claim.groupId();
        Long sportId = groupService.getGroupSportId(groupId);
        if (sportId == null) {
            throw new IllegalStateException("The group has no sport");
        }
        long expected = -1;
        if (claim.clearing()) {
            transaction.executeWithoutResult(status -> {
                lockRun(claim);
                memberRepository.clearCurrent(groupId, sportId);
            });
        } else {
            Plan plan = plan(claim);
            expected = plan.sessions();
            Map<UUID, GroupStatsDoc> contribution = contributions(groupId, sportId, plan);
            UUID[] cursor = {claim.cursor() == null ? FIRST : claim.cursor()};
            boolean more = true;
            while (more) {
                more = Boolean.TRUE.equals(transaction.execute(status -> batch(claim, sportId, plan.mode(), contribution, cursor)));
            }
            long now = jobRepository.countGroupCountedSessions(groupId, plan.from(), plan.to());
            if (now != expected) {
                throw new SessionsChangedException(expected, now);
            }
        }
        finish(claim, sportId);
    }

    /** The counted sessions of the range changed while the recount ran: the stamped rows cannot be trusted, so the next run rebuilds. */
    static class SessionsChangedException extends RuntimeException {
        SessionsChangedException(long expected, long now) {
            super("The group's counted sessions changed during the recount (" + expected + " then " + now + ")");
        }
    }

    /** Picks the cheaper side (see the class comment) by counting the sessions each would read. */
    private Plan plan(Claim claim) {
        Long groupId = claim.groupId();
        Instant target = claim.targetAt();
        Instant old = claim.appliedAt();
        long rebuild = jobRepository.countGroupCountedSessions(groupId, target, CEIL);
        Plan rebuildPlan = new Plan(Mode.REBUILD, target, CEIL, rebuild);
        if (claim.rebuild()) {
            return rebuildPlan;
        }
        Plan delta;
        if (old == null) {
            delta = new Plan(Mode.SUBTRACT_FROM_ALL_TIME, FLOOR, target, jobRepository.countGroupCountedSessions(groupId, FLOOR, target));
        } else if (target.isAfter(old)) {
            delta = new Plan(Mode.SUBTRACT, old, target, jobRepository.countGroupCountedSessions(groupId, old, target));
        } else {
            delta = new Plan(Mode.ADD, target, old, jobRepository.countGroupCountedSessions(groupId, target, old));
        }
        return delta.sessions() < rebuild ? delta : rebuildPlan;
    }

    /** One batch: the next member rows after the cursor, in one transaction with the reset row's lock. Returns whether there may be more. */
    private boolean batch(Claim claim, Long sportId, Mode mode, Map<UUID, GroupStatsDoc> contribution, UUID[] cursor) {
        lockRun(claim);
        List<GroupMemberStats> rows = memberRepository.lockBatchAfter(claim.groupId(), sportId, cursor[0], PageRequest.of(0, BATCH));
        if (rows.isEmpty()) {
            return false;
        }
        for (GroupMemberStats row : rows) {
            if (!Long.valueOf(claim.token()).equals(row.getResetToken())) {
                GroupStatsDoc moved = moved(row, mode, contribution.get(row.getUserId()));
                if (moved != null) {
                    row.setCurrentStats(moved.encodeStats());
                    row.setResetToken(claim.token());
                    memberRepository.save(row);
                }
            }
            cursor[0] = row.getUserId();
        }
        GroupStatsReset reset = resetRepository.findForUpdate(claim.groupId()).orElseThrow();
        reset.setCursorUser(cursor[0]);
        resetRepository.save(reset);
        return rows.size() == BATCH;
    }

    /** The member's new {@code current} document, or {@code null} when this mode changes nothing for them. */
    private static GroupStatsDoc moved(GroupMemberStats row, Mode mode, GroupStatsDoc contribution) {
        switch (mode) {
            case REBUILD -> {
                GroupStatsDoc doc = GroupStatsDoc.blank();
                if (contribution != null) {
                    doc.addCountersOf(contribution);
                }
                return doc;
            }
            case ADD -> {
                if (contribution == null) {
                    return null;
                }
                GroupStatsDoc doc = GroupStatsDoc.readCounters(new MemberStatsView(row.getUserId(), row.getCurrentStats(), null));
                doc.addCountersOf(contribution);
                return doc;
            }
            case SUBTRACT -> {
                if (contribution == null) {
                    return null;
                }
                GroupStatsDoc doc = GroupStatsDoc.readCounters(new MemberStatsView(row.getUserId(), row.getCurrentStats(), null));
                doc.subtractCountersOf(contribution);
                return doc;
            }
            default -> {
                GroupStatsDoc doc = GroupStatsDoc.readCounters(new MemberStatsView(row.getUserId(), row.getStats(), null));
                if (contribution != null) {
                    doc.subtractCountersOf(contribution);
                }
                return doc;
            }
        }
    }

    /** Checks the run is still the current one and extends its lease; must run in a transaction. */
    private void lockRun(Claim claim) {
        GroupStatsReset row = resetRepository.findForUpdate(claim.groupId()).orElseThrow(StaleRunException::new);
        if (row.getToken() != claim.token() || row.getState() == GroupStatsReset.State.READY) {
            throw new StaleRunException();
        }
        row.setNextAttemptAt(clock.instant().plus(LEASE));
        resetRepository.save(row);
    }

    private void finish(Claim claim, Long sportId) {
        transaction.executeWithoutResult(status -> {
            lockRun(claim);
            Instant now = clock.instant();
            GroupStatsReset row = resetRepository.findForUpdate(claim.groupId()).orElseThrow();
            row.setAppliedAt(claim.clearing() ? null : claim.targetAt());
            row.setTargetAt(null);
            row.setClearing(false);
            row.setRebuild(false);
            row.setState(GroupStatsReset.State.READY);
            row.setAttempts(0);
            row.setNextAttemptAt(null);
            row.setCursorUser(null);
            row.setLastError(null);
            row.setUpdatedAt(now);
            resetRepository.save(row);
            // the board is marked dirty here and rebuilt right after this transaction (see below); the request never builds it
            try {
                boardWriter.ensureBoardRun(sportId, "GROUP", claim.groupId(), null);
            } catch (org.springframework.dao.DataIntegrityViolationException e) {
                log.info("Board run row race absorbed: GROUP {}", claim.groupId());
            }
            boardRunRepository.markDirty(sportId, "GROUP", claim.groupId(), now);
        });
        // the board is rebuilt from the new numbers right away, as the last step of the recount, on this thread: it neither waits for a user's
        // refresh nor for the nightly job (the ranking worker's retry pass takes only failed boards, so a nudge would not have built it)
        try {
            ranker.buildGroupBoard(sportId, claim.groupId());
        } catch (RuntimeException e) {
            log.warn("Could not rebuild the leaderboard of group {} after its reset; the nightly job builds it", claim.groupId(), e);
        }
        log.info("Leaderboard reset of group {} finished: reset date {}", claim.groupId(), claim.clearing() ? "cleared" : claim.targetAt());
    }

    private void fail(Claim claim, RuntimeException cause) {
        try {
            transaction.executeWithoutResult(status -> {
                GroupStatsReset row = resetRepository.findForUpdate(claim.groupId()).orElse(null);
                if (row == null || row.getToken() != claim.token() || row.getState() == GroupStatsReset.State.READY) {
                    return;
                }
                Instant now = clock.instant();
                int attempts = row.getAttempts() + 1;
                boolean exhausted = attempts >= MAX_ATTEMPTS;
                row.setAttempts(attempts);
                row.setState(exhausted ? GroupStatsReset.State.FAILED : GroupStatsReset.State.PENDING);
                row.setNextAttemptAt(now.plus(exhausted ? FAILED_WAIT : Duration.ofMinutes(BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)])));
                String message = cause.getClass().getSimpleName() + ": " + cause.getMessage();
                row.setLastError(message.substring(0, Math.min(message.length(), 500)));
                if (cause instanceof SessionsChangedException) {
                    // the rows already stamped belong to a different set of sessions: start over with a new token, rebuilding
                    row.setToken(row.getToken() + 1);
                    row.setRebuild(true);
                    row.setCursorUser(null);
                }
                row.setUpdatedAt(now);
                resetRepository.save(row);
            });
        } catch (RuntimeException recordingFailed) {
            log.error("Could not record the failure of the leaderboard reset of group {}; its lease runs out and it is retried",
                    claim.groupId(), recordingFailed);
        }
    }

    // ---- the contribution of the range ----------------------------------------------------------------------------------

    /**
     * What the sessions of the range add to a blank row, per member: the same games the engine counted, through the group's stat list and its
     * grouping, with the {@code sessions} stat. No history pointers and no head-to-head (neither is part of {@code current}).
     */
    private Map<UUID, GroupStatsDoc> contributions(Long groupId, Long sportId, Plan plan) {
        Map<UUID, GroupStatsDoc> out = new TreeMap<>(Comparator.comparing(UUID::toString));
        if (plan.sessions() == 0) {
            return out;
        }
        Map<String, Object> schema = sportService.getResultSchema(sportId);
        RecordTypeReader reader = schema == null ? null : readers.forSchema(schema).orElse(null);
        if (reader == null) {
            throw new IllegalStateException("The group's sport has no result reader");
        }
        StatisticsSchema stats = StatisticsSchema.of(schema);
        GroupSessionSettings settings = settingsRepository.findById(groupId).orElse(null);
        StatisticsSchema view = stats.forGroup(settings == null ? null : settings.getStatsConfig());
        for (Long sessionId : jobRepository.findGroupCountedSessionIds(groupId, plan.from(), plan.to())) {
            Session session = sessionRepository.findById(sessionId).orElse(null);
            SessionStatsJob job = jobRepository.findById(sessionId).orElse(null);
            if (session == null || job == null || job.getResult() == null) {
                continue;
            }
            Map<String, Object> result = job.getResult();
            if (result.get("g") instanceof Number g && g.longValue() == 0L) {
                continue;        // counted while the group's switch was off: the group's rows never received it
            }
            Set<Long> recordIds = new HashSet<>();
            if (result.get("counted") instanceof List<?> counted) {
                counted.forEach(entry -> recordIds.add(Long.parseLong(String.valueOf(entry).substring(String.valueOf(entry).indexOf('-') + 1))));
            }
            SessionGames.Read read = sessionGames.readCounted(session, schema, reader, recordIds);
            Set<UUID> gamePlayers = new TreeSet<>(Comparator.comparing(UUID::toString));
            read.games().forEach(game -> gamePlayers.addAll(game.facts().players()));
            Set<UUID> sessionPlayers = sessionPlayersOf(result, view, read.joined(), gamePlayers);
            Set<UUID> users = new TreeSet<>(Comparator.comparing(UUID::toString));
            users.addAll(gamePlayers);
            users.addAll(sessionPlayers);
            Map<UUID, Integer> numbers = users.isEmpty() || stats.groupBy().isEmpty() ? Map.of() : memberNumbers.getMemberNumbers(groupId, users);
            for (SessionGames.Game game : read.games()) {
                for (var participant : game.facts().participants()) {
                    List<UUID> team = game.facts().teams().get(participant.team());
                    Map<String, List<String>> groups = GameCounting.groupKeys(stats, participant.userId(), team);
                    GroupStatsDoc doc = out.computeIfAbsent(participant.userId(), id -> GroupStatsDoc.blank());
                    doc.counters().add(participant.outcome(), participant.metrics(), view.collected());
                    GameCounting.addToGroups(GameCounting.memberKeys(groups, numbers), doc::group, participant, view);
                }
            }
            for (UUID player : sessionPlayers) {
                out.computeIfAbsent(player, id -> GroupStatsDoc.blank()).counters().addSession(view.collected());
            }
        }
        return out;
    }

    /** Who got the {@code sessions} +1 in the group's rows: the job's own list when it has one, else the group's rule over joined and game players. */
    private static Set<UUID> sessionPlayersOf(Map<String, Object> result, StatisticsSchema view, Set<UUID> joined, Set<UUID> gamePlayers) {
        Set<UUID> players = new TreeSet<>(Comparator.comparing(UUID::toString));
        if (result.containsKey("g")) {
            if (result.get("p") instanceof List<?> list) {
                list.forEach(value -> players.add(UUID.fromString(String.valueOf(value))));
            }
            return players;
        }
        // counted before SESSION-105: the job kept only how many were counted, so the rule is applied again to who is known now
        int counted = result.get("sessions") instanceof Number n ? n.intValue() : 0;
        if (counted > 0 && view.collectsSessions()) {
            players.addAll(GameCounting.sessionPlayers(view.sessionsRule(), joined, gamePlayers));
        }
        return players;
    }
}
