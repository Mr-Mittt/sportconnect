package com.sportconnect.session.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.location.api.service.LocationService
import com.sportconnect.session.access.SessionDetailGate
import com.sportconnect.session.access.SessionGate
import com.sportconnect.session.access.SessionShareGate
import com.sportconnect.session.api.dto.ParticipantAction
import com.sportconnect.session.api.dto.ParticipantStatus
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.api.event.SessionParticipantJoinedEvent
import com.sportconnect.session.api.event.SessionParticipantLeftEvent
import com.sportconnect.session.entity.Session
import com.sportconnect.session.entity.SessionParticipant
import com.sportconnect.session.repository.SessionOutboxEventRepository
import com.sportconnect.session.repository.SessionParticipantRepository
import com.sportconnect.session.repository.SessionRepository
import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.service.CommentService
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.sport.api.service.SportService
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.service.UserFriendService
import com.sportconnect.user.api.service.UserService
import org.springframework.context.ApplicationEventPublisher
import org.springframework.dao.DataIntegrityViolationException
import spock.lang.Specification
import spock.lang.Subject

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * SESSION-104: the owner/admin puts a group member in or out of a SCHEDULED or PREPARING group session. One feature per
 * test, every refusal proven to write nothing.
 */
class SessionParticipantAdminSpec extends Specification {

    static final Instant NOW = Instant.parse("2026-12-15T12:00:00Z")
    static final Long SESSION_ID = 7L
    static final Long GROUP_ID = 3L

    SessionRepository sessionRepository = Mock()
    SessionParticipantRepository sessionParticipantRepository = Mock()
    GroupService groupService = Mock()
    LocationService locationService = Mock()
    UserService userService = Mock()
    UserFriendService userFriendService = Mock()
    SportService sportService = Mock()
    UserSportProfileService userSportProfileService = Mock()
    PostService postService = Mock()
    CommentService commentService = Mock()
    SessionGate sessionGate = Mock()
    SessionDetailGate sessionDetailGate = Mock()
    SessionShareGate sessionShareGate = Mock()
    SessionOutboxEventRepository sessionOutboxEventRepository = Mock()
    SessionOutboxWriter sessionOutboxWriter = Mock()
    ApplicationEventPublisher eventPublisher = Mock()

    @Subject
    SessionServiceImpl service = new SessionServiceImpl(
            sessionRepository, sessionParticipantRepository, groupService, locationService, userService,
            userFriendService, sportService, userSportProfileService, postService, commentService, sessionGate,
            sessionDetailGate, sessionShareGate, sessionOutboxEventRepository, sessionOutboxWriter,
            new SessionAttributeResolver(sportService, new ObjectMapper()),
            new GroupSessionRecipients(groupService, sessionParticipantRepository, userService),
            eventPublisher, new SqlZoneResolver({ null }))

    UUID caller = UUID.randomUUID()
    UUID target = UUID.randomUUID()

    def setup() {
        service.clock = Clock.fixed(NOW, ZoneOffset.UTC)
        userService.getUserSummariesByIds(_) >> [:]
    }

    private Session groupSession(SessionStatus status = SessionStatus.SCHEDULED, long startsInSeconds = 3600, Long groupId = GROUP_ID) {
        Session.builder().id(SESSION_ID).postId(999L).createdBy(UUID.randomUUID()).groupId(groupId).status(status)
                .scheduledStart(NOW.plusSeconds(startsInSeconds)).build()
    }

    /** The caller is an active owner/admin and the target an active member: every gate before the action passes. */
    private void allowed() {
        groupService.isGroupActive(GROUP_ID) >> true
        groupService.canManageMembers(GROUP_ID, caller) >> true
        groupService.isGroupMember(GROUP_ID, target) >> true
        userService.getActiveUserIds([caller]) >> ([caller] as Set)
        userService.getActiveUserIds([target]) >> ([target] as Set)
    }

    private SessionParticipant row(ParticipantStatus status) {
        SessionParticipant.builder().id(9L).sessionId(SESSION_ID).userId(target).status(status).build()
    }

    private void nothingWritten() {
        0 * sessionParticipantRepository.save(_)
        0 * sessionParticipantRepository.saveAndFlush(_)
        0 * sessionOutboxWriter.record(_, _)
        0 * commentService.createSystemSessionComment(*_)
    }

    // ---- IN ----

