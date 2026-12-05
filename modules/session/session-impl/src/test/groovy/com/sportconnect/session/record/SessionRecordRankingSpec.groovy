package com.sportconnect.session.record

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.session.api.dto.ParticipantStatus
import com.sportconnect.session.api.dto.RankingStatus
import com.sportconnect.session.api.dto.RecordAddOperation
import com.sportconnect.session.api.dto.RecordChangeSetRequest
import com.sportconnect.session.api.dto.RecordRankingRequest
import com.sportconnect.session.api.dto.RecordUpdateOperation
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.entity.Session
import com.sportconnect.session.entity.SessionParticipant
import com.sportconnect.session.repository.SessionParticipantRepository
import com.sportconnect.session.repository.SessionRepository
import com.sportconnect.session.service.SessionOutboxWriter
import com.sportconnect.social.post.api.service.CommentService
import com.sportconnect.sport.api.service.SportService
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Shared
import spock.lang.Specification
import spock.lang.Subject

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

/**
 * SESSION-72, SESSION-88: a ranked game has a stored status. Prepare (log with isRanked), propose a normal game with the game as the
 * proposer sees it, confirm (also without a valid score), the content edit that sends a ranked game back to waiting, the
 * players-only rule for a ranked game, and the SCHEDULED rule. The transitions as a table are in RecordStatusRulesSpec.
 */
class SessionRecordRankingSpec extends Specification {

    static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z")
    static final Long SESSION_ID = 7L
    static final Long SPORT_ID = 3L
    static final Long RECORD_ID = 50L
    @Shared UUID proposer = UUID.randomUUID()
    @Shared UUID p2 = UUID.randomUUID()
    @Shared UUID p3 = UUID.randomUUID()
    @Shared UUID p4 = UUID.randomUUID()
    @Shared UUID outsider = UUID.randomUUID()   // a joined participant who is not named in the game

    SessionRepository sessionRepository = Mock()
    SessionRecordRepository recordRepository = Mock()
    SessionParticipantRepository participantRepository = Mock()
    GroupService groupService = Mock()
    SessionRecordGate gate = Mock()
    SportService sportService = Mock()
    CommentService commentService = Mock()
    UserService userService = Mock()
    SessionOutboxWriter sessionOutboxWriter = Mock()
    SessionRecordVerificationRepository verificationRepository = Mock()
    RecordReaders readers = new RecordReaders([new CompetitiveRecordReader()])
    RecordRankingSupport rankingSupport = new RecordRankingSupport(verificationRepository)

    Session current
    Map schema = [maxRecords: 50, record: [data: [type: 'COMPETITIVE', playersPerSide: [min: 1, max: 2],
                                                   score: [slot: [[required: true, rule: '>=0']]]]]]
    Set<UUID> joined = null       // null: every named player is JOINED
    Set<UUID> active = null       // null: everyone is active
    boolean statisticsOn = true   // SESSION-53 rework: the sport's statistics switch
    SessionRecord stored
    List<SessionRecordVerification> confirmations = []
    List<SessionRecordVerification> saved = []
    List<SessionRecord> savedRecords = []
    List<SessionRecord> deleted = []
    List sent = []                // the session.record.verification_requested events

    @Subject
    SessionRecordServiceImpl service = new SessionRecordServiceImpl(sessionRepository, recordRepository,
            participantRepository, gate, groupService, sportService, new ObjectMapper(), commentService, userService, sessionOutboxWriter,
            verificationRepository, readers, rankingSupport, new SessionPlayerEligibility(groupService, userService))

