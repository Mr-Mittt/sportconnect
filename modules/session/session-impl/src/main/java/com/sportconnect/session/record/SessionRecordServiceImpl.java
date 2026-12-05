package com.sportconnect.session.record;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.RankingStatus;
import com.sportconnect.session.api.dto.RecordAddOperation;
import com.sportconnect.session.api.dto.RecordChangeSetRequest;
import com.sportconnect.session.api.dto.RecordChangeSetResponse;
import com.sportconnect.session.api.dto.RecordOperationResult;
import com.sportconnect.session.api.dto.RecordOperationStatus;
import com.sportconnect.session.api.dto.RecordRankingDto;
import com.sportconnect.session.api.dto.RecordRankingRequest;
import com.sportconnect.session.api.dto.RecordUpdateOperation;
import com.sportconnect.session.api.dto.SessionRecordDto;
import com.sportconnect.session.api.dto.SessionRecordPlayerDto;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.event.SessionRecordVerificationRequestedEvent;
import com.sportconnect.session.api.event.SessionRecordsChangedEvent;
import com.sportconnect.session.api.service.SessionRecordService;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.service.SessionOutboxWriter;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.service.CommentService;
import com.sportconnect.sport.api.service.SportService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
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
 * SESSION-50: stores and serves a session's result records. See {@link SessionRecordService} for the
 * contract and {@code modules/session/docs/SESSION_RECORDS_DESIGN.md} for the design.
 *
 * <p>Concurrency: every write touches single rows. An add is a plain insert (the database identity
 * hands out distinct ids, so concurrent adds never contend). An update or delete locks only the rows
 * it changes, in id order. A request that finds its target already changed never fails: an update of
 * a deleted record stores it again under a new id, a delete of a missing record does nothing.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SessionRecordServiceImpl implements SessionRecordService {

    /** Most operations (adds + updates + deletes) in one change set. */
    static final int MAX_OPERATIONS = 50;
    static final int DEFAULT_MAX_RECORDS = 100;
    static final int CEILING_MAX_RECORDS = 500;
    /** Most bytes of one record's serialized {@code data}: the same 4 KB cap as sport profile and session attributes. */
    static final int MAX_RECORD_BYTES = 4096;
    /** Most users one record may name. */
    static final int MAX_PLAYERS = 50;
    /** Deepest nesting allowed in a record's {@code data} (the object itself is level 1). */
    static final int MAX_DEPTH = 10;
    /** How long after the session's end its records can still be added, changed or deleted. */
    static final Duration EDIT_WINDOW = Duration.ofHours(24);

    private final SessionRepository sessionRepository;
    private final SessionRecordRepository recordRepository;
    private final SessionParticipantRepository participantRepository;
    private final SessionRecordGate gate;
    private final GroupService groupService;
    private final SportService sportService;
    private final ObjectMapper objectMapper;
    private final CommentService commentService;
    private final UserService userService;
    private final SessionOutboxWriter sessionOutboxWriter;
    private final SessionRecordVerificationRepository verificationRepository;
    private final RecordReaders readers;
    private final RecordRankingSupport rankingSupport;
    private final SessionPlayerEligibility eligibility;

    /** Replaceable in tests; not a constructor dependency. */
    private Clock clock = Clock.systemUTC();

    /** A record about to be inserted, with the result waiting for its new id. */
    private record Pending(RecordOperationResult result, SessionRecord record) {
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(readOnly = true)
    public List<SessionRecordDto> getRankedRecords(Long sessionId, UUID callerId) {
        requireAccess(sessionId, callerId);
        return toDtos(recordRepository.findBySessionIdAndRankingStatusInOrderByIdAsc(sessionId,
                List.of(RankingStatus.PREPARED, RankingStatus.PROPOSED, RankingStatus.VERIFIED)));
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(readOnly = true)
    public List<SessionRecordDto> getNormalRecords(Long sessionId, UUID callerId) {
        requireAccess(sessionId, callerId);
        return toDtos(recordRepository.findBySessionIdAndRankingStatusInOrderByIdAsc(sessionId,
                List.of(RankingStatus.NORMAL)));
    }

    /**
     * {@inheritDoc}
     *
     * <p>Four batched reads at most: the joined ids, the group's member ids, which of those are active, and their names.
     */
    @Override
    @Transactional(readOnly = true)
    public List<SessionRecordPlayerDto> getRecordPlayers(Long sessionId, UUID callerId) {
        Session session = requireAccess(sessionId, callerId);
        List<UUID> joined = participantRepository.findUserIdsBySessionIdAndStatus(sessionId, ParticipantStatus.JOINED);
        Set<UUID> all = new LinkedHashSet<>(joined);
        if (session.getGroupId() != null) {
            all.addAll(groupService.getMemberUserIds(session.getGroupId()));
        }
        if (all.isEmpty()) {
            return List.of();
        }
        Set<UUID> joinedIds = new HashSet<>(joined);
        List<UUID> others = all.stream().filter(id -> !joinedIds.contains(id)).toList();
        Set<UUID> activeOthers = others.isEmpty() ? Set.of() : userService.getActiveUserIds(others);
        Map<UUID, UserSummaryResponse> users = userService.getUserSummariesByIds(new ArrayList<>(all));
        return all.stream()
                .filter(users::containsKey)
                .map(id -> SessionRecordPlayerDto.builder()
                        .userId(id)
                        .fullName(users.get(id).getFullName())
                        .avatarUrl(users.get(id).getAvatarUrl())
                        .joined(joinedIds.contains(id))
                        .selectable(joinedIds.contains(id) || activeOthers.contains(id))
                        .build())
                .toList();
    }

    /**
     * {@inheritDoc}
     *
     * <p>Order of work: gate and status/window checks first, then the request shape (a malformed request
     * is refused whole), then each record's own checks (a bad record becomes a {@code REJECTED} result and
     * the rest go on), the row locks, the in-memory plan, the limit (only the new records that still fit
     * are stored) and finally the writes. A runtime exception anywhere rolls the whole change set back.
     *
     * <p>SESSION-88: the status rules (a normal game in a {@code SCHEDULED} session, a ranked add by a caller who has not
     * joined or for a sport whose statistics are off, a ranked game changed by someone not named in it) are per-operation
     * rejections, decided with the stored records locked.
     */
    @Override
    @Transactional
    public RecordChangeSetResponse applyChanges(Long sessionId, UUID callerId, RecordChangeSetRequest request) {
        Session session = requireAccess(sessionId, callerId);
        Instant now = clock.instant();
        requireLoggable(session, now);
        Map<String, Object> schema = requireSchema(session.getSportId());
        int maxRecords = maxRecordsOf(schema);
        Optional<RecordTypeReader> reader = readers.forSchema(schema);
        boolean scheduled = session.getStatus() == SessionStatus.SCHEDULED;

        List<RecordAddOperation> adds = orEmpty(request == null ? null : request.getAdd());
        List<RecordUpdateOperation> updates = orEmpty(request == null ? null : request.getUpdate());
        List<Long> deletes = orEmpty(request == null ? null : request.getDelete());
        if (adds.size() + updates.size() + deletes.size() > MAX_OPERATIONS) {
            throw invalid("A change set may have at most " + MAX_OPERATIONS + " operations");
        }

        // A malformed request (a missing or repeated ref or id) is refused whole: it is a client bug,
        // not a bad record.
        Set<UUID> clientRefs = new HashSet<>();
        for (RecordAddOperation add : adds) {
            if (add == null || add.getClientRef() == null || !clientRefs.add(add.getClientRef())) {
                throw invalid("Every added record needs its own clientRef");
            }
        }
        Set<Long> updateIds = new HashSet<>();
        for (RecordUpdateOperation update : updates) {
            if (update == null || update.getId() == null || !updateIds.add(update.getId())) {
                throw invalid("Every updated record needs its own id");
            }
        }
        Set<Long> deleteIds = new LinkedHashSet<>();
        for (Long id : deletes) {
            if (id == null) {
                throw invalid("A deleted record needs an id");
            }
            deleteIds.add(id);
        }

        // One bad record is refused alone; the valid ones are still applied. Shape first, then one
        // query for the players of the records that passed.
        List<Rejection> addRejections = new ArrayList<>();
        List<Rejection> updateRejections = new ArrayList<>();
        Set<UUID> named = new LinkedHashSet<>();
        for (RecordAddOperation add : adds) {
            Rejection rejection = checkRecord(add.getPlayerIds(), add.getData());
            addRejections.add(rejection);
            if (rejection == null) {
                named.addAll(add.getPlayerIds());
            }
        }
        for (RecordUpdateOperation update : updates) {
            Rejection rejection = checkRecord(update.getPlayerIds(), update.getData());
            updateRejections.add(rejection);
            if (rejection == null) {
                named.addAll(update.getPlayerIds());
            }
        }
        boolean anyRankedAdd = adds.stream().anyMatch(add -> Boolean.TRUE.equals(add.getIsRanked()));
        if (anyRankedAdd) {
            named.add(callerId);   // the same query tells whether the caller may prepare a ranked game
        }
        Set<UUID> joined = joinedAmong(sessionId, named);
        // SESSION-94: a group session's game may also name a member who has not joined.
        Set<UUID> eligible = eligibility.mayBeNamed(session, named, joined);
        Rejection notEligible = session.getGroupId() == null ? NOT_JOINED : NOT_MEMBER;
        for (int i = 0; i < adds.size(); i++) {
            if (addRejections.get(i) == null && !eligible.containsAll(adds.get(i).getPlayerIds())) {
                addRejections.set(i, notEligible);
            }
        }
        for (int i = 0; i < updates.size(); i++) {
            if (updateRejections.get(i) == null && !eligible.containsAll(updates.get(i).getPlayerIds())) {
                updateRejections.set(i, notEligible);
            }
        }
        // SESSION-88: the status rules of an add.
        boolean rankingAvailable = anyRankedAdd && rankingAvailable(session.getSportId(), schema);
        for (int i = 0; i < adds.size(); i++) {
            if (addRejections.get(i) != null) {
                continue;
            }
            RecordAddOperation add = adds.get(i);
            boolean ranked = Boolean.TRUE.equals(add.getIsRanked());
            if (!RecordStatusRules.mayLog(session.getStatus(), ranked)) {
                addRejections.set(i, NORMAL_NOT_ALLOWED);
            } else if (ranked) {
                if (!joined.contains(callerId)) {
                    addRejections.set(i, PROPOSER_NOT_JOINED);
                } else if (!rankingAvailable) {
                    addRejections.set(i, RANKING_NOT_AVAILABLE);
                } else {
                    RecordFacts facts = reader.orElseThrow().read(schema, add.getData());
                    if (!facts.valid()) {
                        addRejections.set(i, INVALID);   // a ranked game has to read as a game: its players are asked to confirm it
                    } else if (hasUnequalSides(facts)) {
                        addRejections.set(i, UNEQUAL_SIDES);
                    }
                }
            }
        }

        Set<Long> lockIds = new HashSet<>(deleteIds);
        for (int i = 0; i < updates.size(); i++) {
            if (updateRejections.get(i) == null) {
                lockIds.add(updates.get(i).getId());
            }
        }
        Map<Long, SessionRecord> existing = lockIds.isEmpty() ? Map.of()
                : recordRepository.findForUpdate(sessionId, lockIds).stream()
                        .collect(Collectors.toMap(SessionRecord::getId, Function.identity()));
        Map<UUID, SessionRecord> replays = clientRefs.isEmpty() ? Map.of()
                : recordRepository.findBySessionIdAndClientRequestIdIn(sessionId, clientRefs).stream()
                        .collect(Collectors.toMap(SessionRecord::getClientRequestId, Function.identity()));

        // SESSION-88: with the stored records locked, the status rules of an update and a delete. A normal game cannot be
        // logged in a SCHEDULED session (an update of one, or the restore of a deleted one, is logging); a ranked game is
        // changed or deleted only by a player named in it.
        for (int i = 0; i < updates.size(); i++) {
            if (updateRejections.get(i) != null) {
                continue;
            }
            SessionRecord row = existing.get(updates.get(i).getId());
            if (row == null || row.getRankingStatus() == RankingStatus.NORMAL) {
                if (scheduled) {
                    updateRejections.set(i, NORMAL_NOT_ALLOWED);
                }
            } else if (!RecordStatusRules.mayChangeRanked(namedPlayers(schema, reader, row), callerId)) {
                updateRejections.set(i, RANKED_PLAYERS_ONLY);
            } else if (reader.isPresent() && hasUnequalSides(reader.get().read(schema, updates.get(i).getData()))) {
                updateRejections.set(i, UNEQUAL_SIDES);   // a ranked game cannot be edited into sides of different size
            }
        }
        Map<Long, Rejection> deleteRejections = new HashMap<>();
        for (Long id : deleteIds) {
            SessionRecord row = existing.get(id);
            if (row != null && row.getRankingStatus() != RankingStatus.NORMAL
                    && !RecordStatusRules.mayChangeRanked(namedPlayers(schema, reader, row), callerId)) {
                deleteRejections.put(id, RANKED_PLAYERS_ONLY);
            }
        }

        List<RecordOperationResult> results = new ArrayList<>();
        List<Pending> pending = new ArrayList<>();
        List<SessionRecord> toDelete = new ArrayList<>();
        // SESSION-72: ranked records whose content this change set changed: their players are asked to confirm again.
        List<SessionRecord> reproposed = new ArrayList<>();

        for (int i = 0; i < adds.size(); i++) {
            RecordAddOperation add = adds.get(i);
            if (addRejections.get(i) != null) {
                results.add(rejected(add.getClientRef(), null, addRejections.get(i)));
                continue;
            }
            SessionRecord replay = replays.get(add.getClientRef());
            if (replay != null) {
                results.add(result(add.getClientRef(), null, replay.getId(), RecordOperationStatus.UNCHANGED));
                continue;
            }
            RecordOperationResult result = result(add.getClientRef(), null, null, RecordOperationStatus.CREATED);
            results.add(result);
            pending.add(new Pending(result,
                    newRecord(sessionId, add.getClientRef(), add.getData(), callerId, now,
                            Boolean.TRUE.equals(add.getIsRanked()))));
        }
        for (int i = 0; i < updates.size(); i++) {
            RecordUpdateOperation update = updates.get(i);
            if (updateRejections.get(i) != null) {
                results.add(rejected(null, update.getId(), updateRejections.get(i)));
                continue;
            }
            if (deleteIds.contains(update.getId())) {
                // Delete wins within one change set; the delete below reports DELETED.
                results.add(result(null, update.getId(), null, RecordOperationStatus.UNCHANGED));
                continue;
            }
            SessionRecord row = existing.get(update.getId());
            if (row == null) {
                RecordOperationResult result = result(null, update.getId(), null, RecordOperationStatus.RESTORED);
                results.add(result);
                pending.add(new Pending(result,
                        newRecord(sessionId, UUID.randomUUID(), update.getData(), callerId, now, false)));
                continue;
            }
            Map<String, Object> newData = new LinkedHashMap<>(update.getData());
            boolean contentChanged = !newData.equals(row.getData());
            row.setData(newData);
            row.setUpdatedBy(callerId);
            row.setUpdatedAt(now);
            if (contentChanged) {
                // SESSION-72: confirmations are tied to the revision they confirmed, so this makes them stale.
                row.setRevision(row.getRevision() + 1);
                // SESSION-88: a ranked game waits again, where it started (PREPARED when it was logged ranked, PROPOSED when it
                // was a normal game that was proposed).
                row.setRankingStatus(RecordStatusRules.afterContentChange(row.getRankingStatus(), row.isRanked()));
                if (row.getRankingStatus() != RankingStatus.NORMAL) {
                    reproposed.add(row);
                }
            }
            results.add(result(null, update.getId(), row.getId(), RecordOperationStatus.UPDATED));
        }
        for (Long id : deleteIds) {
            SessionRecord row = existing.get(id);
            if (row == null) {
                results.add(result(null, id, null, RecordOperationStatus.UNCHANGED));
                continue;
            }
            if (deleteRejections.containsKey(id)) {
                results.add(rejected(null, id, deleteRejections.get(id)));
                continue;
            }
            toDelete.add(row);
            results.add(result(null, id, null, RecordOperationStatus.DELETED));
        }

        // The sport's maxRecords counts the stored records: only as many new records as still fit are
        // stored (in request order, adds before restores); the rest are refused one by one.
        if (!pending.isEmpty()) {
            long room = maxRecords - (recordRepository.countBySessionId(sessionId) - toDelete.size());
            if (pending.size() > room) {
                int keep = (int) Math.max(0, room);
                Rejection full = new Rejection("SESSION_RECORD_LIMIT_REACHED", Map.of("maxRecords", maxRecords));
                for (Pending p : pending.subList(keep, pending.size())) {
                    markRejected(p.result(), full);
                }
                pending = new ArrayList<>(pending.subList(0, keep));
            }
        }

        recordRepository.deleteAll(toDelete);
        List<SessionRecord> saved = recordRepository.saveAll(pending.stream().map(Pending::record).toList());
        for (int i = 0; i < pending.size(); i++) {
            Pending p = pending.get(i);
            SessionRecord record = saved.get(i);
            p.result().setId(record.getId());
        }

        // SESSION-GL-63: one system comment and one notification event per change set, when at least one operation was
        // saved, in this same transaction (a rollback takes both back).
        boolean changedAny = results.stream().anyMatch(r -> r.getStatus() != RecordOperationStatus.REJECTED
                && r.getStatus() != RecordOperationStatus.UNCHANGED);
        if (changedAny) {
            announceChange(session, callerId);
        }
        if (reader.isPresent()) {
            // SESSION-88: a game logged ranked is PREPARED: its preparer, if they play in it, has confirmed it by preparing it,
            // and every other active player named in it is asked to confirm.
            for (SessionRecord record : saved) {
                if (record.isRanked()) {
                    RecordFacts facts = reader.get().read(schema, record.getData());
                    if (facts.players().contains(callerId)) {
                        saveConfirmation(record, callerId, now);
                    }
                    notifyPlayers(session, record, callerId, facts);
                    log.info("Record {} of session {} prepared as a ranked game by {}", record.getId(), sessionId, callerId);
                }
            }
            for (SessionRecord row : reproposed) {
                notifyPlayers(session, row, callerId, reader.get().read(schema, row.getData()));
            }
        }

        long refused = results.stream().filter(r -> r.getStatus() == RecordOperationStatus.REJECTED).count();
        log.info("Session {} records changed by {}: {} adds, {} updates, {} deletes, {} rejected",
                sessionId, callerId, adds.size(), updates.size(), deleteIds.size(), refused);
        return RecordChangeSetResponse.builder()
                .results(results)
                .records(toDtos(recordRepository.findBySessionIdOrderByIdAsc(sessionId)))
                .build();
    }

    /**
     * SESSION-GL-63: tells the session's people that the results changed: a {@code SESSION_RECORDS_UPDATED} system
     * comment in the thread (authored by the session's creator like every session system entry, naming the actor, the
     * name baked in at write time) and a {@code session.record.changed} outbox event for the notification fan-out.
     * Deliberately does not emit {@code session.comment.created}: the event below is the notification, a comment ping
     * on top would notify everyone twice for one change (the SESSION-21 decision).
     */
    private void announceChange(Session session, UUID actorId) {
        UserSummaryResponse actor = userService.getUserSummariesByIds(List.of(actorId)).get(actorId);
        String name = actor != null ? actor.getFullName() : "A participant";
        commentService.createSystemSessionComment(session.getPostId(), session.getCreatedBy(),
                name + " has updated the result", SystemCode.SESSION_RECORDS_UPDATED, Map.of("name", name));
        sessionOutboxWriter.record("session.record.changed", SessionRecordsChangedEvent.builder()
                .sessionId(session.getId())
                .actorId(actorId)
                .build());
    }

    /** Availability (404 {@code SESSION_NOT_FOUND}) before visibility (403 {@code SESSION_RECORD_NOT_ALLOWED}). */
    private Session requireAccess(Long sessionId, UUID callerId) {
        Session session = sessionRepository.findById(sessionId).orElse(null);
        return gate.require(session, callerId,
                "SESSION_NOT_FOUND", "Session not found",
                "SESSION_RECORD_NOT_ALLOWED", "You don't have access to this session's results");
    }

    /**
     * Status {@code SCHEDULED}, {@code ONGOING} or {@code COMPLETED} (SESSION-72: a game can be set up before the session
     * starts; {@code PREPARING} and {@code CANCELLED} stay closed) and no later than 24 hours after {@code scheduledEndAt}.
     */
    private void requireLoggable(Session session, Instant now) {
        SessionStatus status = session.getStatus();
        if ((status != SessionStatus.SCHEDULED && status != SessionStatus.ONGOING && status != SessionStatus.COMPLETED)
                || session.getScheduledEndAt() == null) {
            throw new ConflictException("SESSION_RECORD_NOT_LOGGABLE",
                    "Results can only be recorded in a scheduled, ongoing or completed session", null);
        }
        if (now.isAfter(session.getScheduledEndAt().plus(EDIT_WINDOW))) {
            throw new ConflictException("SESSION_RECORD_WINDOW_CLOSED",
                    "Results can no longer be changed 24 hours after the session ended", null);
        }
    }

    /**
     * The sport's result schema; a sport without one (or an inactive one) has no result logging.
     *
     * @throws ConflictException {@code SESSION_RECORD_NOT_LOGGABLE}
     */
    private Map<String, Object> requireSchema(Long sportId) {
        Map<String, Object> schema = optionalSchema(sportId);
        if (schema == null) {
            throw new ConflictException("SESSION_RECORD_NOT_LOGGABLE",
                    "Results cannot be recorded for this sport", null);
        }
        return schema;
    }

    /** The sport's result schema, or {@code null} when it has none (reads still work, they just cannot be ranked). */
    private Map<String, Object> optionalSchema(Long sportId) {
        try {
            return sportService.getResultSchema(sportId);
        } catch (ResourceNotFoundException e) {
            return null;
        }
    }

    /** The schema's {@code maxRecords} (records one session may hold): default 100 if absent, clamped to 500. */
    private static int maxRecordsOf(Map<String, Object> schema) {
        return clampedInt(schema.get("maxRecords"), DEFAULT_MAX_RECORDS, CEILING_MAX_RECORDS);
    }

    private static int clampedInt(Object value, int defaultValue, int ceiling) {
        if (!(value instanceof Number number) || number.intValue() < 1) {
            return defaultValue;
        }
        return Math.min(number.intValue(), ceiling);
    }

    /** Player ids (checked, not stored): non-empty, distinct, at most {@value #MAX_PLAYERS}. Data: an object, shallow enough and small enough. */
    private Rejection checkRecord(List<UUID> players, Map<String, Object> data) {
        if (players == null || players.isEmpty() || players.size() > MAX_PLAYERS
                || players.stream().anyMatch(java.util.Objects::isNull) || new HashSet<>(players).size() != players.size()) {
            return INVALID;
        }
        if (data == null || tooDeep(data, 1)) {
            return INVALID;
        }
        int bytes;
        try {
            bytes = objectMapper.writeValueAsBytes(data).length;
        } catch (JsonProcessingException e) {
            return INVALID;
        }
        return bytes > MAX_RECORD_BYTES
                ? new Rejection("SESSION_RECORD_TOO_LARGE", Map.of("maxBytes", MAX_RECORD_BYTES))
                : null;
    }

    /** Why one operation was refused; the rest of its change set is still applied. */
    private record Rejection(String code, Map<String, Object> params) {
    }

    private static final Rejection INVALID = new Rejection("SESSION_RECORD_INVALID", null);
    private static final Rejection NOT_JOINED = new Rejection("SESSION_RECORD_PLAYER_NOT_JOINED", null);
    /** SESSION-94: a group session's player who neither joined nor is an active member. */
    private static final Rejection NOT_MEMBER = new Rejection("SESSION_RECORD_PLAYER_NOT_MEMBER", null);
    /** SESSION-88: a normal game cannot be logged in a SCHEDULED session; only a prepared ranked game can. */
    private static final Rejection NORMAL_NOT_ALLOWED = new Rejection("SESSION_RECORD_NORMAL_NOT_ALLOWED", null);
    /** SESSION-88: a ranked game is changed or deleted only by a player named in it. */
    private static final Rejection RANKED_PLAYERS_ONLY = new Rejection("SESSION_RECORD_RANKED_PLAYERS_ONLY", null);
    /** SESSION-88: only a JOINED participant can prepare a ranked game (the proposal rule of SESSION-72). */
    private static final Rejection PROPOSER_NOT_JOINED = new Rejection("SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED", null);
    /** SESSION-88: a ranked game prepared or edited with sides of different size cannot be ranked, ever (owner, 2026-11-30). */
    private static final Rejection UNEQUAL_SIDES = new Rejection("SESSION_RECORD_RANKING_NOT_RANKABLE", Map.of("reason", "TEAM_SIZES_DIFFER"));
    /** SESSION-88: the sport has statistics off or no score to rank. */
    private static final Rejection RANKING_NOT_AVAILABLE = new Rejection("SESSION_RECORD_RANKING_NOT_AVAILABLE", null);

    private static RecordOperationResult rejected(UUID clientRef, Long requestedId, Rejection rejection) {
        RecordOperationResult result = result(clientRef, requestedId, null, RecordOperationStatus.REJECTED);
        markRejected(result, rejection);
        return result;
    }

    private static void markRejected(RecordOperationResult result, Rejection rejection) {
        result.setStatus(RecordOperationStatus.REJECTED);
        result.setId(null);
        result.setErrorCode(rejection.code());
        result.setErrorParams(rejection.params());
    }

    private static boolean tooDeep(Object node, int depth) {
        Collection<?> children = node instanceof Map<?, ?> map ? map.values()
                : node instanceof Collection<?> collection ? collection : null;
        if (children == null) {
            return false;   // a scalar is not a nesting level
        }
        if (depth > MAX_DEPTH) {
            return true;
        }
        for (Object child : children) {
            if (tooDeep(child, depth + 1)) {
                return true;
            }
        }
        return false;
    }

    /** Which of the named players are {@code JOINED} in the session: one query for all of them. */
    private Set<UUID> joinedAmong(Long sessionId, Set<UUID> named) {
        if (named.isEmpty()) {
            return Set.of();
        }
        return participantRepository
                .findBySessionIdAndStatusAndUserIdIn(sessionId, ParticipantStatus.JOINED, named).stream()
                .map(SessionParticipant::getUserId)
                .collect(Collectors.toSet());
    }

    private static SessionRecord newRecord(Long sessionId, UUID clientRequestId,
                                           Map<String, Object> data, UUID actor, Instant now, boolean ranked) {
        return SessionRecord.builder()
                .sessionId(sessionId)
                .data(new LinkedHashMap<>(data))
                .clientRequestId(clientRequestId)
                .createdBy(actor)
                .createdAt(now)
                .updatedBy(actor)
                .updatedAt(now)
                .ranked(ranked)
                .rankingStatus(ranked ? RankingStatus.PREPARED : RankingStatus.NORMAL)
                .rankingRequestedBy(ranked ? actor : null)
                .rankingRequestedAt(ranked ? now : null)
                .build();
    }

    private static RecordOperationResult result(UUID clientRef, Long requestedId, Long id, RecordOperationStatus status) {
        return RecordOperationResult.builder().clientRef(clientRef).requestedId(requestedId).id(id).status(status).build();
    }

    /** The records as DTOs with their ranked-game status, resolved for all of them at once (one confirmations query). */
    private List<SessionRecordDto> toDtos(List<SessionRecord> records) {
        Map<Long, RecordRankingDto> ranking = rankingSupport.rankingFor(records);
        return records.stream()
                .map(r -> SessionRecordDto.builder()
                        .id(r.getId())
                        .data(r.getData())
                        .createdBy(r.getCreatedBy())
                        .createdAt(r.getCreatedAt())
                        .updatedBy(r.getUpdatedBy())
                        .updatedAt(r.getUpdatedAt())
                        .isRanked(r.isRanked())
                        .status(r.getRankingStatus())
                        .ranking(ranking.get(r.getId()))
                        .build())
                .toList();
    }

    /** {@inheritDoc} */
    @Override
    @Transactional
    public SessionRecordDto requestRanking(Long sessionId, Long recordId, UUID callerId, RecordRankingRequest request) {
        Session session = requireAccess(sessionId, callerId);
        Instant now = clock.instant();
        requireLoggable(session, now);
        if (request == null || request.getData() == null) {
            throw invalid("The game to propose is missing");
        }
        Map<String, Object> schema = requireSchema(session.getSportId());
        RecordTypeReader reader = requireRankingReader(session.getSportId(), schema);

        // The submitted game: well formed and small like a change set's record, and (when sent) playerIds that agree with its data.
        RecordFacts submitted = reader.read(schema, request.getData());
        Rejection shape = checkRecord(submitted.players(), request.getData());
        if (shape != null) {
            throw new BadRequestException(shape.code(), "The game to propose is not valid", shape.params());
        }
        if (request.getPlayerIds() != null
                && !new HashSet<>(request.getPlayerIds()).equals(new HashSet<>(submitted.players()))) {
            throw invalid("playerIds must be the players named in the game");
        }

        SessionRecord record = lockRecord(sessionId, recordId);
        RecordFacts stored = reader.read(schema, record.getData());
        if (!stored.valid() || !stored.players().contains(callerId)) {
            throw new ForbiddenException("SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER",
                    "Only a player named in the game can propose it as a ranking game", null);
        }
        if (!joinedAmong(sessionId, Set.of(callerId)).contains(callerId)) {
            throw new ForbiddenException("SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED",
                    "Only a player who joined this session can propose a ranked game", null);
        }
        if (record.getRankingStatus() != RankingStatus.NORMAL) {
            throw new ConflictException("SESSION_RECORD_RANKING_ALREADY_REQUESTED",
                    "This game is already a ranking game or waiting to become one", null);
        }
        if (!RecordStatusRules.sameSides(stored.teams(), submitted.teams())) {
            throw new ConflictException("SESSION_RECORD_RANKING_PLAYERS_CHANGED",
                    "The game's players changed: reload it and propose again", null);
        }
        if (!submitted.rankable()) {
            throw notRankable(submitted.notRankableReason());
        }
        Set<UUID> players = new LinkedHashSet<>(submitted.players());
        if (!eligibility.mayBeNamed(session, players, joinedAmong(sessionId, players)).containsAll(players)) {
            if (session.getGroupId() == null) {
                throw new ConflictException("SESSION_RECORD_PLAYER_NOT_JOINED",
                        "A player in the game has not joined the session", null);
            }
            throw new ConflictException("SESSION_RECORD_PLAYER_NOT_MEMBER",
                    "A player in the game is not an active member of the group", null);
        }

        // The submitted game is saved (the revision is raised only when its content changed), then it waits for the others.
        Map<String, Object> newData = new LinkedHashMap<>(request.getData());
        boolean contentChanged = !newData.equals(record.getData());
        record.setData(newData);
        record.setUpdatedBy(callerId);
        record.setUpdatedAt(now);
        if (contentChanged) {
            record.setRevision(record.getRevision() + 1);
        }
        record.setRankingStatus(RankingStatus.PROPOSED);
        record.setRankingRequestedBy(callerId);
        record.setRankingRequestedAt(now);
        saveConfirmation(record, callerId, now);
        notifyPlayers(session, record, callerId, submitted);
        if (contentChanged) {
            announceChange(session, callerId);
        }
        log.info("Record {} of session {} proposed as a ranking game by {}{}", recordId, sessionId, callerId,
                contentChanged ? " (with a changed score)" : "");
        return toDtos(List.of(record)).get(0);
    }

    /** {@inheritDoc} */
    @Override
    @Transactional
    public SessionRecordDto verify(Long sessionId, Long recordId, UUID callerId) {
        Session session = requireAccess(sessionId, callerId);
        Instant now = clock.instant();
        requireLoggable(session, now);
        Map<String, Object> schema = requireSchema(session.getSportId());
        RecordTypeReader reader = requireRankingReader(session.getSportId(), schema);
        SessionRecord record = lockRecord(sessionId, recordId);
        RecordFacts facts = reader.read(schema, record.getData());
        if (!facts.valid() || !facts.players().contains(callerId)) {
            throw new ForbiddenException("SESSION_RECORD_VERIFY_NOT_A_PLAYER",
                    "Only a player named in the game can confirm it", null);
        }
        if (record.getRankingStatus() == RankingStatus.NORMAL) {
            throw new ConflictException("SESSION_RECORD_NOT_PROPOSED",
                    "This game has not been proposed as a ranking game", null);
        }
        saveConfirmation(record, callerId, now);
        // The last confirmation of the current revision makes it VERIFIED. The query sees the row just saved (auto flush).
        Set<UUID> confirmed = new HashSet<>(rankingSupport.confirmedPlayers(record,
                verificationRepository.findByRecordIdIn(List.of(record.getId()))));
        RankingStatus next = RecordStatusRules.afterConfirmation(record.getRankingStatus(),
                new HashSet<>(facts.players()), confirmed);
        if (next != record.getRankingStatus()) {
            record.setRankingStatus(next);
            log.info("Record {} of session {} is now {}", recordId, sessionId, next);
        }
        log.info("Record {} of session {} confirmed by {}", recordId, sessionId, callerId);
        return toDtos(List.of(record)).get(0);
    }

    /** A readable game whose two sides do not have the same number of players: it can never be a ranked game. */
    private static boolean hasUnequalSides(RecordFacts facts) {
        return facts.valid() && "TEAM_SIZES_DIFFER".equals(facts.notRankableReason());
    }

    /** Whether a ranked game can be prepared or proposed for this sport: statistics are on and the schema defines a score. */
    private boolean rankingAvailable(Long sportId, Map<String, Object> schema) {
        return sportService.isStatisticsEnabled(sportId)
                && readers.forSchema(schema).filter(r -> r.supportsRanking(schema)).isPresent();
    }

    /** The players named in a stored record, in no particular order; empty when the sport has no reader or the record is unreadable. */
    private Set<UUID> namedPlayers(Map<String, Object> schema, Optional<RecordTypeReader> reader, SessionRecord row) {
        if (reader.isEmpty()) {
            return Set.of();
        }
        RecordFacts facts = reader.get().read(schema, row.getData());
        return facts.valid() ? new LinkedHashSet<>(facts.players()) : Set.of();
    }

    /**
     * The reader of this sport's records, when the sport lets them be ranked: statistics and ranking are switched on for the
     * sport (SESSION-53 rework) and the schema defines a score.
     */
    private RecordTypeReader requireRankingReader(Long sportId, Map<String, Object> schema) {
        if (!sportService.isStatisticsEnabled(sportId)) {
            throw new ConflictException("SESSION_RECORD_RANKING_NOT_AVAILABLE",
                    "Ranking games are not available for this sport", null);
        }
        return readers.forSchema(schema).filter(r -> r.supportsRanking(schema))
                .orElseThrow(() -> new ConflictException("SESSION_RECORD_RANKING_NOT_AVAILABLE",
                        "Ranking games are not available for this sport", null));
    }

    /** The record of this session, locked for the transaction ({@code SESSION_RECORD_NOT_FOUND} otherwise). */
    private SessionRecord lockRecord(Long sessionId, Long recordId) {
        return recordRepository.findOneForUpdate(sessionId, recordId)
                .orElseThrow(() -> ResourceNotFoundException.coded("SESSION_RECORD_NOT_FOUND", "Record not found", null));
    }

    private static ConflictException notRankable(String reason) {
        return new ConflictException("SESSION_RECORD_RANKING_NOT_RANKABLE",
                "This game cannot be a ranking game yet", Map.of("reason", String.valueOf(reason)));
    }

    /**
     * Stores the player's confirmation of the record's current revision. The caller holds the record's row lock, so two
     * confirmations of one record never interleave; a confirmation already at this revision is left alone, an older one is
     * overwritten.
     */
    private void saveConfirmation(SessionRecord record, UUID userId, Instant now) {
        Optional<SessionRecordVerification> existing =
                verificationRepository.findByRecordIdAndUserId(record.getId(), userId);
        if (existing.isEmpty()) {
            verificationRepository.save(SessionRecordVerification.builder()
                    .recordId(record.getId()).userId(userId).revision(record.getRevision()).verifiedAt(now).build());
        } else if (existing.get().getRevision() < record.getRevision()) {
            existing.get().setRevision(record.getRevision());
            existing.get().setVerifiedAt(now);
            verificationRepository.save(existing.get());
        }
    }

    /**
     * Asks every other player named in the record to confirm it: one {@code session.record.verification_requested}
     * outbox event per active player, in this transaction. The actor is never notified, and a deactivated player is
     * skipped (a new interaction, CLAUDE.md account lifecycle).
     */
    private void notifyPlayers(Session session, SessionRecord record, UUID actorId, RecordFacts facts) {
        if (!facts.valid()) {
            return;
        }
        Set<UUID> others = facts.players().stream()
                .filter(p -> !p.equals(actorId))
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (others.isEmpty()) {
            return;
        }
        Set<UUID> active = userService.getActiveUserIds(others);
        for (UUID recipient : others) {
            if (active.contains(recipient)) {
                sessionOutboxWriter.record("session.record.verification_requested",
                        SessionRecordVerificationRequestedEvent.builder()
                                .sessionId(session.getId())
                                .recordId(record.getId())
                                .actorId(actorId)
                                .recipientUserId(recipient)
                                .build());
            }
        }
    }

    private static <T> List<T> orEmpty(List<T> list) {
        return list == null ? List.of() : list;
    }

    private static BadRequestException invalid(String message) {
        return new BadRequestException("SESSION_RECORD_INVALID", message, null);
    }
}