    def "IN with no row makes a JOINED row, writes the joined event naming the member and the system comment"() {
        given:
        allowed()
        def session = groupSession()

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.empty()
        1 * sessionParticipantRepository.saveAndFlush({ SessionParticipant p ->
            p.sessionId == SESSION_ID && p.userId == target && p.status == ParticipantStatus.JOINED
        }) >> { it[0] }
        1 * sessionOutboxWriter.record("session.participant.joined", { SessionParticipantJoinedEvent e ->
            e.sessionId == SESSION_ID && e.actorId == target
        })
        1 * commentService.createSystemSessionComment(999L, session.createdBy, _, SystemCode.SESSION_JOINED, _)
    }

    def "IN turns a #from row into JOINED with no approval step, even when the session is not auto-approve"() {
        given:
        allowed()
        def session = groupSession()
        session.autoApprove = false
        def existing = row(from)

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.of(existing)
        1 * sessionParticipantRepository.saveAndFlush({ SessionParticipant p -> p.status == ParticipantStatus.JOINED }) >> existing
        1 * sessionOutboxWriter.record("session.participant.joined", _)

        where:
        from << [ParticipantStatus.INVITED, ParticipantStatus.REQUESTED, ParticipantStatus.LEFT]
    }

    def "IN answers 409 SESSION_ALREADY_PARTICIPANT for a member who is already JOINED and writes nothing"() {
        given:
        allowed()

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.of(row(ParticipantStatus.JOINED))
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_ALREADY_PARTICIPANT'
        interaction { nothingWritten() }
    }

    def "IN has no capacity check: a full session still takes the member"() {
        given:
        allowed()
        def session = groupSession()
        session.capacity = 1

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.empty()
        1 * sessionParticipantRepository.saveAndFlush(_) >> { it[0] }
        0 * sessionParticipantRepository.countBySessionIdAndStatus(*_)
        1 * sessionOutboxWriter.record("session.participant.joined", _)
    }

    def "IN that loses the unique-key race to the member's own join answers 409 SESSION_ALREADY_PARTICIPANT"() {
        given:
        allowed()

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.empty()
        1 * sessionParticipantRepository.saveAndFlush(_) >> { throw new DataIntegrityViolationException("unique_session_user") }
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_ALREADY_PARTICIPANT'
        0 * sessionOutboxWriter.record(_, _)
        0 * commentService.createSystemSessionComment(*_)
    }