    def setup() {
        service.clock = Clock.fixed(NOW, ZoneOffset.UTC)
        current = session(SessionStatus.ONGOING, NOW.plus(Duration.ofHours(1)))
        stored = record(game([proposer, p2], [p3, p4], 21, 18))
        sessionRepository.findById(SESSION_ID) >> { Optional.of(current) }
        gate.require(_, _, _, _, _, _) >> { args -> args[0] }
        sportService.getResultSchema(SPORT_ID) >> { schema }
        sportService.isStatisticsEnabled(SPORT_ID) >> { statisticsOn }
        participantRepository.findBySessionIdAndStatusAndUserIdIn(SESSION_ID, ParticipantStatus.JOINED, _) >> { args ->
            args[2].findAll { joined == null || joined.contains(it) }
                    .collect { new SessionParticipant(userId: it, sessionId: SESSION_ID, status: ParticipantStatus.JOINED) }
        }
        recordRepository.findOneForUpdate(SESSION_ID, RECORD_ID) >> { Optional.ofNullable(stored) }
        recordRepository.findForUpdate(SESSION_ID, _) >> { stored == null ? [] : [stored] }
        recordRepository.findBySessionIdAndClientRequestIdIn(SESSION_ID, _) >> []
        recordRepository.countBySessionId(SESSION_ID) >> 1L
        recordRepository.findBySessionIdOrderByIdAsc(SESSION_ID) >> { stored == null ? [] : [stored] }
        recordRepository.saveAll(_) >> { args ->
            args[0].eachWithIndex { r, i -> r.id = 100L + i }
            savedRecords.addAll(args[0])
            args[0]
        }
        recordRepository.deleteAll(_) >> { args -> deleted.addAll(args[0]) }
        verificationRepository.findByRecordIdIn(_) >> { confirmations }
        verificationRepository.findByRecordIdAndUserId(_, _) >> { args ->
            Optional.ofNullable(confirmations.find { it.recordId == args[0] && it.userId == args[1] })
        }
        verificationRepository.save(_) >> { args ->
            saved << args[0]
            if (!confirmations.contains(args[0])) confirmations << args[0]
            args[0]
        }
        userService.getActiveUserIds(_) >> { args -> active == null ? args[0].toSet() : args[0].findAll { active.contains(it) }.toSet() }
        userService.getUserSummariesByIds(_) >> { args ->
            args[0].collectEntries { [(it): UserSummaryResponse.builder().id(it).fullName('X').build()] }
        }
        sessionOutboxWriter.record("session.record.verification_requested", _) >> { args -> sent << args[1] }
    }

    private static Session session(SessionStatus status, Instant end) {
        Session.builder().id(SESSION_ID).sportId(SPORT_ID).status(status).postId(70L).createdBy(UUID.randomUUID())
                .scheduledStart(end.minus(Duration.ofHours(2))).scheduledEndAt(end).build()
    }

    private static Map game(List one, List two, Integer s1 = null, Integer s2 = null) {
        [teams: [[players: one*.toString(), scores: [s1]], [players: two*.toString(), scores: [s2]]]]
    }

    private SessionRecord record(Map data, RankingStatus status = RankingStatus.NORMAL, boolean ranked = false, Integer revision = 1) {
        SessionRecord.builder().id(RECORD_ID).sessionId(SESSION_ID).data(data).revision(revision)
                .ranked(ranked).rankingStatus(status)
                .rankingRequestedBy(status == RankingStatus.NORMAL ? null : proposer)
                .rankingRequestedAt(status == RankingStatus.NORMAL ? null : NOW.minusSeconds(60))
                .clientRequestId(UUID.randomUUID()).createdBy(proposer).createdAt(NOW).updatedBy(proposer).updatedAt(NOW).build()
    }

    private static RecordRankingRequest req(Map data, List<UUID> playerIds = null) {
        RecordRankingRequest.builder().data(data).playerIds(playerIds).build()
    }

    private void confirmed(UUID user, Integer revision = 1) {
        confirmations << new SessionRecordVerification(recordId: RECORD_ID, userId: user, revision: revision, verifiedAt: NOW.minusSeconds(5))
    }

    def "SESSION-94: a named player who has not joined cannot propose, a member of the group included"() {
        given:
        current.groupId = 9L
        joined = [p2, p3, p4] as Set
        groupService.getMemberUserIds(9L) >> [proposer, p2, p3, p4]

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED"
        stored.rankingStatus == RankingStatus.NORMAL
    }

