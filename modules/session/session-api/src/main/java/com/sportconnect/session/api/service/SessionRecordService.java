package com.sportconnect.session.api.service;

import com.sportconnect.session.api.dto.RecordChangeSetRequest;
import com.sportconnect.session.api.dto.RecordChangeSetResponse;
import com.sportconnect.session.api.dto.RecordRankingRequest;
import com.sportconnect.session.api.dto.SessionRecordDto;
import com.sportconnect.session.api.dto.SessionRecordPlayerDto;

import java.util.List;
import java.util.UUID;

/**
 * SESSION-50: the results (games) recorded in a session. The server stores each record as the client
 * sent it and checks only access, the session's status and window, that the named players joined, and
 * size and count limits; the sport's result schema drives everything else on the client.
 *
 * <p>Access: in a group session any active group member, in a standalone session any {@code JOINED}
 * participant, may read, add, change and delete a <b>normal</b> record. SESSION-88: a <b>ranked</b> game
 * (status {@code PREPARED}, {@code PROPOSED} or {@code VERIFIED}) can be changed or deleted only by a player named in it, only a
 * {@code JOINED} participant can prepare one, and only a named player can propose a normal game; see
 * {@link com.sportconnect.session.api.dto.RankingStatus}.
 */
public interface SessionRecordService {

    /**
     * SESSION-88: the session's ranked games (any status but {@code NORMAL}: {@code PREPARED}, {@code PROPOSED},
     * {@code VERIFIED}), oldest first. Replaces the single list of all records; the full list is still in
     * {@link RecordChangeSetResponse#getRecords()}.
     *
     * @throws com.sportconnect.common.exception.NotFoundException  {@code SESSION_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException {@code SESSION_RECORD_NOT_ALLOWED}
     */
    List<SessionRecordDto> getRankedRecords(Long sessionId, UUID callerId);

    /**
     * SESSION-88: the session's normal games (status {@code NORMAL} only), oldest first.
     *
     * @throws com.sportconnect.common.exception.NotFoundException  {@code SESSION_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException {@code SESSION_RECORD_NOT_ALLOWED}
     */
    List<SessionRecordDto> getNormalRecords(Long sessionId, UUID callerId);

    /**
     * SESSION-94: who the session's games can name: the {@code JOINED} players in join order and, in a group session, the group's
     * other members (a deactivated one with {@code selectable = false}). Someone who has left the group is not listed.
     *
     * @throws com.sportconnect.common.exception.NotFoundException  {@code SESSION_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException {@code SESSION_RECORD_NOT_ALLOWED}
     */
    List<SessionRecordPlayerDto> getRecordPlayers(Long sessionId, UUID callerId);

    /**
     * Applies a change set in one transaction: adds, updates and deletes. Concurrency never errors:
     * first come first served, the later request wins, an update of a deleted record restores it as a
     * new (normal) record, a delete of a gone record does nothing. A bad record (invalid, too large,
     * a player who may not be named, past {@code maxRecords}, or one of the SESSION-88 rules below) is refused alone with
     * status {@code REJECTED} and its error code, and the valid operations are still applied; a malformed request (a missing or
     * repeated ref or id, over 50 operations) is refused whole.
     *
     * <p>Flow: load the session and gate the caller; require status {@code SCHEDULED}, {@code ONGOING} or
     * {@code COMPLETED} (SESSION-72: a game can be set up before the session starts) and {@code now <= scheduledEndAt + 24h}; require the sport's result schema
     * (its {@code maxRecords} is the per-session record limit, counted with the records already stored; each record's {@code data} is also capped at 4 KB); validate shape and sizes;
     * check every {@code playerIds} entry may be named: {@code JOINED}, or in a group session an active group member
     * (SESSION-94; refused as {@code SESSION_RECORD_PLAYER_NOT_MEMBER} there; the ids are not stored and
     * the server never reads {@code data} for players); apply; return per-operation outcomes and the
     * records as they now are.
     *
     * <p>SESSION-88, per operation: an add with {@code isRanked = true} stores a {@code PREPARED} game (the caller must be a
     * {@code JOINED} participant and the sport's statistics must be on; the preparer is confirmed if they are named, the other
     * named players are asked to confirm); an add without it is a normal game and is refused in a {@code SCHEDULED} session
     * ({@code SESSION_RECORD_NORMAL_NOT_ALLOWED}); an update or delete of a ranked game by someone not named in it is refused
     * ({@code SESSION_RECORD_RANKED_PLAYERS_ONLY}); an update that changes a ranked game's content raises its revision, makes
     * every confirmation stale and returns it to where it started ({@code PREPARED} for a game logged ranked, {@code PROPOSED}
     * for a proposed normal game) and asks its other players again.
     *
     * <p>SESSION-GL-63: when at least one operation was saved (a record added, updated, restored or deleted), the
     * same transaction also writes one {@code SESSION_RECORDS_UPDATED} system comment in the session's thread (naming
     * the caller, authored by the session's creator, without a {@code session.comment.created} event) and one
     * {@code session.record.changed} outbox event, which notifies every {@code JOINED}, {@code REQUESTED} and
     * {@code INVITED} participant except the caller. A change set where nothing was saved (everything rejected or
     * unchanged) writes neither. If the comment cannot be written the whole change set rolls back.
     *
     * @throws com.sportconnect.common.exception.NotFoundException   {@code SESSION_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException  {@code SESSION_RECORD_NOT_ALLOWED}
     * @throws com.sportconnect.common.exception.ConflictException   {@code SESSION_RECORD_NOT_LOGGABLE},
     *         {@code SESSION_RECORD_WINDOW_CLOSED}
     * @throws com.sportconnect.common.exception.BadRequestException {@code SESSION_RECORD_INVALID} (malformed request only)
     */
    RecordChangeSetResponse applyChanges(Long sessionId, UUID callerId, RecordChangeSetRequest request);