    def "IN works in a PREPARING session too"() {
        given:
        allowed()

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession(SessionStatus.PREPARING))
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.empty()
        1 * sessionParticipantRepository.saveAndFlush(_) >> { it[0] }
        1 * sessionOutboxWriter.record("session.participant.joined", _)
    }

    // ---- OUT ----

    def "OUT flips a JOINED row to LEFT, writes the left event naming the member and the system comment"() {
        given:
        allowed()
        def session = groupSession()
        def existing = row(ParticipantStatus.JOINED)

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.OUT)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
        1 * sessionOutboxWriter.record("session.participant.left", { SessionParticipantLeftEvent e ->
            e.sessionId == SESSION_ID && e.actorId == target
        })
        1 * commentService.createSystemSessionComment(999L, session.createdBy, _, SystemCode.SESSION_LEFT, _)
    }

    def "OUT answers 409 SESSION_NOT_PARTICIPANT when the row is #desc and writes nothing"() {
        given:
        allowed()

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.OUT)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> existing
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PARTICIPANT'
        interaction { nothingWritten() }

        where:
        desc        | existing
        'missing'   | Optional.empty()
        'INVITED'   | Optional.of(SessionParticipant.builder().id(9L).status(ParticipantStatus.INVITED).build())
        'REQUESTED' | Optional.of(SessionParticipant.builder().id(9L).status(ParticipantStatus.REQUESTED).build())
        'LEFT'      | Optional.of(SessionParticipant.builder().id(9L).status(ParticipantStatus.LEFT).build())
    }

    def "OUT keeps the 15-minute rule: allowed exactly at the cutoff"() {
        given:
        allowed()
        def existing = row(ParticipantStatus.JOINED)

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.OUT)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession(SessionStatus.SCHEDULED, 15 * 60))
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
        1 * sessionOutboxWriter.record("session.participant.left", _)
    }

    def "OUT keeps the 15-minute rule: refused one second later with the cutoff instant, nothing written"() {
        given:
        allowed()
        def existing = row(ParticipantStatus.JOINED)

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.OUT)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession(SessionStatus.SCHEDULED, 15 * 60 - 1))
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.of(existing)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_LEAVE_TOO_LATE'
        e.errorParams == [cutoffAt: NOW.minusSeconds(1).toString()]
        interaction { nothingWritten() }
        existing.status == ParticipantStatus.JOINED
    }

    // ---- refusals, in order ----

    def "an unknown session is 404 SESSION_NOT_FOUND"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.empty()
        def e = thrown(ResourceNotFoundException)
        e.errorCode == 'SESSION_NOT_FOUND'
        interaction { nothingWritten() }
    }

    def "a session whose group is no longer active is 404 SESSION_NOT_FOUND"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        1 * groupService.isGroupActive(GROUP_ID) >> false
        def e = thrown(ResourceNotFoundException)
        e.errorCode == 'SESSION_NOT_FOUND'
        interaction { nothingWritten() }
    }

    def "a caller who is not owner or admin of the group is 403 SESSION_GROUP_ADMIN_REQUIRED"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        groupService.isGroupActive(GROUP_ID) >> true
        userService.getActiveUserIds([caller]) >> ([caller] as Set)
        1 * groupService.canManageMembers(GROUP_ID, caller) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
        interaction { nothingWritten() }
    }

    def "a deactivated owner/admin is 403 SESSION_GROUP_ADMIN_REQUIRED"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        groupService.isGroupActive(GROUP_ID) >> true
        groupService.canManageMembers(GROUP_ID, caller) >> true
        1 * userService.getActiveUserIds([caller]) >> ([] as Set)
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
        interaction { nothingWritten() }
    }

    def "a standalone session is 403 SESSION_GROUP_ADMIN_REQUIRED, whoever asks"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession(SessionStatus.SCHEDULED, 3600, null))
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
        0 * groupService.canManageMembers(*_)
        interaction { nothingWritten() }
    }

    def "a #status session is 409 SESSION_PARTICIPANT_EDIT_NOT_ALLOWED"() {
        given:
        allowed()

        when:
        service.setParticipant(SESSION_ID, caller, target, action)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession(status))
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_PARTICIPANT_EDIT_NOT_ALLOWED'
        interaction { nothingWritten() }

        where:
        status                   | action
        SessionStatus.ONGOING    | ParticipantAction.IN
        SessionStatus.COMPLETED  | ParticipantAction.IN
        SessionStatus.CANCELLED  | ParticipantAction.IN
        SessionStatus.ONGOING    | ParticipantAction.OUT
        SessionStatus.CANCELLED  | ParticipantAction.OUT
    }

    def "a target who is not a member of the group is 409 SESSION_TARGET_NOT_GROUP_MEMBER, for IN and OUT"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, action)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        groupService.isGroupActive(GROUP_ID) >> true
        groupService.canManageMembers(GROUP_ID, caller) >> true
        userService.getActiveUserIds([caller]) >> ([caller] as Set)
        1 * groupService.isGroupMember(GROUP_ID, target) >> false
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_TARGET_NOT_GROUP_MEMBER'
        interaction { nothingWritten() }

        where:
        action << [ParticipantAction.IN, ParticipantAction.OUT]
    }

    def "a deactivated target member is 409 SESSION_TARGET_NOT_GROUP_MEMBER, for IN and OUT"() {
        when:
        service.setParticipant(SESSION_ID, caller, target, action)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        groupService.isGroupActive(GROUP_ID) >> true
        groupService.canManageMembers(GROUP_ID, caller) >> true
        groupService.isGroupMember(GROUP_ID, target) >> true
        userService.getActiveUserIds([caller]) >> ([caller] as Set)
        1 * userService.getActiveUserIds([target]) >> ([] as Set)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_TARGET_NOT_GROUP_MEMBER'
        interaction { nothingWritten() }

        where:
        action << [ParticipantAction.IN, ParticipantAction.OUT]
    }

    def "the session row is read under the write lock, never through a plain findById"() {
        given:
        allowed()

        when:
        service.setParticipant(SESSION_ID, caller, target, ParticipantAction.IN)

        then:
        1 * sessionRepository.findByIdForUpdate(SESSION_ID) >> Optional.of(groupSession())
        0 * sessionRepository.findById(_)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(SESSION_ID, target) >> Optional.empty()
        1 * sessionParticipantRepository.saveAndFlush(_) >> { it[0] }
    }
}