    def "SESSION-94: a joined player proposes a group game that names a member who has not joined"() {
        given:
        current.groupId = 9L
        joined = [proposer, p2, p3] as Set
        groupService.getMemberUserIds(9L) >> [proposer, p2, p3, p4]

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        stored.rankingStatus == RankingStatus.PROPOSED
    }

    // --- propose a normal game ---

    def "a named player proposes a rankable normal game: it becomes PROPOSED, the proposer is confirmed, the other three are told"() {
        when:
        def dto = service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        stored.rankingStatus == RankingStatus.PROPOSED
        !stored.isRanked()
        stored.rankingRequestedBy == proposer
        stored.rankingRequestedAt == NOW
        stored.revision == 1
        saved*.userId == [proposer]
        saved[0].revision == 1
        sent*.recipientUserId.toSet() == [p2, p3, p4].toSet()
        sent.every { it.actorId == proposer && it.sessionId == SESSION_ID && it.recordId == RECORD_ID }
        dto.status == RankingStatus.PROPOSED
        dto.isRanked == false
        dto.ranking.confirmedBy == [proposer]
        0 * sessionOutboxWriter.record("session.record.changed", _)
    }

    def "the score of the dialog is saved: the stored score is replaced, the revision rises, the thread and the participants are told of the change"() {
        when:
        def dto = service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 15)))

        then:
        stored.data.teams[1].scores == [15]
        stored.revision == 2
        saved[0].revision == 2
        stored.rankingStatus == RankingStatus.PROPOSED
        dto.ranking.confirmedBy == [proposer]
        1 * commentService.createSystemSessionComment(*_)
        1 * sessionOutboxWriter.record("session.record.changed", _)
    }

    def "a score someone else changed meanwhile is overwritten by the submitted one (no version check, owner decision)"() {
        given: "the stored game already reads 21-15, the proposer's dialog still shows 21-18"
        stored = record(game([proposer, p2], [p3, p4], 21, 15))

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        stored.data.teams[1].scores == [18]
        stored.revision == 2
        stored.rankingStatus == RankingStatus.PROPOSED
    }

    def "the same players on the same sides in another order are the same game: a flipped winner is not a change of players"() {
        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([p4, p3], [p2, proposer], 18, 21)))

        then:
        noExceptionThrown()
        stored.rankingStatus == RankingStatus.PROPOSED
        stored.data.teams[0].scores == [18]
    }

    def "a submitted game with other players or other sides is refused with PLAYERS_CHANGED and nothing is written"() {
        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(submitted))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_RANKING_PLAYERS_CHANGED"
        stored.rankingStatus == RankingStatus.NORMAL
        stored.data.teams[0].scores == [21]
        saved.isEmpty()
        sent.isEmpty()

        where:
        submitted << [
                game([proposer, p3], [p2, p4], 21, 18),                 // the sides were mixed up
                game([proposer, p2], [p3, UUID.randomUUID()], 21, 18),  // another player
                game([proposer, p2], [p3], 21, 18),                     // a player was dropped
        ]
    }

    def "a submitted game whose score cannot make a ranking game is refused with the reason and nothing is saved: #reason"() {
        given:
        stored = record(game([proposer], [p2], s1, s2))

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer], [p2], t1, t2)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_RANKING_NOT_RANKABLE"
        e.errorParams == [reason: reason]
        stored.rankingStatus == RankingStatus.NORMAL
        stored.data.teams[0].scores == [s1]
        saved.isEmpty()

        where:
        reason          | s1 | s2 | t1   | t2
        'SCORES_EQUAL'  | 21 | 18 | 21   | 21
        'NO_SCORE'      | 21 | 18 | null | null
    }

    def "a game whose sides have a different number of players cannot be proposed even unchanged"() {
        given:
        stored = record(game([proposer, p3], [p2], 21, 10))

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p3], [p2], 21, 10)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_RANKING_NOT_RANKABLE"
        e.errorParams == [reason: 'TEAM_SIZES_DIFFER']
        stored.rankingStatus == RankingStatus.NORMAL
    }

    def "only a player named in the game can propose it, a joined participant who is not named cannot"() {
        when:
        service.requestRanking(SESSION_ID, RECORD_ID, outsider, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER"
        stored.rankingStatus == RankingStatus.NORMAL
        saved.isEmpty()
        sent.isEmpty()
    }

    def "a game that is already ranked or waiting to be cannot be proposed again: #status"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), status, ranked)

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_RANKING_ALREADY_REQUESTED"
        stored.rankingStatus == status
        saved.isEmpty()
        sent.isEmpty()

        where:
        status                   | ranked
        RankingStatus.PREPARED   | true
        RankingStatus.PROPOSED   | false
        RankingStatus.VERIFIED   | false
    }

    def "every player of the submitted game must be JOINED"() {
        given:
        joined = [proposer, p2, p3] as Set

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_PLAYER_NOT_JOINED"
        stored.rankingStatus == RankingStatus.NORMAL
    }

    def "a missing body, unreadable data, or playerIds that do not match the game are 400 SESSION_RECORD_INVALID"() {
        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, body)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_RECORD_INVALID"
        stored.rankingStatus == RankingStatus.NORMAL

        where:
        body << [
                null,
                RecordRankingRequest.builder().build(),
                req([:]),
                req(game([proposer, p2], [p3, p4], 21, 18), [proposer, p2]),
        ]
    }

    def "a deactivated player is not notified"() {
        given:
        active = [proposer, p2, p4] as Set

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        sent*.recipientUserId.toSet() == [p2, p4].toSet()
    }

    def "proposing is allowed in a #status session and refused in #closed"() {
        when:
        current = session(status, NOW.plus(Duration.ofHours(1)))
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        stored.rankingStatus == RankingStatus.PROPOSED

        when:
        stored = record(game([proposer, p2], [p3, p4], 21, 18))
        current = session(closed, NOW.plus(Duration.ofHours(1)))
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_NOT_LOGGABLE"

        where:
        status                   | closed
        SessionStatus.SCHEDULED  | SessionStatus.PREPARING
        SessionStatus.ONGOING    | SessionStatus.CANCELLED
    }

    def "proposing in a completed session is allowed up to 24 hours after it ended and refused after"() {
        when:
        current = session(SessionStatus.COMPLETED, NOW.minus(Duration.ofHours(23)))
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        stored.rankingStatus == RankingStatus.PROPOSED

        when:
        stored = record(game([proposer, p2], [p3, p4], 21, 18))
        current = session(SessionStatus.COMPLETED, NOW.minus(Duration.ofHours(25)))
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_WINDOW_CLOSED"
    }

    def "a sport whose schema has no score slot, or an unknown record type, has no ranking games"() {
        given:
        schema = override

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_RANKING_NOT_AVAILABLE"

        where:
        override << [
                [record: [data: [type: 'COMPETITIVE', playersPerSide: [min: 1, max: 2], score: [slot: []]]]],
                [record: [data: [type: 'PERSONAL_BEST']]],
                [kind: 'MATCH']
        ]
    }

    def "a sport with statistics switched off has no ranking games: proposing and confirming are refused, nothing is written"() {
        given:
        statisticsOn = false

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_RANKING_NOT_AVAILABLE"
        stored.rankingStatus == RankingStatus.NORMAL
        saved.isEmpty()
        sent.isEmpty()

        when:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED)
        service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        def e2 = thrown(ConflictException)
        e2.errorCode == "SESSION_RECORD_RANKING_NOT_AVAILABLE"
        saved.isEmpty()
    }

    def "an unknown or other session's record is 404 SESSION_RECORD_NOT_FOUND"() {
        given:
        stored = null

        when:
        service.requestRanking(SESSION_ID, RECORD_ID, proposer, req(game([proposer, p2], [p3, p4], 21, 18)))

        then:
        def e = thrown(ResourceNotFoundException)
        e.errorCode == "SESSION_RECORD_NOT_FOUND"
    }

    // --- confirm ---

    def "a named player confirms a proposed game at its current revision; it stays PROPOSED while others are missing"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED, false, 3)
        confirmed(proposer, 3)

        when:
        def dto = service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        saved.size() == 1
        saved[0].userId == p2
        saved[0].revision == 3
        saved[0].verifiedAt == NOW
        stored.rankingStatus == RankingStatus.PROPOSED
        dto.status == RankingStatus.PROPOSED
        dto.ranking.confirmedBy.toSet() == [proposer, p2].toSet()
    }

    def "the last confirmation of the current revision makes the game VERIFIED, a stale one does not count"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED, false, 2)
        confirmed(proposer, 2)
        confirmed(p2, 2)
        confirmed(p3, 1)   // confirmed an older revision: does not count

        when:
        service.verify(SESSION_ID, RECORD_ID, p4)

        then: "p3's confirmation is stale, so three of four have confirmed"
        stored.rankingStatus == RankingStatus.PROPOSED

        when:
        service.verify(SESSION_ID, RECORD_ID, p3)

        then:
        stored.rankingStatus == RankingStatus.VERIFIED
    }

    def "a prepared game can be confirmed without a valid score, and all confirming verifies it"() {
        given:
        stored = record(game([proposer], [p2]), RankingStatus.PREPARED, true)
        confirmed(proposer)

        when:
        def dto = service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        noExceptionThrown()
        stored.rankingStatus == RankingStatus.VERIFIED
        dto.status == RankingStatus.VERIFIED
        dto.isRanked == true
    }

    def "confirming twice at the same revision writes nothing the second time"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED)
        confirmed(p2)

        when:
        service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        0 * verificationRepository.save(_)
        confirmations[0].verifiedAt == NOW.minusSeconds(5)
    }

    def "a confirmation of an older revision is overwritten by the new one"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED, false, 2)
        confirmed(p2, 1)
        def old = confirmations[0]

        when:
        service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        1 * verificationRepository.save(old)
        old.revision == 2
        old.verifiedAt == NOW
    }

    def "a player who is not named in the game cannot confirm it"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED)

        when:
        service.verify(SESSION_ID, RECORD_ID, outsider)

        then:
        def e = thrown(ForbiddenException)
        e.errorCode == "SESSION_RECORD_VERIFY_NOT_A_PLAYER"
        saved.isEmpty()
    }

    def "a normal game cannot be confirmed"() {
        when:
        service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        def e = thrown(ConflictException)
        e.errorCode == "SESSION_RECORD_NOT_PROPOSED"
        saved.isEmpty()
        stored.rankingStatus == RankingStatus.NORMAL
    }

    def "confirming is refused outside the window and in a closed status"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PROPOSED)
        current = session(status, end)

        when:
        service.verify(SESSION_ID, RECORD_ID, p2)

        then:
        def e = thrown(ConflictException)
        e.errorCode == code

        where:
        status                    | end                                | code
        SessionStatus.COMPLETED   | NOW.minus(Duration.ofHours(25))    | "SESSION_RECORD_WINDOW_CLOSED"
        SessionStatus.CANCELLED   | NOW.plus(Duration.ofHours(1))      | "SESSION_RECORD_NOT_LOGGABLE"
    }

    // --- the records as DTOs ---

    def "a record carries isRanked, its status and who asked and who confirmed, for ranked and normal games alike"() {
        given:
        def ranked = record(game([proposer], [p2], 21, 5), RankingStatus.PREPARED, true)
        ranked.id = 51L
        stored.id = RECORD_ID
        recordRepository.findBySessionIdAndRankingStatusInOrderByIdAsc(SESSION_ID, [RankingStatus.NORMAL]) >> [stored]
        recordRepository.findBySessionIdAndRankingStatusInOrderByIdAsc(SESSION_ID,
                [RankingStatus.PREPARED, RankingStatus.PROPOSED, RankingStatus.VERIFIED]) >> [ranked]
        confirmations << new SessionRecordVerification(recordId: 51L, userId: proposer, revision: 1, verifiedAt: NOW)

        when:
        def normal = service.getNormalRecords(SESSION_ID, proposer)[0]
        def rankedDto = service.getRankedRecords(SESSION_ID, proposer)[0]

        then:
        normal.status == RankingStatus.NORMAL
        normal.isRanked == false
        normal.ranking.requestedBy == null
        normal.ranking.confirmedBy == []
        rankedDto.status == RankingStatus.PREPARED
        rankedDto.isRanked == true
        rankedDto.ranking.requestedBy == proposer
        rankedDto.ranking.confirmedBy == [proposer]
    }

    // --- edit: revision, where a ranked game returns to, and who is asked again ---

    private RecordChangeSetRequest update(Map data, List<UUID> players = [proposer, p2, p3, p4]) {
        RecordChangeSetRequest.builder().update([RecordUpdateOperation.builder().id(RECORD_ID).playerIds(players).data(data).build()]).build()
    }

    def "an update that changes the data raises the revision; one that changes nothing does not"() {
        when:
        service.applyChanges(SESSION_ID, proposer, update(game([proposer, p2], [p3, p4], 21, 18)))

        then: "same content: the revision stays"
        stored.revision == 1

        when:
        service.applyChanges(SESSION_ID, proposer, update(game([proposer, p2], [p3, p4], 21, 19)))

        then:
        stored.revision == 2
    }

    def "a content edit sends a ranked game back to where it started and asks its other players again: #from -> #to"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), from, ranked)

        when:
        service.applyChanges(SESSION_ID, p2, update(game([proposer, p2], [p3, p4], 21, 15)))

        then:
        stored.rankingStatus == to
        stored.revision == 2
        sent*.recipientUserId.toSet() == [proposer, p3, p4].toSet()
        sent.every { it.actorId == p2 }
        saved.isEmpty()   // the editor is not confirmed by editing

        where:
        from                    | ranked | to
        RankingStatus.PROPOSED  | false  | RankingStatus.PROPOSED
        RankingStatus.VERIFIED  | false  | RankingStatus.PROPOSED
        RankingStatus.PREPARED  | true   | RankingStatus.PREPARED
        RankingStatus.VERIFIED  | true   | RankingStatus.PREPARED
    }

    def "changing a normal game asks nobody and saving a ranked game unchanged asks nobody either"() {
        when: "a normal game is edited"
        service.applyChanges(SESSION_ID, proposer, update(game([proposer, p2], [p3, p4], 21, 19)))

        then:
        stored.rankingStatus == RankingStatus.NORMAL
        sent.isEmpty()

        when: "a proposed game is saved unchanged"
        stored = record(game([proposer, p2], [p3, p4], 21, 19), RankingStatus.PROPOSED)
        service.applyChanges(SESSION_ID, p2, update(game([proposer, p2], [p3, p4], 21, 19)))

        then:
        stored.rankingStatus == RankingStatus.PROPOSED
        stored.revision == 1
        sent.isEmpty()
    }

    // --- only the named players change or delete a ranked game ---

    def "a ranked game is updated only by a player named in it, a normal game by anyone who may log: #status"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), status, ranked)

        when:
        def response = service.applyChanges(SESSION_ID, caller, update(game([proposer, p2], [p3, p4], 21, 15)))

        then:
        response.results[0].status.name() == outcome
        response.results[0].errorCode == code
        stored.revision == revision

        where:
        status                  | ranked | caller   | outcome    | code                                 | revision
        RankingStatus.PROPOSED  | false  | outsider | 'REJECTED' | "SESSION_RECORD_RANKED_PLAYERS_ONLY" | 1
        RankingStatus.PREPARED  | true   | outsider | 'REJECTED' | "SESSION_RECORD_RANKED_PLAYERS_ONLY" | 1
        RankingStatus.VERIFIED  | false  | outsider | 'REJECTED' | "SESSION_RECORD_RANKED_PLAYERS_ONLY" | 1
        RankingStatus.PROPOSED  | false  | p3       | 'UPDATED'  | null                                 | 2
        RankingStatus.NORMAL    | false  | outsider | 'UPDATED'  | null                                 | 2
    }

    def "a ranked game is deleted only by a player named in it, a normal game by anyone who may log"() {
        given:
        stored = record(game([proposer, p2], [p3, p4], 21, 18), status, ranked)

        when:
        def response = service.applyChanges(SESSION_ID, caller,
                RecordChangeSetRequest.builder().delete([RECORD_ID]).build())

        then:
        response.results[0].status.name() == outcome
        response.results[0].errorCode == code
        deleted.size() == deletedCount

        where:
        status                  | ranked | caller   | outcome    | code                                 | deletedCount
        RankingStatus.PROPOSED  | false  | outsider | 'REJECTED' | "SESSION_RECORD_RANKED_PLAYERS_ONLY" | 0
        RankingStatus.PREPARED  | true   | outsider | 'REJECTED' | "SESSION_RECORD_RANKED_PLAYERS_ONLY" | 0
        RankingStatus.VERIFIED  | true   | p4       | 'DELETED'  | null                                 | 1
        RankingStatus.NORMAL    | false  | outsider | 'DELETED'  | null                                 | 1
    }

    // --- logging: prepare a ranked game, and what a SCHEDULED session takes ---

    private RecordChangeSetRequest addRanked(Map data, List<UUID> players, Boolean ranked = true) {
        RecordChangeSetRequest.builder().add([RecordAddOperation.builder().clientRef(UUID.randomUUID())
                .playerIds(players).data(data).isRanked(ranked).build()]).build()
    }

    def "a game logged with isRanked is PREPARED: the preparer who plays in it is confirmed, the others are asked"() {
        when:
        def response = service.applyChanges(SESSION_ID, proposer, addRanked(game([proposer, p2], [p3, p4]), [proposer, p2, p3, p4]))

        then:
        response.results[0].status.name() == 'CREATED'
        savedRecords.size() == 1
        savedRecords[0].rankingStatus == RankingStatus.PREPARED
        savedRecords[0].isRanked()
        savedRecords[0].rankingRequestedBy == proposer
        savedRecords[0].rankingRequestedAt == NOW
        saved*.userId == [proposer]
        sent*.recipientUserId.toSet() == [p2, p3, p4].toSet()
    }

    def "a prepared game can be logged for other joined players, the preparer need not play in it, and then nobody is confirmed yet"() {
        when:
        def response = service.applyChanges(SESSION_ID, outsider, addRanked(game([p2], [p3]), [p2, p3]))

        then:
        response.results[0].status.name() == 'CREATED'
        savedRecords[0].rankingStatus == RankingStatus.PREPARED
        saved.isEmpty()
        sent*.recipientUserId.toSet() == [p2, p3].toSet()
    }

    def "a game logged without isRanked, or with false, is a normal game and asks nobody"() {
        when:
        def response = service.applyChanges(SESSION_ID, proposer, addRanked(game([proposer], [p2], 21, 5), [proposer, p2], flag))

        then:
        response.results[0].status.name() == 'CREATED'
        savedRecords[0].rankingStatus == RankingStatus.NORMAL
        !savedRecords[0].isRanked()
        savedRecords[0].rankingRequestedAt == null
        sent.isEmpty()

        where:
        flag << [null, false]
    }

    def "a ranked game is refused for a caller who has not joined, for a sport with statistics off, and for an unreadable game"() {
        given:
        joined = joinedSet
        statisticsOn = stats

        when:
        def response = service.applyChanges(SESSION_ID, proposer, addRanked(data, players))

        then:
        response.results[0].status.name() == 'REJECTED'
        response.results[0].errorCode == code
        savedRecords.isEmpty()
        sent.isEmpty()

        where:
        joinedSet                     | stats | data                         | players       | code
        [p2, p3] as Set               | true  | game([p2], [p3])             | [p2, p3]      | "SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED"
        null                          | false | game([proposer], [p2])       | [proposer, p2] | "SESSION_RECORD_RANKING_NOT_AVAILABLE"
        null                          | true  | [teams: [[players: [proposer.toString()]]]] | [proposer, p2] | "SESSION_RECORD_INVALID"
        [proposer] as Set             | true  | game([proposer], [p2])       | [proposer, p2] | "SESSION_RECORD_PLAYER_NOT_JOINED"
    }

    def "a ranked game cannot be prepared with sides of different size, scored or not, and a ranked game cannot be edited into them"() {
        when: "prepared"
        def prepared = service.applyChanges(SESSION_ID, proposer, addRanked(game([proposer, p2], [p3], s1, s2), [proposer, p2, p3]))

        then:
        prepared.results[0].status.name() == "REJECTED"
        prepared.results[0].errorCode == "SESSION_RECORD_RANKING_NOT_RANKABLE"
        prepared.results[0].errorParams == [reason: "TEAM_SIZES_DIFFER"]
        savedRecords.isEmpty()
        sent.isEmpty()

        when: "a ranked game is edited into them"
        stored = record(game([proposer, p2], [p3, p4], 21, 18), RankingStatus.PREPARED, true)
        def edited = service.applyChanges(SESSION_ID, p2, update(game([proposer, p2], [p3], 21, 10), [proposer, p2, p3]))

        then:
        edited.results[0].status.name() == "REJECTED"
        edited.results[0].errorParams == [reason: "TEAM_SIZES_DIFFER"]
        stored.revision == 1
        stored.data.teams[1].players.size() == 2

        when: "a normal game may still be edited into them (it is only a normal game)"
        stored = record(game([proposer, p2], [p3, p4], 21, 18))
        def normal = service.applyChanges(SESSION_ID, p2, update(game([proposer, p2], [p3], 21, 10), [proposer, p2, p3]))

        then:
        normal.results[0].status.name() == "UPDATED"
        stored.revision == 2

        where:
        s1   | s2
        21   | 10
        null | null
    }

    def "a SCHEDULED session takes only prepared ranked games: a normal add, the update of a normal game and its restore are refused"() {
        given:
        current = session(SessionStatus.SCHEDULED, NOW.plus(Duration.ofHours(1)))

        when: "a ranked game is logged"
        def ranked = service.applyChanges(SESSION_ID, proposer, addRanked(game([proposer], [p2]), [proposer, p2]))

        then:
        ranked.results[0].status.name() == 'CREATED'
        savedRecords[0].rankingStatus == RankingStatus.PREPARED

        when: "a normal game is logged"
        def normal = service.applyChanges(SESSION_ID, proposer, addRanked(game([proposer], [p2], 21, 5), [proposer, p2], false))

        then:
        normal.results[0].status.name() == 'REJECTED'
        normal.results[0].errorCode == "SESSION_RECORD_NORMAL_NOT_ALLOWED"

        when: "an existing normal game is updated"
        def updated = service.applyChanges(SESSION_ID, proposer, update(game([proposer, p2], [p3, p4], 21, 15)))

        then:
        updated.results[0].status.name() == 'REJECTED'
        updated.results[0].errorCode == "SESSION_RECORD_NORMAL_NOT_ALLOWED"
        stored.revision == 1

        when: "a deleted record is restored by an update"
        stored = null
        def restored = service.applyChanges(SESSION_ID, proposer, update(game([proposer, p2], [p3, p4], 21, 15)))

        then:
        restored.results[0].errorCode == "SESSION_RECORD_NORMAL_NOT_ALLOWED"
    }

    def "normal games are logged in ONGOING and COMPLETED sessions and refused in a SCHEDULED one"() {
        given:
        current = session(status, NOW.plus(Duration.ofHours(1)))

        when:
        def response = service.applyChanges(SESSION_ID, proposer, addRanked(game([proposer], [p2], 21, 5), [proposer, p2], false))

        then:
        response.results[0].status.name() == outcome

        where:
        status                    | outcome
        SessionStatus.ONGOING     | 'CREATED'
        SessionStatus.COMPLETED   | 'CREATED'
        SessionStatus.SCHEDULED   | 'REJECTED'
    }
}