    /**
     * SESSION-72, SESSION-88: a player named in a <b>normal</b> game proposes it to become a ranked game, with the game as
     * they see it. In one transaction under the record's row lock: the caller must be named in the stored game, the record must
     * be {@code NORMAL}, the caller must be {@code JOINED}, the submitted detail must name the same players on the same sides as the stored game, each
     * {@code JOINED} or (group session) an active member, and its score must make the game rankable. The submitted detail is then saved (the revision is raised only
     * if the content changed), the game becomes {@code PROPOSED}, the proposer is confirmed, and every other active player
     * named in it is told with one {@code session.record.verification_requested} event each. A proposal never merges with a
     * concurrent edit: the submitted score wins (owner decision, SESSION-88: no version check).
     *
     * <p>Flow: gate, status and window, the sport's schema and reader (the sport's statistics must be on), the record's row
     * lock and the rules above.
     *
     * @return the record as it now stands
     * @throws com.sportconnect.common.exception.NotFoundException   {@code SESSION_NOT_FOUND}, {@code SESSION_RECORD_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException  {@code SESSION_RECORD_NOT_ALLOWED},
     *         {@code SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER}, {@code SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED}
     * @throws com.sportconnect.common.exception.ConflictException   {@code SESSION_RECORD_NOT_LOGGABLE},
     *         {@code SESSION_RECORD_WINDOW_CLOSED}, {@code SESSION_RECORD_RANKING_NOT_AVAILABLE},
     *         {@code SESSION_RECORD_RANKING_ALREADY_REQUESTED}, {@code SESSION_RECORD_RANKING_PLAYERS_CHANGED},
     *         {@code SESSION_RECORD_PLAYER_NOT_JOINED}, {@code SESSION_RECORD_PLAYER_NOT_MEMBER}, {@code SESSION_RECORD_RANKING_NOT_RANKABLE} (with {@code errorParams.reason})
     * @throws com.sportconnect.common.exception.BadRequestException {@code SESSION_RECORD_INVALID}
     */
    SessionRecordDto requestRanking(Long sessionId, Long recordId, UUID callerId, RecordRankingRequest request);

    /**
     * SESSION-72, SESSION-88: a player named in a {@code PREPARED} or {@code PROPOSED} game confirms its current content,
     * <b>even when it has no valid score yet</b> (a {@code VERIFIED} game without one is ignored by the statistics job). Same
     * gate, status and window as the proposal; the caller must be named in the record. Takes the record's row lock, so it cannot
     * interleave with an edit; the confirmation is stored against the record's current revision, and confirming again does
     * nothing. When every named player has confirmed the current revision the game becomes {@code VERIFIED}.
     *
     * @return the record as it now stands
     * @throws com.sportconnect.common.exception.NotFoundException   {@code SESSION_NOT_FOUND}, {@code SESSION_RECORD_NOT_FOUND}
     * @throws com.sportconnect.common.exception.ForbiddenException  {@code SESSION_RECORD_NOT_ALLOWED},
     *         {@code SESSION_RECORD_VERIFY_NOT_A_PLAYER}
     * @throws com.sportconnect.common.exception.ConflictException   {@code SESSION_RECORD_NOT_LOGGABLE},
     *         {@code SESSION_RECORD_WINDOW_CLOSED}, {@code SESSION_RECORD_RANKING_NOT_AVAILABLE},
     *         {@code SESSION_RECORD_NOT_PROPOSED}
     */
    SessionRecordDto verify(Long sessionId, Long recordId, UUID callerId);
}
