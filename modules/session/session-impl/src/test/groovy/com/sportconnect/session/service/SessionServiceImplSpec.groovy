package com.sportconnect.session.service

import com.sportconnect.common.attributes.AttributeGroup
import com.sportconnect.common.attributes.AttributeSchema
import com.sportconnect.common.attributes.node.StringAttribute
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.group.api.dto.GroupResponse
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.location.api.dto.LocationResponse
import com.sportconnect.location.api.service.LocationService
import com.sportconnect.session.access.SessionDetailGate
import com.sportconnect.session.access.SessionGate
import com.sportconnect.session.access.SessionShareGate
import com.sportconnect.session.api.dto.CancelSessionRequest
import com.sportconnect.session.api.dto.CreateSessionRequest
import com.sportconnect.session.api.dto.FeeType
import com.sportconnect.session.api.dto.GroupAudience
import com.sportconnect.session.api.dto.ParticipantStatus
import com.sportconnect.session.api.dto.RejectParticipantRequest
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.api.dto.ShareSessionRequest
import com.sportconnect.session.api.dto.SessionType
import com.sportconnect.session.api.dto.StartTimeFilter
import com.sportconnect.session.api.dto.UpdateSessionRequest
import com.sportconnect.session.api.event.SessionCommentCreatedEvent
import com.sportconnect.session.api.event.SessionGroupCancelledEvent
import com.sportconnect.session.api.event.SessionGroupCreatedEvent
import com.sportconnect.session.api.event.SessionCommentLikeRemovedEvent
import com.sportconnect.session.api.event.SessionCommentLikedEvent
import com.sportconnect.session.api.event.SessionInvitationCreatedEvent
import com.sportconnect.session.api.event.SessionLikeRemovedEvent
import com.sportconnect.session.api.event.SessionLikedEvent
import com.sportconnect.session.api.event.SessionShareCreatedEvent
import com.sportconnect.session.api.event.SessionJoinRequestApprovedEvent
import com.sportconnect.session.api.event.SessionJoinRequestCreatedEvent
import com.sportconnect.session.api.event.SessionJoinRequestRejectedEvent
import com.sportconnect.session.api.event.SessionParticipantJoinedEvent
import com.sportconnect.session.api.event.SessionParticipantLeftEvent
import com.sportconnect.session.entity.Session
import com.sportconnect.session.entity.SessionOutboxEvent
import com.sportconnect.session.entity.SessionParticipant
import com.sportconnect.session.repository.SessionOutboxEventRepository
import com.sportconnect.session.repository.SessionParticipantRepository
import com.sportconnect.session.repository.SessionRepository
import com.sportconnect.social.post.api.dto.CommentResponse
import com.sportconnect.social.post.api.dto.CreateCommentRequest
import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.service.CommentService
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.sport.api.dto.SportResponse
import com.sportconnect.sport.api.dto.UserSportProfileResponse
import com.sportconnect.sport.api.service.SportService
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserFriendService
import com.sportconnect.user.api.service.UserService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.ApplicationEventPublisher
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Pageable
import org.springframework.data.domain.Sort
import spock.lang.Specification
import spock.lang.Subject

import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

class SessionServiceImplSpec extends Specification {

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
    // SESSION-23: real filter + mapper â€” the filter is pure logic with its own spec, and the
    // size check needs a real serializer. Existing create/update tests pass no attributes, so
    // sportService.getSessionAttributeSchemaRaw is never hit; the attributes-path tests stub it.
    ObjectMapper objectMapper = new ObjectMapper()

    @Subject
    SessionServiceImpl sessionService = new SessionServiceImpl(
            sessionRepository, sessionParticipantRepository, groupService, locationService, userService,
            userFriendService, sportService, userSportProfileService, postService, commentService, sessionGate,
            sessionDetailGate, sessionShareGate, sessionOutboxEventRepository, sessionOutboxWriter,
            new SessionAttributeResolver(sportService, objectMapper),
            new GroupSessionRecipients(groupService, sessionParticipantRepository, userService),
            eventPublisher, new SqlZoneResolver({ null }))

    def basketballLocation = LocationResponse.builder().id(1L).sportId(1L).name("Court").build()
    def tennisLocation = LocationResponse.builder().id(2L).sportId(2L).name("Tennis Court").build()

    /** SESSION-65: the instant the leave tests pin the service clock to. */
    static final Instant LEAVE_NOW = Instant.parse("2026-11-17T12:00:00Z")

    def setup() {
        sessionService.clock = Clock.fixed(LEAVE_NOW, ZoneOffset.UTC)
        // SESSION-10/A17: every createSession call creates a companion SESSION_POST first â€” a
        // lenient default so tests that aren't specifically about this behavior don't each need
        // to stub it themselves, same convention as stubBatchEnrichment().
        postService.createSessionPost(_, _) >> 999L
        // SESSION-21: joinSession/leaveSession/approveParticipant now resolve the participant's
        // display name for the system comment's content. Same lenient-default rationale â€” the
        // tests that actually care about the name stub it themselves in their then-block.
        userService.getUserSummariesByIds(_) >> [:]
        // A7: createSession now resolves a caller-supplied sportId to check it is still active.
        // Lenient default for the same reason as above â€” 40+ createSession tests pass a sportId
        // without caring about sport status; the one test that does care overrides this.
        sportService.requireActiveSportById(_) >> SportResponse.builder().id(1L).name("Basketball").isActive(true).build()
        // SESSION-GROUP-1: a group session's create and cancel look up the group's members and which of the people to tell are
        // active. Lenient empty defaults (nobody to tell) for the tests that are not about the notification; the ones that are
        // stub both themselves.
        groupService.getMemberUserIds(_) >> []
        userService.getActiveUserIds(_) >> ([] as Set)
    }

    private void stubBatchEnrichment() {
        userService.getUserSummariesByIds(_) >> [:]
        sportService.getActiveSportsByIds(_) >> [:]
        locationService.getLocationsByIds(_) >> [1L: basketballLocation]
        sessionParticipantRepository.countBySessionIdsAndStatus(_, _) >> []
        sessionParticipantRepository.findBySessionIdInAndUserId(_, _) >> []
        postService.getSessionPostLikeInfo(_, _) >> [:]
    }

    def "createSession creates a standalone session open to any user"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L)
                .locationId(1L)
                .locationNote("Court 3")
                .scheduledStart(Instant.now().plusSeconds(86400))
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).locationNote("Court 3").scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s ->
            s.sessionType == SessionType.STANDALONE && s.groupId == null && s.locationNote == "Court 3" &&
                    s.isPublic == true
        }) >> saved
        0 * groupService._
        interaction { stubBatchEnrichment() }
        result.sessionType == SessionType.STANDALONE
        result.locationNote == "Court 3"
    }

    def "createSession lets the creator make a standalone session private"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).isPublic(false).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId).sportId(1L)
                .locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).isPublic(false).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.groupId == null && s.isPublic == false }) >> saved
        interaction { stubBatchEnrichment() }
        result.isPublic == false
    }

    // ── SESSION-100: the announcement is requested only for a SCHEDULED, standalone, public session ────────

    def "SESSION-100 createSession of a complete public standalone session requests its announcement"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).build()
        def saved = Session.builder().id(7L).sessionType(SessionType.STANDALONE).createdBy(userId).sportId(1L)
                .locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).isPublic(true).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_ as Session) >> saved
        1 * eventPublisher.publishEvent({ it instanceof SessionAnnouncementRequested && it.sessionId() == 7L })
        interaction { stubBatchEnrichment() }
    }

    def "SESSION-100 createSession requests no announcement for a #why session"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).build()
        def saved = Session.builder().id(7L).sessionType(SessionType.STANDALONE).createdBy(userId).sportId(1L)
                .groupId(groupId).locationId(1L).scheduledStart(request.scheduledStart).status(status).isPublic(isPublic).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_ as Session) >> saved
        0 * eventPublisher.publishEvent({ it instanceof SessionAnnouncementRequested })
        interaction { stubBatchEnrichment() }

        where:
        why         | status                   | isPublic | groupId
        'PREPARING' | SessionStatus.PREPARING  | true     | null
        'private'   | SessionStatus.SCHEDULED  | false    | null
        'group'     | SessionStatus.SCHEDULED  | false    | 5L
    }

    def "SESSION-100 scheduleSession requests the announcement of a public standalone session that becomes SCHEDULED"() {
        given:
        def userId = UUID.randomUUID()
        def start = Instant.parse("2026-12-01T10:00:00Z")
        def session = preparingSession(userId, [locationId: 1L, feeType: FeeType.FREE, scheduledEndAt: start.plusSeconds(3600), isPublic: isPublic])

        when:
        sessionService.scheduleSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save(_ as Session) >> session
        (isPublic ? 1 : 0) * eventPublisher.publishEvent({ it instanceof SessionAnnouncementRequested && it.sessionId() == 1L })
        interaction { stubBatchEnrichment() }

        where:
        isPublic << [true, false]
    }

    def "createSession keeps a standalone session public when isPublic is omitted or true"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).isPublic(sent).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId).sportId(1L)
                .locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).isPublic(true).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.isPublic == true }) >> saved
        interaction { stubBatchEnrichment() }

        where:
        sent << [null, true]
    }

    def "createSession ignores isPublic for a group-linked session: it is never public"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session").groupId(5L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).isPublic(true).build()
        def group = GroupResponse.builder().id(5L).sportId(1L).build()
        def saved = Session.builder().id(2L).groupId(5L).sessionType(SessionType.GROUP_RECURRING).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).isPublic(false).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> group
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.groupId == 5L && s.isPublic == false }) >> saved
        interaction { stubBatchEnrichment() }
    }

    def "createSession rejects a standalone session without a sportId"() {
        given:
        def request = CreateSessionRequest.builder().title("Test session").locationId(1L).scheduledStart(Instant.now()).build()

        when:
        sessionService.createSession(UUID.randomUUID(), request)

        then:
        thrown(BadRequestException)
        0 * sessionRepository.save(_)
    }

    def "createSession requires group membership for a group-linked session (SESSION-GROUP-1: not owner/admin)"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .groupId(5L).locationId(1L).scheduledStart(Instant.now()).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> false
        0 * groupService.canManageMembers(*_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'
        0 * sessionRepository.save(_)
    }

    def "createSession inherits sportId from the group when omitted"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .groupId(5L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()
        def group = GroupResponse.builder().id(5L).sportId(1L).build()
        def saved = Session.builder().id(2L).groupId(5L).sessionType(SessionType.GROUP_RECURRING)
                .createdBy(userId).sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> group
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.sportId == 1L && s.sessionType == SessionType.GROUP_RECURRING }) >> saved
        interaction { stubBatchEnrichment() }
        result.sportId == 1L
    }

    def "createSession auto-joins the creator for a standalone session"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_) >> saved
        1 * sessionParticipantRepository.saveAll({ List participants ->
            participants.size() == 1 && participants[0].sessionId == 1L &&
                    participants[0].userId == userId && participants[0].status == ParticipantStatus.JOINED
        })
        interaction { stubBatchEnrichment() }
    }

    def "createSession auto-joins the creator for a group-linked session too (SESSION-GROUP-1)"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .groupId(5L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()
        def group = GroupResponse.builder().id(5L).sportId(1L).build()
        def saved = Session.builder().id(2L).groupId(5L).sessionType(SessionType.GROUP_RECURRING)
                .createdBy(userId).sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> group
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.isPublic == false }) >> saved
        1 * sessionParticipantRepository.saveAll({ List participants ->
            participants.size() == 1 && participants[0].userId == userId && participants[0].status == ParticipantStatus.JOINED
        })
        interaction { stubBatchEnrichment() }
    }

    def "createSession pre-creates INVITED rows for inviteeIds, deduped and excluding the creator's own id"() {
        given:
        def userId = UUID.randomUUID()
        def inviteeA = UUID.randomUUID()
        def inviteeB = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .inviteeIds([inviteeA, inviteeB, inviteeA, userId])
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_) >> saved
        1 * sessionParticipantRepository.saveAll({ List participants ->
            def invited = participants.findAll { it.status == ParticipantStatus.INVITED }
            def joined = participants.findAll { it.status == ParticipantStatus.JOINED }
            participants.size() == 3 &&
                    joined.size() == 1 && joined[0].userId == userId &&
                    invited.size() == 2 &&
                    invited*.userId.toSet() == [inviteeA, inviteeB].toSet()
        })
        interaction { stubBatchEnrichment() }
    }

    def "createSession writes a session.invitation.created outbox row per invitee, with the invitee as recipient"() {
        given:
        def userId = UUID.randomUUID()
        def inviteeA = UUID.randomUUID()
        def inviteeB = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .inviteeIds([inviteeA, inviteeB])
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_) >> saved
        1 * sessionParticipantRepository.saveAll(_)
        interaction { stubBatchEnrichment() }
        2 * sessionOutboxWriter.build("session.invitation.created", { SessionInvitationCreatedEvent e ->
            [inviteeA, inviteeB].contains(e.recipientUserId)
        }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List<SessionOutboxEvent> events -> events.size() == 2 })
    }

    def "createSession rejects a caller-supplied sportId naming a deactivated sport"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()

        when:
        sessionService.createSession(userId, request)

        then: "a deactivated sport is indistinguishable from a missing one (A7)"
        1 * sportService.requireActiveSportById(1L) >> { throw new ResourceNotFoundException("Sport", "id", 1L) }
        0 * locationService.getLocation(_)

        and: "nothing is persisted"
        0 * sessionRepository.save(_)

        and:
        thrown(ResourceNotFoundException)
    }

    def "createSession accepts a group-inherited sportId without re-checking sport status"() {
        given: "a group session with no sportId on the request, so it inherits the group's"
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .groupId(5L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()
        def group = GroupResponse.builder().id(5L).sportId(1L).build()
        def saved = Session.builder().id(3L).groupId(5L).sessionType(SessionType.GROUP_RECURRING)
                .createdBy(userId).sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.createSession(userId, request)

        then: "no sport-status lookup happens â€” createGroup already guarantees it (A7)"
        0 * sportService.requireActiveSportById(_)

        and:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> group
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_ as Session) >> saved
        interaction { stubBatchEnrichment() }
    }

    // -- SESSION-GROUP-1: a member creates a custom group session, with an audience ---------------------------------------

    private Session savedGroupSession(UUID creator, GroupAudience audience, Long groupId = 5L, List<UUID> chosen = null) {
        Session.builder().id(2L).groupId(groupId).sessionType(SessionType.GROUP_RECURRING).createdBy(creator)
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .status(SessionStatus.SCHEDULED).groupAudience(audience).groupAudienceUserIds(chosen).build()
    }

    private CreateSessionRequest.CreateSessionRequestBuilder groupRequest() {
        CreateSessionRequest.builder().title("Test session").groupId(5L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400))
    }

    def "createSession uses the group's sport and ignores a sportId sent for a group session"() {
        given:
        def userId = UUID.randomUUID()
        def request = groupRequest().sportId(9L).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        0 * sportService.requireActiveSportById(_)
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.sportId == 1L }) >> savedGroupSession(userId, GroupAudience.ALL_MEMBERS)
        interaction { stubBatchEnrichment() }
    }

    def "createSession falls back to the sent sportId (checked active) for a group that has no sport, and 400s when there is none"() {
        given:
        def userId = UUID.randomUUID()

        when: "the group has no sport and the request names one"
        sessionService.createSession(userId, groupRequest().sportId(1L).build())

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).build()
        1 * sportService.requireActiveSportById(1L) >> SportResponse.builder().id(1L).isActive(true).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.sportId == 1L }) >> savedGroupSession(userId, GroupAudience.ALL_MEMBERS)
        interaction { stubBatchEnrichment() }

        when: "the group has no sport and the request names none"
        sessionService.createSession(userId, groupRequest().build())

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).build()
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_SPORT_REQUIRED'
        0 * sessionRepository.save(_)
    }

    def "createSession auto approve defaults to true for a group session, false for a standalone one, and an explicit value wins"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.createSession(userId, request)

        then:
        (request.groupId != null ? 1 : 0) * groupService.isGroupMember(5L, userId) >> true
        (request.groupId != null ? 1 : 0) * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.autoApprove == expected }) >> savedGroupSession(userId, null)
        interaction { stubBatchEnrichment() }

        where:
        request                                                          | expected
        groupRequest().build()                                           | true
        groupRequest().autoApprove(false).build()                        | false
        CreateSessionRequest.builder().title("T").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).build()  | false
        CreateSessionRequest.builder().title("T").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).autoApprove(true).build() | true
    }

    def "createSession with no audience notifies every other active member of the group with session.group.created and stores ALL_MEMBERS"() {
        given:
        def userId = UUID.randomUUID()
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()
        def deactivated = UUID.randomUUID()
        def saved = savedGroupSession(userId, GroupAudience.ALL_MEMBERS)

        when:
        sessionService.createSession(userId, groupRequest().build())

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.groupAudience == GroupAudience.ALL_MEMBERS && s.groupAudienceUserIds == null }) >> saved
        1 * groupService.getMemberUserIds(5L) >> [userId, a, b, deactivated]
        1 * userService.getActiveUserIds({ Collection c -> (c as Set) == ([a, b, deactivated] as Set) }) >> ([a, b] as Set)
        1 * sessionOutboxWriter.build("session.group.created", { SessionGroupCreatedEvent e ->
            e.sessionId == 2L && e.actorId == userId && e.recipientUserId == a && e.groupId == 5L }) >> new SessionOutboxEvent()
        1 * sessionOutboxWriter.build("session.group.created", { SessionGroupCreatedEvent e ->
            e.sessionId == 2L && e.actorId == userId && e.recipientUserId == b && e.groupId == 5L }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 2 })
        0 * sessionParticipantRepository.saveAll({ List l -> l.any { it.status == ParticipantStatus.INVITED } })
        interaction { stubBatchEnrichment() }
    }

    def "createSession with a SPECIFIC audience stores the chosen members and notifies only them, never the creator, never an INVITED row"() {
        given:
        def userId = UUID.randomUUID()
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()
        def other = UUID.randomUUID()
        def saved = savedGroupSession(userId, GroupAudience.SPECIFIC, 5L, [a, b])
        def request = groupRequest().audience(GroupAudience.SPECIFIC).audienceUserIds([a, b, a, userId]).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        2 * groupService.getMemberUserIds(5L) >> [userId, a, b, other]
        // The chosen members go on the session itself: distinct, without the creator, in the order given.
        1 * sessionRepository.save({ Session s -> s.groupAudience == GroupAudience.SPECIFIC && s.groupAudienceUserIds == [a, b] }) >> saved
        1 * userService.getActiveUserIds({ Collection c -> (c as Set) == ([a, b] as Set) }) >> ([a, b] as Set)
        1 * sessionOutboxWriter.build("session.group.created", { SessionGroupCreatedEvent e -> e.recipientUserId == a }) >> new SessionOutboxEvent()
        1 * sessionOutboxWriter.build("session.group.created", { SessionGroupCreatedEvent e -> e.recipientUserId == b }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 2 })
        0 * sessionParticipantRepository.saveAll({ List l -> l.any { it.status == ParticipantStatus.INVITED } })
        interaction { stubBatchEnrichment() }
    }

    def "createSession refuses a SPECIFIC audience that names someone who is not a member of the group"() {
        given:
        def userId = UUID.randomUUID()
        def a = UUID.randomUUID()
        def stranger = UUID.randomUUID()
        def request = groupRequest().audience(GroupAudience.SPECIFIC).audienceUserIds([a, stranger]).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * groupService.getMemberUserIds(5L) >> [userId, a]
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_AUDIENCE_NOT_MEMBER'
        e.errorParams.count == 1L
        0 * sessionRepository.save(_)
        0 * sessionOutboxEventRepository.saveAll(_)
    }

    def "createSession refuses a SPECIFIC audience with nobody to notify (null, empty, or only the creator)"() {
        given:
        def userId = UUID.randomUUID()
        def request = groupRequest().audience(GroupAudience.SPECIFIC).audienceUserIds(ids(userId)).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_AUDIENCE_REQUIRED'
        0 * sessionRepository.save(_)

        where:
        ids << [{ UUID u -> null }, { UUID u -> [] }, { UUID u -> [u] }]
    }

    def "createSession puts no cap on a SPECIFIC audience"() {
        given:
        def userId = UUID.randomUUID()
        def chosen = (1..60).collect { UUID.randomUUID() }
        def request = groupRequest().audience(GroupAudience.SPECIFIC).audienceUserIds(chosen).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        2 * groupService.getMemberUserIds(5L) >> ([userId] + chosen)
        1 * sessionRepository.save({ Session s -> s.groupAudienceUserIds.size() == 60 }) >> savedGroupSession(userId, GroupAudience.SPECIFIC, 5L, chosen)
        interaction { stubBatchEnrichment() }
        noExceptionThrown()
    }

    def "createSession ignores audienceUserIds when the audience is ALL_MEMBERS, and ignores the audience for a standalone session"() {
        given:
        def userId = UUID.randomUUID()
        def stranger = UUID.randomUUID()

        when: "ALL_MEMBERS with a list"
        sessionService.createSession(userId, groupRequest().audience(GroupAudience.ALL_MEMBERS).audienceUserIds([stranger]).build())

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> GroupResponse.builder().id(5L).sportId(1L).build()
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.groupAudienceUserIds == null }) >> savedGroupSession(userId, GroupAudience.ALL_MEMBERS)
        interaction { stubBatchEnrichment() }

        when: "a standalone session with an audience"
        sessionService.createSession(userId, CreateSessionRequest.builder().title("T").sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).audience(GroupAudience.SPECIFIC).audienceUserIds([stranger]).build())

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.groupAudience == null && s.groupAudienceUserIds == null }) >> Session.builder().id(3L).sessionType(SessionType.STANDALONE)
                .createdBy(userId).sportId(1L).locationId(1L).scheduledStart(Instant.now()).status(SessionStatus.SCHEDULED).build()
        0 * groupService._
        interaction { stubBatchEnrichment() }
    }

    // -- SESSION-GROUP-1: who may change a group session, and who is told when it is cancelled -----------------------------

    def "cancelSession lets the creator of a group session cancel it while still a member, without asking for a manager role"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(userId).status(SessionStatus.SCHEDULED).build()

        when:
        def result = sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.isGroupMember(5L, userId) >> true
        0 * groupService.canManageMembers(*_)
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> []
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.CANCELLED
    }

    def "cancelSession refuses the creator of a group session once they have left the group, unless they manage it"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(userId).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.isGroupMember(5L, userId) >> false
        1 * groupService.canManageMembers(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
        0 * sessionRepository.save(_)
        0 * sessionOutboxEventRepository.saveAll(_)
    }

    def "cancelSession lets a group owner or admin who did not create the session cancel it"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        0 * groupService.isGroupMember(*_)
        1 * groupService.canManageMembers(5L, userId) >> true
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> []
        interaction { stubBatchEnrichment() }
    }

    def "cancelSession of a group session tells the audience and the joined players, never the actor, with session.group.cancelled"() {
        given:
        def actor = UUID.randomUUID()
        def member = UUID.randomUUID()
        def player = UUID.randomUUID()
        def deactivated = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(actor).status(SessionStatus.SCHEDULED)
                .groupAudience(GroupAudience.ALL_MEMBERS).build()

        when:
        sessionService.cancelSession(1L, actor, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.isGroupMember(5L, actor) >> true
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        1 * groupService.getMemberUserIds(5L) >> [actor, member, deactivated]
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, [ParticipantStatus.JOINED]) >> [
                SessionParticipant.builder().userId(actor).build(), SessionParticipant.builder().userId(player).build()]
        1 * userService.getActiveUserIds({ Collection c -> (c as Set) == ([member, player, deactivated] as Set) }) >> ([member, player] as Set)
        1 * sessionOutboxWriter.build("session.group.cancelled", { SessionGroupCancelledEvent e ->
            e.sessionId == 1L && e.actorId == actor && e.recipientUserId == member && e.groupId == 5L }) >> new SessionOutboxEvent()
        1 * sessionOutboxWriter.build("session.group.cancelled", { SessionGroupCancelledEvent e ->
            e.recipientUserId == player }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 2 })
        interaction { stubBatchEnrichment() }
    }

    def "cancelSession of a SPECIFIC-audience session tells only the chosen members who are still in the group"() {
        given:
        def actor = UUID.randomUUID()
        def stays = UUID.randomUUID()
        def left = UUID.randomUUID()
        def notChosen = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(actor).status(SessionStatus.SCHEDULED)
                .groupAudience(GroupAudience.SPECIFIC).groupAudienceUserIds([stays, left]).build()

        when:
        sessionService.cancelSession(1L, actor, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.isGroupMember(5L, actor) >> true
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        1 * groupService.getMemberUserIds(5L) >> [actor, stays, notChosen]
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, [ParticipantStatus.JOINED]) >> []
        1 * userService.getActiveUserIds({ Collection c -> (c as Set) == ([stays] as Set) }) >> ([stays] as Set)
        1 * sessionOutboxWriter.build("session.group.cancelled", { SessionGroupCancelledEvent e -> e.recipientUserId == stays }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 1 })
        interaction { stubBatchEnrichment() }
    }

    def "cancelSession of a regular group session reports its (group, day) so the next day can be queued; a custom or standalone one reports nothing"() {
        given:
        def userId = UUID.randomUUID()
        def day = java.time.LocalDate.of(2026, 11, 20)
        def session = Session.builder().id(1L).groupId(groupId).createdBy(userId).status(SessionStatus.SCHEDULED)
                .recurrenceId(recurrenceId).occurrenceDate(recurrenceId != null ? day : null).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        (groupId != null ? 1 : 0) * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        _ * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> []
        (reports ? 1 : 0) * eventPublisher.publishEvent({ e ->
            e instanceof GroupSessionGenerationEvents.RegularSessionsEnded &&
                    e.days() == [new GroupSessionGenerationEvents.GroupDay(5L, day)] })
        interaction { stubBatchEnrichment() }

        where:
        groupId | recurrenceId | reports
        5L      | 7L           | true
        5L      | null         | false
        null    | null         | false
    }

    def "cancelSession of a standalone session tells nobody through the group events"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        0 * groupService._
        0 * sessionOutboxEventRepository.saveAll(_)
        interaction { stubBatchEnrichment() }
    }

    def "createSession rejects a locationId whose sport doesn't match"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(2L).scheduledStart(Instant.now()).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(2L) >> tennisLocation
        thrown(BadRequestException)
        0 * sessionRepository.save(_)
    }

    // --- SESSION-23: session attributes ---

    /** One live STRING attribute at path {@code match/note}. */
    private static AttributeSchema sessionSchema() {
        AttributeSchema.builder().groups([
                AttributeGroup.builder().key("match").label(["en": "Match"]).isAvailable(true)
                        .attributes([
                                StringAttribute.builder().key("note").label(["en": "Note"])
                                        .isAvailable(true).build()
                        ]).build()
        ]).build()
    }

    def "createSession filters submitted attributes against the sport session schema and persists the survivors"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .attributes(["match/note": "bring water", "match/unknown": "x"])
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).attributes(["match/note": "bring water"]).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * sportService.getSessionAttributeSchemaRaw(1L) >> sessionSchema()
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.attributes == ["match/note": "bring water"] }) >> saved
        interaction { stubBatchEnrichment() }
        result.attributes == ["match/note": "bring water"]
    }

    def "createSession without attributes never fetches the session schema and leaves attributes null"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.createSession(userId, request)

        then:
        0 * sportService.getSessionAttributeSchemaRaw(_)
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.attributes == null }) >> saved
        interaction { stubBatchEnrichment() }
    }

    def "createSession rejects attributes whose filtered form exceeds the 4KB cap"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .attributes(["match/note": "x" * 5000])
                .build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * sportService.getSessionAttributeSchemaRaw(1L) >> sessionSchema()
        1 * locationService.getLocation(1L) >> basketballLocation
        thrown(BadRequestException)
        0 * sessionRepository.save(_)
    }

    def "updateSession replaces the stored attributes map wholesale, not merged"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .attributes(["match/note": "old", "match/gone": "y"]).build()
        def request = UpdateSessionRequest.builder().attributes(["match/note": "new"]).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sportService.getSessionAttributeSchemaRaw(1L) >> sessionSchema()
        1 * sessionRepository.save({ Session s -> s.attributes == ["match/note": "new"] }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession with null attributes leaves the stored map untouched and never fetches the schema"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .attributes(["match/note": "keep"]).build()
        def request = UpdateSessionRequest.builder().title("New title").build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        0 * sportService.getSessionAttributeSchemaRaw(_)
        1 * sessionRepository.save({ Session s -> s.attributes == ["match/note": "keep"] }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession with an explicit empty attributes map clears them"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .attributes(["match/note": "old"]).build()
        def request = UpdateSessionRequest.builder().attributes([:]).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sportService.getSessionAttributeSchemaRaw(1L) >> sessionSchema()
        1 * sessionRepository.save({ Session s -> s.attributes == [:] }) >> session
        interaction { stubBatchEnrichment() }
    }

    /** SESSION-40 (scope addition): member-only regardless of the group's own public/private
     * flag — widened from the previous GroupService.getGroup delegation, which only gated a
     * private group. */
    def "getGroupSessions requires group membership, regardless of the group's public/private flag"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getGroupSessions(5L, userId, pageable)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findByGroupId(5L, pageable) >> new PageImpl([])
    }

    def "getGroupSessions rejects a non-member without querying sessions"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getGroupSessions(5L, userId, pageable)

        then:
        1 * groupService.isGroupMember(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'
        0 * sessionRepository.findByGroupId(*_)
    }

    // -- SESSION-GROUP-12: a group's sessions by status (today, later, history) --------------------------------------

    def "getGroupSessions keeps every status and the caller's own paging and sort"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10, Sort.by("title"))

        when:
        sessionService.getGroupSessions(5L, userId, pageable)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findByGroupId(5L, pageable) >> new PageImpl([])
    }

    def "the group list endpoints refuse a non-member before any query or validation"() {
        given:
        def userId = UUID.randomUUID()

        when:
        call.call(sessionService, userId)

        then:
        1 * groupService.isGroupMember(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'
        0 * sessionRepository._

        where:
        call << [
                { SessionServiceImpl s, UUID u -> s.getGroupTodaySessions(5L, u, [], "UTC", PageRequest.of(0, 10)) },
                { SessionServiceImpl s, UUID u -> s.getGroupLaterSessions(5L, u, [SessionStatus.ONGOING], "UTC", PageRequest.of(0, 10)) },
                { SessionServiceImpl s, UUID u -> s.getGroupHistoryDates(5L, u, [], null, 0, "Not/AZone") },
                { SessionServiceImpl s, UUID u -> s.getGroupHistorySessions(5L, u, LocalDate.now(), [], "UTC", PageRequest.of(0, 10)) }
        ]
    }

    def "getGroupTodaySessions asks for today's [start, end of day) in the viewer's zone with the fixed order and a capped page"() {
        given:
        def userId = UUID.randomUUID()
        def callerPage = PageRequest.of(1, 500, Sort.by("title").descending())

        when:
        sessionService.getGroupTodaySessions(5L, userId, [SessionStatus.ONGOING, SessionStatus.SCHEDULED], zone, callerPage)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findGroupSessionsToday(5L, [SessionStatus.ONGOING, SessionStatus.SCHEDULED],
                Instant.parse(dayStart), Instant.parse(dayEnd),
                SessionStatus.ONGOING, SessionStatus.SCHEDULED, SessionStatus.PREPARING, SessionStatus.COMPLETED,
                { Pageable p -> p.pageNumber == 1 && p.pageSize == 100 && p.sort.unsorted }) >> new PageImpl([])

        where:
        zone                | dayStart               | dayEnd
        "UTC"               | "2026-11-17T00:00:00Z" | "2026-11-18T00:00:00Z"
        "Asia/Ho_Chi_Minh"  | "2026-11-16T17:00:00Z" | "2026-11-17T17:00:00Z"
    }

    def "getGroupTodaySessions reads today in the viewer's zone, not the server's (it is already the 18th in Ho Chi Minh)"() {
        given:
        sessionService.clock = Clock.fixed(Instant.parse("2026-11-17T20:00:00Z"), ZoneOffset.UTC)
        def userId = UUID.randomUUID()

        when:
        sessionService.getGroupTodaySessions(5L, userId, [SessionStatus.ONGOING], "Asia/Ho_Chi_Minh", PageRequest.of(0, 50))

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findGroupSessionsToday(5L, _, Instant.parse("2026-11-17T17:00:00Z"),
                Instant.parse("2026-11-18T17:00:00Z"), *_) >> new PageImpl([])
    }

    def "getGroupTodaySessions serves all five statuses and refuses none or an empty list"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        sessionService.getGroupTodaySessions(5L, userId, SessionStatus.values().toList(), "UTC", PageRequest.of(0, 50))

        then:
        1 * sessionRepository.findGroupSessionsToday(5L, SessionStatus.values().toList(), *_) >> new PageImpl([])

        when:
        sessionService.getGroupTodaySessions(5L, userId, statuses, "UTC", PageRequest.of(0, 50))

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findGroupSessionsToday(*_)

        where:
        statuses << [null, []]
    }

    def "getGroupTodaySessions rejects an invalid viewerZoneId"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        sessionService.getGroupTodaySessions(5L, userId, [SessionStatus.ONGOING], "Not/AZone", PageRequest.of(0, 50))

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findGroupSessionsToday(*_)
    }

    def "getGroupLaterSessions asks from the start of tomorrow in the viewer's zone, soonest first, the caller's sort ignored"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getGroupLaterSessions(5L, userId, [SessionStatus.PREPARING, SessionStatus.CANCELLED], zone,
                PageRequest.of(2, 10, Sort.by("title")))

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findGroupSessionsLater(5L, [SessionStatus.PREPARING, SessionStatus.CANCELLED],
                Instant.parse(from), { Pageable p -> p.pageNumber == 2 && p.pageSize == 10 && p.sort.unsorted }) >> new PageImpl([])

        where:
        zone               | from
        "UTC"              | "2026-11-18T00:00:00Z"
        "Asia/Ho_Chi_Minh" | "2026-11-17T17:00:00Z"
    }

    def "getGroupLaterSessions serves only PREPARING, SCHEDULED and CANCELLED"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        sessionService.getGroupLaterSessions(5L, userId, statuses, "UTC", PageRequest.of(0, 20))

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findGroupSessionsLater(*_)

        where:
        statuses << [null, [], [SessionStatus.ONGOING], [SessionStatus.SCHEDULED, SessionStatus.COMPLETED]]
    }

    def "getGroupHistoryDates reads the 30 days that end yesterday, groups in the viewer's zone and says what lies before"() {
        given:
        def userId = UUID.randomUUID()

        when:
        def result = sessionService.getGroupHistoryDates(5L, userId, [SessionStatus.COMPLETED], null, 30, zone)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findGroupHistoryDateCounts(5L, ["COMPLETED"], zone, Instant.parse(windowStart),
                Instant.parse(windowEnd)) >> [stubDateCount(LocalDate.of(2026, 11, 16), 2L), stubDateCount(LocalDate.of(2026, 11, 3), 1L)]
        1 * sessionRepository.existsGroupSessionEndingBefore(5L, [SessionStatus.COMPLETED], Instant.parse(windowStart)) >> true
        result.dates*.date == [LocalDate.of(2026, 11, 16), LocalDate.of(2026, 11, 3)]
        result.dates*.count == [2L, 1L]
        result.hasMore
        result.nextBefore == LocalDate.of(2026, 10, 18)

        where:
        zone               | windowStart            | windowEnd
        "UTC"              | "2026-10-18T00:00:00Z" | "2026-11-17T00:00:00Z"
        "Asia/Ho_Chi_Minh" | "2026-10-17T17:00:00Z" | "2026-11-16T17:00:00Z"
    }

    def "getGroupHistoryDates pages back from the cursor and reports an empty window with nothing older"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        def result = sessionService.getGroupHistoryDates(5L, userId, [SessionStatus.COMPLETED, SessionStatus.CANCELLED],
                LocalDate.of(2026, 10, 18), 30, "UTC")

        then:
        1 * sessionRepository.findGroupHistoryDateCounts(5L, ["COMPLETED", "CANCELLED"], "UTC",
                Instant.parse("2026-09-18T00:00:00Z"), Instant.parse("2026-10-18T00:00:00Z")) >> []
        1 * sessionRepository.existsGroupSessionEndingBefore(5L, _, Instant.parse("2026-09-18T00:00:00Z")) >> false
        result.dates.isEmpty()
        !result.hasMore
        result.nextBefore == LocalDate.of(2026, 9, 18)
    }

    def "getGroupHistoryDates never reads past today, and cuts the window to 90 days"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        sessionService.getGroupHistoryDates(5L, userId, [SessionStatus.COMPLETED], LocalDate.of(2027, 1, 1), 1000, "UTC")

        then:
        1 * sessionRepository.findGroupHistoryDateCounts(5L, _, "UTC",
                Instant.parse("2026-08-19T00:00:00Z"), Instant.parse("2026-11-17T00:00:00Z")) >> []
        1 * sessionRepository.existsGroupSessionEndingBefore(*_) >> false
    }

    def "getGroupHistoryDates rejects a bad status list or days"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        sessionService.getGroupHistoryDates(5L, userId, statuses, null, days, "UTC")

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findGroupHistoryDateCounts(*_)

        where:
        statuses                                         | days
        null                                             | 30
        []                                               | 30
        [SessionStatus.SCHEDULED]                        | 30
        [SessionStatus.COMPLETED, SessionStatus.ONGOING] | 30
        [SessionStatus.COMPLETED]                        | 0
        [SessionStatus.COMPLETED]                        | -5
    }

    def "getGroupHistorySessions asks for one end date as the viewer's day, newest end first, the caller's sort ignored"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getGroupHistorySessions(5L, userId, LocalDate.of(2026, 11, 16), [SessionStatus.CANCELLED], zone,
                PageRequest.of(1, 5, Sort.by("title")))

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * sessionRepository.findGroupSessionsEndingOn(5L, [SessionStatus.CANCELLED], Instant.parse(dayStart),
                Instant.parse(dayEnd), { Pageable p -> p.pageNumber == 1 && p.pageSize == 5 && p.sort.unsorted }) >> new PageImpl([])

        where:
        zone               | dayStart               | dayEnd
        "UTC"              | "2026-11-16T00:00:00Z" | "2026-11-17T00:00:00Z"
        "Asia/Ho_Chi_Minh" | "2026-11-15T17:00:00Z" | "2026-11-16T17:00:00Z"
    }

    def "getGroupHistorySessions refuses today, a later date and a bad status list"() {
        given:
        def userId = UUID.randomUUID()
        groupService.isGroupMember(5L, userId) >> true

        when:
        sessionService.getGroupHistorySessions(5L, userId, date, statuses, "UTC", PageRequest.of(0, 20))

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findGroupSessionsEndingOn(*_)

        where:
        date                       | statuses
        LocalDate.of(2026, 11, 17) | [SessionStatus.COMPLETED]
        LocalDate.of(2026, 11, 20) | [SessionStatus.COMPLETED]
        LocalDate.of(2026, 11, 16) | []
        LocalDate.of(2026, 11, 16) | [SessionStatus.ONGOING]
    }

    // -- SESSION-GROUP-12: a list shows a group session only while the caller is a member of the active group --------

    def "the caller's own session lists are limited to their active groups, asked once per request"() {
        given:
        def userId = UUID.randomUUID()

        when:
        call.call(sessionService, userId)

        then:
        1 * groupService.getActiveGroupIdsForMember(userId) >> [5L, 9L]
        1 * sessionRepository."$repoMethod"(*_) >> { args -> assert args[args.size() - 2] == [5L, 9L]; new PageImpl([]) }

        where:
        repoMethod                  | call
        'findUpcomingSessions'      | { SessionServiceImpl s, UUID u -> s.getUpcomingSessions(u, null, null, null, PageRequest.of(0, 20)) }
        'findUpcomingSessionsByDate' | { SessionServiceImpl s, UUID u -> s.getUpcomingSessions(u, LocalDate.of(2026, 9, 20), null, null, PageRequest.of(0, 20)) }
        'findUpcomingSessions'      | { SessionServiceImpl s, UUID u -> s.getRequestedSessions(u, PageRequest.of(0, 20)) }
        'findHistorySessionsByDate' | { SessionServiceImpl s, UUID u -> s.getSessionHistory(u, LocalDate.of(2026, 9, 14), null, 7L, PageRequest.of(0, 20)) }
    }

    def "getSessionHistoryDates is limited to the caller's active groups too"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getSessionHistoryDates(userId, 5, null, null, 7L)

        then:
        1 * groupService.getActiveGroupIdsForMember(userId) >> [5L, 9L]
        1 * sessionRepository.findHistoryDateCounts(_, userId, _, _, _, 7L, [5L, 9L], 6) >> []
    }

    def "a caller in no active group gets the never-matching sentinel, not an empty IN list"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getUpcomingSessions(userId, null, null, null, PageRequest.of(0, 20))

        then:
        1 * groupService.getActiveGroupIdsForMember(userId) >> groupIds
        1 * sessionRepository.findUpcomingSessions(*_) >> { args -> assert args[6] == [-1L]; new PageImpl([]) }

        where:
        groupIds << [[], null]
    }

    def "updateSession allows the creator of a standalone session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING).build()
        def request = UpdateSessionRequest.builder().title("New title").build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.title == "New title" }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession switches a PREPARING standalone session to private, and tells the thread"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [isPublic: true, postId: 77L])
        def request = UpdateSessionRequest.builder().isPublic(false).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        userService.getUserSummariesByIds([userId]) >> [(userId): summaryOf(userId, "Alex")]
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.isPublic == false }) >> session
        1 * commentService.createSystemSessionComments({ List l ->
            l.size() == 1 && l[0].systemCode == SystemCode.SESSION_VISIBILITY_CHANGED &&
                    l[0].systemParams == [name: "Alex", old: "public", new: "private"] })
        interaction { stubBatchEnrichment() }
        1 * sessionOutboxWriter.record("session.details.updated", _)
    }

    def "updateSession leaves visibility alone when isPublic is not sent"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [isPublic: false])
        def request = UpdateSessionRequest.builder().title("New title").build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.isPublic == false && s.title == "New title" }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession ignores isPublic for a group-linked session"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [groupId: 5L, isPublic: false])
        def request = UpdateSessionRequest.builder().isPublic(true).title("New title").build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * groupService.canManageMembers(5L, userId) >> true
        1 * sessionRepository.save({ Session s -> s.isPublic == false }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession rejects a visibility change once the session is no longer PREPARING"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [status: SessionStatus.SCHEDULED, isPublic: true])

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().isPublic(false).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PREPARING'
        0 * sessionRepository.save(_)
    }

    def "updateSession rejects a non-creator for a standalone session"() {
        given:
        def session = Session.builder().id(1L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.updateSession(1L, UUID.randomUUID(), UpdateSessionRequest.builder().build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_CREATOR_REQUIRED'
    }

    def "updateSession for a group-linked session requires canManageMembers"() {
        given:
        def session = Session.builder().id(1L).groupId(5L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()
        def userId = UUID.randomUUID()

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * groupService.canManageMembers(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
    }

    def "cancelSession rejects cancelling a completed session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.COMPLETED).build()

        when:
        sessionService.cancelSession(1L, userId, CancelSessionRequest.builder().build())

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_CANCELLABLE'
        0 * sessionRepository.save(_)
        0 * eventPublisher.publishEvent({ it instanceof SessionAnnouncementsEnded })
    }

    def "cancelSession rejects cancelling an already-cancelled session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.CANCELLED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_CANCELLABLE'
        0 * sessionRepository.save(_)
    }

    def "cancelSession sets status/reason/cancelledBy/cancelledAt for the creator of a standalone session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.SCHEDULED).build()
        def request = CancelSessionRequest.builder().reason("Rained out").build()

        when:
        def result = sessionService.cancelSession(1L, userId, request)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s ->
            s.status == SessionStatus.CANCELLED &&
            s.cancelReason == "Rained out" &&
            s.cancelledBy == userId &&
            s.cancelledAt != null
        }) >> { Session s -> s }
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.CANCELLED
        result.cancelReason == "Rained out"
    }

    def "SESSION-114 cancelSession lets the host of a #status standalone session cancel it when nobody else has JOINED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(status).build()

        when:
        def result = sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(1L, ParticipantStatus.JOINED, userId) >> false
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.CANCELLED }) >> { Session s -> s }
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.CANCELLED

        where:
        status << [SessionStatus.PREPARING, SessionStatus.SCHEDULED]
    }

    def "SESSION-114 cancelSession refuses a standalone session another user has JOINED, with SESSION_CANCEL_HAS_PARTICIPANTS and nothing written"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(1L, ParticipantStatus.JOINED, userId) >> true
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_CANCEL_HAS_PARTICIPANTS'
        0 * sessionRepository.save(_)
        0 * sessionOutboxEventRepository.saveAll(_)
        0 * eventPublisher.publishEvent({ it instanceof SessionAnnouncementsEnded })
    }

    def "SESSION-114 cancelSession counts only JOINED rows: the check asks for JOINED and excludes the host, so INVITED and REQUESTED rows never block"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        // the one read the rule makes: JOINED only, and the host's own row is left out
        1 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(1L, ParticipantStatus.JOINED, userId) >> false
        0 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(_, { it != ParticipantStatus.JOINED }, _)
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        interaction { stubBatchEnrichment() }
    }

    def "SESSION-114 cancelSession refuses an ONGOING standalone session with SESSION_NOT_CANCELLABLE, before looking at the players"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.ONGOING).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_CANCELLABLE'
        e.errorParams.status == 'ONGOING'
        0 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(*_)
        0 * sessionRepository.save(_)
    }

    def "SESSION-114 cancelSession leaves a group session alone: ONGOING can still be cancelled and joined players do not block it"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(7L).createdBy(userId).status(SessionStatus.ONGOING).build()

        when:
        def result = sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.isGroupMember(7L, userId) >> true
        0 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(*_)
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> []
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.CANCELLED
    }

    def "SESSION-114 cancelSession refuses a non-host of a standalone session with SESSION_CREATOR_REQUIRED before the player check"() {
        given:
        def host = UUID.randomUUID()
        def stranger = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(host).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, stranger, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_CREATOR_REQUIRED'
        0 * sessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(*_)
    }

    def "SESSION-113 cancelSession asks, after the commit, for the removal of the cancelled session's announcement post"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionRepository.save(_ as Session) >> { Session s -> s }
        1 * eventPublisher.publishEvent({ it instanceof SessionAnnouncementsEnded && it.sessionIds() == [1L] })
        interaction { stubBatchEnrichment() }
    }

    // SESSION-GROUP-12: a cancelled session always has an end time (its start when it had none).
    def "cancelSession gives a session without a duration an end equal to its start, and keeps an end it has"() {
        given:
        def userId = UUID.randomUUID()
        def start = Instant.parse("2026-11-25T10:00:00Z")
        def end = Instant.parse("2026-11-25T12:00:00Z")
        def noEnd = Session.builder().id(1L).createdBy(userId).status(SessionStatus.PREPARING).scheduledStart(start).build()
        def withEnd = Session.builder().id(2L).createdBy(userId).status(SessionStatus.SCHEDULED).scheduledStart(start).scheduledEndAt(end).build()

        when:
        sessionService.cancelSession(1L, userId, null)
        sessionService.cancelSession(2L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(noEnd)
        1 * sessionRepository.findByIdForUpdate(2L) >> Optional.of(withEnd)
        2 * sessionRepository.save(_) >> { Session s -> s }
        interaction { stubBatchEnrichment() }
        noEnd.scheduledEndAt == start
        withEnd.scheduledEndAt == end
    }

    def "cancelSession for a group-linked session requires canManageMembers"() {
        given:
        def session = Session.builder().id(1L).groupId(5L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()
        def userId = UUID.randomUUID()

        when:
        sessionService.cancelSession(1L, userId, null)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.canManageMembers(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
        0 * sessionRepository.save(_)
    }

    /** SESSION-40: getSession is now gated via SessionDetailGate.require — a null resource
     * (session not found) throws NotFoundException from that default method, not this service's
     * own previous ResourceNotFoundException. */
    def "getSession throws NotFoundException when missing"() {
        given:
        def callerId = UUID.randomUUID()

        when:
        sessionService.getSession(99L, callerId)

        then:
        1 * sessionRepository.findById(99L) >> Optional.empty()
        1 * sessionDetailGate.require(null, callerId, _, _, _, _) >> { throw new NotFoundException("SESSION_NOT_FOUND", "Session not found", null) }
        thrown(NotFoundException)
    }

    def "getSession throws ForbiddenException when the gate denies visibility"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).sportId(1L).locationId(1L).groupId(5L).isPublic(false).build()

        when:
        sessionService.getSession(1L, callerId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, _, _, _, _) >> { throw new ForbiddenException("SESSION_FORBIDDEN", "You don't have access to this session", null) }
        thrown(ForbiddenException)
    }

    def "getSession populates callerParticipation from the caller's own SessionParticipant row"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).sportId(1L).locationId(1L).build()
        def ownRow = SessionParticipant.builder().id(9L).sessionId(1L).userId(callerId)
                .status(ParticipantStatus.REQUESTED).build()
        stubBatchEnrichment()

        when:
        def response = sessionService.getSession(1L, callerId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdInAndUserId([1L], callerId) >> [ownRow]
        response.callerParticipation.status == ParticipantStatus.REQUESTED
        response.callerParticipation.id == 9L
        // Caller's own identity is already known client-side â€” not re-enriched here.
        response.callerParticipation.userFullName == null
    }

    def "getSession leaves callerParticipation null when the caller has no row for that session"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).sportId(1L).locationId(1L).build()
        stubBatchEnrichment()

        when:
        def response = sessionService.getSession(1L, callerId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdInAndUserId([1L], callerId) >> []
        response.callerParticipation == null
    }

    def "joinSession rejects joining a cancelled session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).status(SessionStatus.CANCELLED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        0 * groupService._
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_CANCELLED'
        0 * sessionParticipantRepository.save(_)
    }

    def "joinSession requires group membership for a group-linked session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * groupService.isGroupMember(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'
        0 * sessionParticipantRepository.save(_)
    }

    def "joinSession is open for a standalone session, joining instantly when autoApprove is true"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(true).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        0 * groupService._
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.JOINED }) >> { SessionParticipant p -> p }
    }

    // ---- SESSION-69: a private standalone session

    def "joinSession refuses a stranger on a private standalone session, before anything is written"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).isPublic(false).autoApprove(true).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_FORBIDDEN'
        0 * sessionParticipantRepository.save(_)
        0 * sessionOutboxWriter.record(*_)
        0 * commentService._
    }

    def "joinSession on a private session tells a stranger nothing else: not even that it is cancelled"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).isPublic(false).status(SessionStatus.CANCELLED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_FORBIDDEN'
    }

    def "joinSession refuses someone who LEFT (or was rejected) a private session"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).isPublic(false).autoApprove(true).build()
        def left = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.LEFT).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(left)
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_FORBIDDEN'
        0 * sessionParticipantRepository.save(_)
    }

    def "joinSession lets an invitee accept a private session (INVITED resolves straight to JOINED)"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).isPublic(false).autoApprove(false).build()
        def invited = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.INVITED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        // read twice: the visibility check, then the join itself
        2 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(invited)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.JOINED }) >> invited
        noExceptionThrown()
    }

    def "joinSession does not look at visibility for a public standalone session: no extra participant read"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).isPublic(true).autoApprove(true).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.JOINED }) >> { SessionParticipant p -> p }
    }

    def "joinSession flips an existing LEFT row back to JOINED when autoApprove is true instead of inserting a duplicate"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(true).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.LEFT).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.id == 9L && p.status == ParticipantStatus.JOINED }) >> existing
    }

    def "joinSession puts a non-invited joiner into REQUESTED when autoApprove is false"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(false).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.REQUESTED }) >> { SessionParticipant p -> p }
    }

    def "joinSession resolves an INVITED row straight to JOINED even when autoApprove is false"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(false).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.INVITED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.id == 9L && p.status == ParticipantStatus.JOINED }) >> existing
    }

    def "joinSession writes a session.join_request.created outbox row, recipient is the organizer, when autoApprove is false"() {
        given:
        def organizerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(organizerId).autoApprove(false).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        1 * sessionParticipantRepository.save(_) >> { SessionParticipant p -> p }
        1 * sessionOutboxWriter.record("session.join_request.created", { SessionJoinRequestCreatedEvent e ->
            e.actorId == userId && e.recipientUserId == organizerId
        })
    }

    def "joinSession writes a session.participant.joined outbox row when autoApprove is true"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(true).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        1 * sessionParticipantRepository.save(_) >> { SessionParticipant p -> p }
        1 * sessionOutboxWriter.record("session.participant.joined", { SessionParticipantJoinedEvent e ->
            e.actorId == userId
        })
    }

    def "joinSession writes a session.participant.joined outbox row when an INVITED row resolves to JOINED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(false).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.INVITED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save(_) >> existing
        1 * sessionOutboxWriter.record("session.participant.joined", _ as SessionParticipantJoinedEvent)
    }

    def "joinSession does not re-fire session.join_request.created when the caller is already REQUESTED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(false).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.REQUESTED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save(_) >> existing
        0 * sessionOutboxWriter.record(_, _)
    }

    def "joinSession is a no-op when the caller is already JOINED, autoApprove false"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(false).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        0 * sessionParticipantRepository.save(_)
        0 * sessionOutboxWriter.record(_, _)
    }

    def "joinSession is a no-op when the caller is already JOINED, autoApprove true"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).autoApprove(true).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        0 * sessionParticipantRepository.save(_)
        0 * sessionOutboxWriter.record(_, _)
    }

    def "leaveSession rejects when the caller has no participant row at all"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PARTICIPANT'
    }

    def "leaveSession rejects a row that's already LEFT"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.LEFT).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PARTICIPANT'
        0 * sessionParticipantRepository.save(_)
    }

    def "leaveSession flips a JOINED row to LEFT and writes a session.participant.left outbox row"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).scheduledStart(LEAVE_NOW.plusSeconds(3600)).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
        // SESSION-19: the only one of leaveSession's three source states that notifies anyone.
        1 * sessionOutboxWriter.record("session.participant.left", { SessionParticipantLeftEvent e ->
            e.sessionId == 1L && e.actorId == userId
        })
    }

    def "leaveSession doubles as decline, flipping an INVITED row to LEFT"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.INVITED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
        // SESSION-19: declining an invite notifies nobody â€” no one was counting on this person.
        0 * sessionOutboxWriter.record(_, _)
    }

    def "leaveSession doubles as cancelling my own request, flipping a REQUESTED row to LEFT"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.REQUESTED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
        // SESSION-19: cancelling one's own pending request notifies nobody, same reasoning.
        0 * sessionOutboxWriter.record(_, _)
    }

    // ---- SESSION-65: a JOINED participant may leave only until 15 minutes before the start ----

    private Session leaveSessionStartingIn(long seconds, SessionStatus status = SessionStatus.SCHEDULED, Long groupId = null) {
        Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).groupId(groupId).status(status)
                .scheduledStart(LEAVE_NOW.plusSeconds(seconds)).build()
    }

    def "leaveSession lets a JOINED participant leave exactly 15 minutes before the start"() {
        given:
        def userId = UUID.randomUUID()
        def session = leaveSessionStartingIn(15 * 60)
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
    }

    def "leaveSession refuses a JOINED participant one second after the cutoff with SESSION_LEAVE_TOO_LATE and the cutoff instant"() {
        given:
        def userId = UUID.randomUUID()
        def session = leaveSessionStartingIn(15 * 60 - 1)
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_LEAVE_TOO_LATE'
        e.errorParams == [cutoffAt: LEAVE_NOW.minusSeconds(1).toString()]
        // nothing is written: no row change, no event, no system comment
        0 * sessionParticipantRepository.save(_)
        0 * sessionOutboxWriter.record(_, _)
        0 * commentService.createSystemSessionComment(*_)
        existing.status == ParticipantStatus.JOINED
    }

    def "leaveSession refuses a JOINED participant in a #status session that is past the cutoff"() {
        given:
        def userId = UUID.randomUUID()
        def session = leaveSessionStartingIn(-3600, status)
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        thrown(ConflictException)
        0 * sessionParticipantRepository.save(_)

        where:
        status << SessionStatus.values().toList()
    }

    def "leaveSession applies the same cutoff to a group session"() {
        given:
        def userId = UUID.randomUUID()
        def session = leaveSessionStartingIn(60, SessionStatus.SCHEDULED, 5L)
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_LEAVE_TOO_LATE'
    }

    def "leaveSession still lets an #status row go after the cutoff: declining and cancelling a request are not leaving a place"() {
        given:
        def userId = UUID.randomUUID()
        def session = leaveSessionStartingIn(-3600, SessionStatus.ONGOING)
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(status).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing

        where:
        status << [ParticipantStatus.INVITED, ParticipantStatus.REQUESTED]
    }

    def "leaveSession rejects the creator of a standalone session, even though they're auto-JOINED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(null).createdBy(userId).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        0 * sessionParticipantRepository._
        thrown(BadRequestException)
    }

    def "leaveSession allows a group-linked session's creator to leave if they joined like a normal member"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(userId).scheduledStart(LEAVE_NOW.plusSeconds(3600)).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.JOINED).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.LEFT }) >> existing
    }

    def "getSessionParticipants defaults to JOINED, after the detail gate, when status is omitted"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getSessionParticipants(1L, callerId, null, pageable)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, "SESSION_NOT_FOUND", _, "SESSION_FORBIDDEN", _) >> session
        1 * sessionParticipantRepository.findBySessionIdAndStatus(1L, ParticipantStatus.JOINED, pageable) >> new PageImpl([])
    }

    def "getSessionParticipants reads nothing when the detail gate refuses (a private session, a stranger)"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).isPublic(false).build()

        when:
        sessionService.getSessionParticipants(1L, callerId, null, PageRequest.of(0, 10))

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, _, _, _, _) >> {
            throw new ForbiddenException("SESSION_FORBIDDEN", "You don't have access to this session", null) }
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_FORBIDDEN'
        0 * sessionParticipantRepository.findBySessionIdAndStatus(*_)
        0 * userService._
    }

    def "getSessionParticipants is 404 for a missing session"() {
        when:
        sessionService.getSessionParticipants(1L, UUID.randomUUID(), null, PageRequest.of(0, 10))

        then:
        1 * sessionRepository.findById(1L) >> Optional.empty()
        1 * sessionDetailGate.require(null, _, _, _, _, _) >> {
            throw new NotFoundException("SESSION_NOT_FOUND", "Session not found", null) }
        thrown(NotFoundException)
        0 * sessionParticipantRepository.findBySessionIdAndStatus(*_)
    }

    def "getSessionParticipants gates a non-JOINED status the same as cancelSession/updateSession"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getSessionParticipants(1L, callerId, ParticipantStatus.REQUESTED, pageable)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, _, _, _, _) >> session
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_CREATOR_REQUIRED'
        0 * sessionParticipantRepository.findBySessionIdAndStatus(*_)
    }

    def "getSessionParticipants allows the creator to view a non-JOINED status"() {
        given:
        def callerId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getSessionParticipants(1L, callerId, ParticipantStatus.REQUESTED, pageable)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, callerId, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdAndStatus(1L, ParticipantStatus.REQUESTED, pageable) >> new PageImpl([])
    }

    def "approveParticipant transitions a REQUESTED row to JOINED"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.REQUESTED).build()

        when:
        sessionService.approveParticipant(1L, callerId, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save({ SessionParticipant p -> p.status == ParticipantStatus.JOINED }) >> participant
    }

    def "approveParticipant writes both session.join_request.approved (to the requester) and session.participant.joined (fan-out) outbox rows"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.REQUESTED).build()

        when:
        sessionService.approveParticipant(1L, callerId, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save(_) >> participant
        1 * sessionOutboxWriter.record("session.join_request.approved", { SessionJoinRequestApprovedEvent e ->
            e.actorId == callerId && e.recipientUserId == userId
        })
        1 * sessionOutboxWriter.record("session.participant.joined", { SessionParticipantJoinedEvent e ->
            e.actorId == userId
        })
    }

    def "approveParticipant rejects when no REQUESTED row exists"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.approveParticipant(1L, callerId, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        def e = thrown(ResourceNotFoundException)
        e.errorCode == 'SESSION_JOIN_REQUEST_NOT_FOUND'
        0 * sessionParticipantRepository.save(_)
    }

    def "approveParticipant rejects an INVITED row â€” only the invitee's own joinSession call resolves it"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.INVITED).build()

        when:
        sessionService.approveParticipant(1L, callerId, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(participant)
        def e = thrown(ResourceNotFoundException)
        e.errorCode == 'SESSION_JOIN_REQUEST_NOT_FOUND'
        0 * sessionParticipantRepository.save(_)
    }

    def "approveParticipant rejects for a cancelled session"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.CANCELLED).build()

        when:
        sessionService.approveParticipant(1L, callerId, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_CANCELLED'
        0 * sessionParticipantRepository.findBySessionIdAndUserId(_, _)
    }

    def "rejectParticipant transitions a REQUESTED row to LEFT and persists the optional reason"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.REQUESTED).build()
        def request = RejectParticipantRequest.builder().reason("Session is full").build()

        when:
        sessionService.rejectParticipant(1L, callerId, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save({ SessionParticipant p ->
            p.status == ParticipantStatus.LEFT && p.rejectReason == "Session is full"
        }) >> participant
    }

    def "rejectParticipant writes a session.join_request.rejected outbox row with the reason, recipient is the requester"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(callerId).status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(ParticipantStatus.REQUESTED).build()
        def request = RejectParticipantRequest.builder().reason("Session is full").build()

        when:
        sessionService.rejectParticipant(1L, callerId, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save(_) >> participant
        1 * sessionOutboxWriter.record("session.join_request.rejected", { SessionJoinRequestRejectedEvent e ->
            e.actorId == callerId && e.recipientUserId == userId && e.reason == "Session is full"
        })
    }

    def "rejectParticipant for a group-linked session requires canManageMembers"() {
        given:
        def callerId = UUID.randomUUID()
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(5L).createdBy(UUID.randomUUID()).status(SessionStatus.SCHEDULED).build()

        when:
        sessionService.rejectParticipant(1L, callerId, userId, null)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * groupService.canManageMembers(5L, callerId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
        0 * sessionParticipantRepository.findBySessionIdAndUserId(_, _)
    }

    // SESSION-25 â€” discoverSessions' full param list, in the order SessionRepository.findDiscoverSessions
    // declares them: statuses, sportIds, callerId, joinedStatus, lowerBound, title, locationId, feeType,
    // maxFeeAmountVnd, dayStart, dayEnd, startTimeBeforeOrEqual, startTimeAfterOrEqual, zoneOffsetSeconds,
    // minOpenSlots, pageable. Every test here stubs an empty PageImpl (mapToResponses short-circuits on
    // an empty list, so no batch-enrichment stub is needed) and asserts only on the query construction,
    // matching the pre-existing tests' own style.

    def "discoverSessions with no sportId filter queries across all the caller's active sports, defaulting statuses"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, null, null, null, null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [
                UserSportProfileResponse.builder().sportId(1L).build(),
                UserSportProfileResponse.builder().sportId(2L).build()
        ]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L, 2L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions with a sportId the caller has an active profile for narrows to that sport"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 2L, null, null, null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [
                UserSportProfileResponse.builder().sportId(1L).build(),
                UserSportProfileResponse.builder().sportId(2L).build()
        ]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [2L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions returns an empty page without querying when the sportId isn't one of the caller's active sports"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        def result = sessionService.discoverSessions(callerId, 99L, null, null, null, null, null, null, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        0 * sessionRepository.findDiscoverSessions(*_)
        result.totalElements == 0
    }

    def "discoverSessions returns an empty page without querying when the caller has zero active sport profiles"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        def result = sessionService.discoverSessions(callerId, null, null, null, null, null, null, null, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> []
        0 * sessionRepository.findDiscoverSessions(*_)
        result.totalElements == 0
    }

    def "discoverSessions passes an explicit status list through unchanged when it contains no ONGOING"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null,
                [SessionStatus.SCHEDULED], pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.SCHEDULED], [1L], callerId, ParticipantStatus.JOINED,
                [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    /** SESSION-37 â€” ONGOING is never a 400 (unlike a genuinely invalid value), but it's stripped
     * out of an explicit list before querying, whether or not other values survive alongside it. */
    def "discoverSessions strips ONGOING out of an explicit status list that has other values surviving"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null,
                [SessionStatus.SCHEDULED, SessionStatus.ONGOING], pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.SCHEDULED], [1L], callerId, ParticipantStatus.JOINED,
                [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    /** SESSION-37 â€” stripping ONGOING out of a status list containing only ONGOING falls back to
     * the default list, the same as an omitted/empty status param â€” never an empty result. */
    def "discoverSessions falls back to the default status list when stripping ONGOING empties an explicit list"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null,
                [SessionStatus.ONGOING], pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId, ParticipantStatus.JOINED,
                [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions forwards title/locationId/minOpenSlots/feeType/maxFeeAmountVnd filters"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, "Sunday", [5L], 2, FeeType.FIXED, 100000L,
                date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, "Sunday", true, [5L], FeeType.FIXED, 100000L,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, 2, pageable) >> new PageImpl([])
    }

    /** 2026-09-22 â€” locationId widened from single-value to multi-value, OR-combined, matching
     * getSessionDiscoverDateCounts' own shape (which shipped it first). */
    def "discoverSessions passes hasLocationIds=false and a sentinel when locationId is omitted"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions passes hasLocationIds=true and multiple values when several are given"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, [5L, 6L], null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, true, [5L, 6L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions given a date but no viewerZoneId computes a UTC dayStart/dayEnd range"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(3)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions given a date and viewerZoneId computes the dayStart/dayEnd range in that zone, not UTC"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(3)
        def zone = ZoneId.of("America/New_York")

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null,
                "America/New_York", null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(zone).toInstant(),
                date.plusDays(1).atStartOfDay(zone).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions rejects an invalid viewerZoneId"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null,
                LocalDate.now(), null, null, "Not/AZone", null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        thrown(BadRequestException)
        0 * sessionRepository.findDiscoverSessions(*_)
    }

    def "discoverSessions maps startTimeFilter AFTER_OR_EQUAL to the startTimeAfterOrEqual param and passes a non-null zoneOffsetSeconds"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def time = LocalTime.of(18, 0)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date,
                StartTimeFilter.AFTER_OR_EQUAL, time, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, time.toSecondOfDay(), { it != null }, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions maps startTimeFilter BEFORE_OR_EQUAL to the startTimeBeforeOrEqual param"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def time = LocalTime.of(9, 0)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date,
                StartTimeFilter.BEFORE_OR_EQUAL, time, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                time.toSecondOfDay(), null, { it != null }, null, pageable) >> new PageImpl([])
    }

    /** Pre-existing flake found while verifying SESSION-38 (unrelated to that ticket's own
     * changes): {@code date} must be "future" relative to {@code zone}'s own "today", not the
     * JVM's â€” computing it from {@code LocalDate.now()} (the JVM's default zone, Asia/Bangkok on
     * this deployment) intermittently landed on the *same* calendar day as Tokyo's "today"
     * whenever the JVM zone's wall-clock time was late enough that Tokyo (2 hours ahead) had
     * already rolled to the next date, tripping SESSION-37's date==today clamp and breaking this
     * test's hardcoded dayStart expectation. Deriving {@code date} from {@code zone} itself makes
     * this deterministic regardless of the JVM's own zone. */
    def "discoverSessions with a startTimeFilter passes the viewerZoneId's current offset, not the JVM's"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def time = LocalTime.of(9, 0)
        def zone = ZoneId.of("Asia/Tokyo")
        def date = LocalDate.now(zone).plusDays(1)
        def expectedOffsetSeconds = zone.getRules().getOffset(Instant.now()).getTotalSeconds()

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date,
                StartTimeFilter.BEFORE_OR_EQUAL, time, "Asia/Tokyo", null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(zone).toInstant(),
                date.plusDays(1).atStartOfDay(zone).toInstant(),
                time.toSecondOfDay(), null, expectedOffsetSeconds, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions strips the caller-supplied Pageable sort before querying"() {
        given:
        def callerId = UUID.randomUUID()
        def sortedPageable = PageRequest.of(1, 5, Sort.by("title").ascending())
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null, null, sortedPageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null,
                PageRequest.of(1, 5)) >> new PageImpl([])
    }

    // â”€â”€ SESSION-37: date's clamp/floor behavior â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // dayStart can no longer be asserted as an exact precomputed instant for "today"/past cases
    // (it's derived from Instant.now() at call time) â€” these use a loose bound instead, same
    // style as the existing zoneOffsetSeconds "{ it != null }" matchers above.

    def "discoverSessions with date == today floors dayStart at now() instead of today's own start-of-day"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now(ZoneId.of("UTC"))
        def beforeCall = Instant.now()

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                { Instant dayStart -> !dayStart.isBefore(beforeCall) && dayStart.isBefore(date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant()) },
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions with a past date silently clamps to today's semantics, not a 400"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def today = LocalDate.now(ZoneId.of("UTC"))
        def pastDate = today.minusDays(10)
        def beforeCall = Instant.now()

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, pastDate, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                { Instant dayStart -> !dayStart.isBefore(beforeCall) },
                today.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions with a future date uses the plain full-day start, not now()"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now(ZoneId.of("UTC")).plusDays(5)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date, null, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    // â”€â”€ SESSION-37: startTimeFilter/startTime independence â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    def "discoverSessions given startTime without startTimeFilter defaults the direction to AFTER_OR_EQUAL"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def time = LocalTime.of(9, 0)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date,
                null, time, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, time.toSecondOfDay(), { it != null }, null, pageable) >> new PageImpl([])
    }

    def "discoverSessions given startTimeFilter without startTime has no effect"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)
        def date = LocalDate.now().plusDays(1)

        when:
        sessionService.discoverSessions(callerId, 1L, null, null, null, null, null, date,
                StartTimeFilter.AFTER_OR_EQUAL, null, null, null, pageable)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED], [1L], callerId,
                ParticipantStatus.JOINED, [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], null, null, false, [-1L], null, null,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, null, null, null, pageable) >> new PageImpl([])
    }

    // â”€â”€ SESSION-39: getSessionDiscoverDateCounts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    def "getSessionDiscoverDateCounts with no dates given defaults to today plus the next 7 days"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))
        def expectedDateStrings = (0..7).collect { today.plusDays(it).toString() }

        when:
        def result = sessionService.getSessionDiscoverDateCounts(
                callerId, 1L, null, null, null, null, null, null, null, null, null, null)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverDateCounts(
                [SessionStatus.PREPARING.name(), SessionStatus.SCHEDULED.name()], [1L], callerId,
                ParticipantStatus.JOINED.name(),
                [ParticipantStatus.JOINED.name(), ParticipantStatus.REQUESTED.name(), ParticipantStatus.INVITED.name()],
                _ as Instant, today.plusDays(8).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                expectedDateStrings, today.toString(), _ as Instant,
                null, false, [-1L], null, null, null, null, null, null, "UTC") >> []
        result.counts.size() == 8
        result.counts*.date == (0..7).collect { today.plusDays(it) }
        result.counts*.count == [0L] * 8
    }

    def "getSessionDiscoverDateCounts with explicit future dates sorts/dedupes them and backfills missing rows with zero"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))
        def d1 = today.plusDays(3)
        def d2 = today.plusDays(1)

        when:
        def result = sessionService.getSessionDiscoverDateCounts(
                callerId, 1L, null, null, null, null, null, [d1, d2, d2], null, null, null, null)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverDateCounts(
                _, [1L], callerId, _, _, d2.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                d1.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                [d2.toString(), d1.toString()], _, _,
                _, false, [-1L], _, _, _, _, _, _, "UTC") >> [stubDateCount(d2, 5L)]
        result.counts.size() == 2
        result.counts[0].date == d2
        result.counts[0].count == 5L
        result.counts[1].date == d1
        result.counts[1].count == 0L
    }

    def "getSessionDiscoverDateCounts silently drops any given date before today"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))
        def pastDate = today.minusDays(5)
        def futureDate = today.plusDays(2)

        when:
        sessionService.getSessionDiscoverDateCounts(
                callerId, 1L, null, null, null, null, null, [pastDate, futureDate], null, null, null, null)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverDateCounts(
                _, [1L], callerId, _, _, _, _, [futureDate.toString()], _, _,
                _, false, [-1L], _, _, _, _, _, _, "UTC") >> []
    }

    def "getSessionDiscoverDateCounts returns an empty counts list without querying when every given date is in the past"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))

        when:
        def result = sessionService.getSessionDiscoverDateCounts(
                callerId, 1L, null, null, null, null, null,
                [today.minusDays(1), today.minusDays(10)], null, null, null, null)

        then:
        0 * userSportProfileService.getUserProfiles(*_)
        0 * sessionRepository.findDiscoverDateCounts(*_)
        result.counts == []
    }

    def "getSessionDiscoverDateCounts backfills every effective date at zero, without querying, when sportId isn't one of the caller's active sports"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))

        when:
        def result = sessionService.getSessionDiscoverDateCounts(
                callerId, 99L, null, null, null, null, null, [today], null, null, null, null)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        0 * sessionRepository.findDiscoverDateCounts(*_)
        result.counts.size() == 1
        result.counts[0].date == today
        result.counts[0].count == 0L
    }

    def "getSessionDiscoverDateCounts backfills every effective date at zero, without querying, when the caller has zero active sport profiles"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))

        when:
        def result = sessionService.getSessionDiscoverDateCounts(
                callerId, null, null, null, null, null, null, [today], null, null, null, null)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> []
        0 * sessionRepository.findDiscoverDateCounts(*_)
        result.counts.size() == 1
        result.counts[0].count == 0L
    }

    def "getSessionDiscoverDateCounts passes hasLocationIds=true and the given values when locationId is supplied"() {
        given:
        def callerId = UUID.randomUUID()
        def today = LocalDate.now(ZoneId.of("UTC"))

        when:
        sessionService.getSessionDiscoverDateCounts(
                callerId, 1L, null, [10L, 20L], null, null, null, [today], null, null, null, null)

        then:
        1 * userSportProfileService.getUserProfiles(callerId) >> [UserSportProfileResponse.builder().sportId(1L).build()]
        1 * sessionRepository.findDiscoverDateCounts(
                _, [1L], callerId, _, _, _, _, _, _, _,
                _, true, [10L, 20L], _, _, _, _, _, _, "UTC") >> []
    }

    def "getSessionDiscoverDateCounts rejects an invalid viewerZoneId"() {
        given:
        def callerId = UUID.randomUUID()

        when:
        sessionService.getSessionDiscoverDateCounts(
                callerId, 1L, null, null, null, null, null, null, null, null, "Not/AZone", null)

        then:
        thrown(BadRequestException)
        0 * userSportProfileService.getUserProfiles(*_)
        0 * sessionRepository.findDiscoverDateCounts(*_)
    }

    def "getJoinedSessions delegates to the repository for the given status"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getJoinedSessions(userId, SessionStatus.ONGOING, pageable)

        then:
        1 * sessionRepository.findJoinedSessionsByStatus(SessionStatus.ONGOING, userId, ParticipantStatus.JOINED, pageable) >> new PageImpl([])
    }

    def "getJoinedSessions with a null status queries every status in one call"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 10)

        when:
        sessionService.getJoinedSessions(userId, null, pageable)

        then:
        1 * sessionRepository.findJoinedSessions(userId, ParticipantStatus.JOINED, pageable) >> new PageImpl([])
        0 * sessionRepository.findJoinedSessionsByStatus(*_)
    }

    // SESSION-27 â€” replaces GET /sessions/mine.

    def "getUpcomingSessions with no date queries JOINED/INVITED across PREPARING/SCHEDULED/ONGOING"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getUpcomingSessions(userId, null, null, null, pageable)

        then:
        1 * sessionRepository.findUpcomingSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING],
                userId,
                [ParticipantStatus.JOINED, ParticipantStatus.INVITED],
                SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                null, [-1L], pageable) >> new PageImpl([])
        0 * sessionRepository.findUpcomingSessionsByDate(*_)
    }

    def "getUpcomingSessions strips any client-supplied sort, keeping only page/size"() {
        given:
        def userId = UUID.randomUUID()
        def sortedPageable = PageRequest.of(1, 5, Sort.by(Sort.Direction.DESC, "createdAt"))

        when:
        sessionService.getUpcomingSessions(userId, null, null, null, sortedPageable)

        then:
        1 * sessionRepository.findUpcomingSessions(*_) >> { args ->
            Pageable used = args[7]
            assert used.pageNumber == 1
            assert used.pageSize == 5
            assert used.sort.isUnsorted()
            new PageImpl([])
        }
    }

    def "getUpcomingSessions with a date but no viewerZoneId narrows to that calendar day in UTC"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 20)
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getUpcomingSessions(userId, date, null, null, pageable)

        then:
        1 * sessionRepository.findUpcomingSessionsByDate(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING],
                userId,
                [ParticipantStatus.JOINED, ParticipantStatus.INVITED],
                SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                null, [-1L], pageable) >> new PageImpl([])
        0 * sessionRepository.findUpcomingSessions(*_)
    }

    def "getUpcomingSessions with a date and viewerZoneId narrows to that calendar day in the given zone"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 20)
        def zone = ZoneId.of("America/New_York")
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getUpcomingSessions(userId, date, "America/New_York", null, pageable)

        then:
        1 * sessionRepository.findUpcomingSessionsByDate(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING],
                userId,
                [ParticipantStatus.JOINED, ParticipantStatus.INVITED],
                SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                date.atStartOfDay(zone).toInstant(),
                date.plusDays(1).atStartOfDay(zone).toInstant(),
                null, [-1L], pageable) >> new PageImpl([])
    }

    def "getUpcomingSessions rejects an invalid viewerZoneId"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 20)
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getUpcomingSessions(userId, date, "Not/AZone", null, pageable)

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findUpcomingSessionsByDate(*_)
    }

    // SESSION-42 â€” "my pending requests", reusing findUpcomingSessions unchanged.

    // SESSION-43 — optional sportId on /upcoming (null = all sports), passed through as plain equality.

    def "getUpcomingSessions passes a non-null sportId through to findUpcomingSessions"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getUpcomingSessions(userId, null, null, 7L, pageable)

        then:
        1 * sessionRepository.findUpcomingSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING],
                userId,
                [ParticipantStatus.JOINED, ParticipantStatus.INVITED],
                SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                7L, [-1L], pageable) >> new PageImpl([])
        0 * sessionRepository.findUpcomingSessionsByDate(*_)
    }

    def "getUpcomingSessions passes a non-null sportId through to findUpcomingSessionsByDate"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 20)
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getUpcomingSessions(userId, date, null, 7L, pageable)

        then:
        1 * sessionRepository.findUpcomingSessionsByDate(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING],
                userId,
                [ParticipantStatus.JOINED, ParticipantStatus.INVITED],
                SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                7L, [-1L], pageable) >> new PageImpl([])
        0 * sessionRepository.findUpcomingSessions(*_)
    }

    def "getUpcomingSessions does not consult the caller's sport profiles or SportService — sportId is plain equality"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getUpcomingSessions(userId, null, null, 7L, PageRequest.of(0, 20))

        then:
        1 * sessionRepository.findUpcomingSessions(*_) >> new PageImpl([])
        0 * sportService._
        0 * userSportProfileService._
    }

    def "getRequestedSessions passes a null sportId (no sport filter on /requested)"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getRequestedSessions(userId, PageRequest.of(0, 20))

        then:
        1 * sessionRepository.findUpcomingSessions(_, userId, [ParticipantStatus.REQUESTED], _, _, null, _, _) >>
                new PageImpl([])
    }

    def "getRequestedSessions queries REQUESTED-only across PREPARING/SCHEDULED/ONGOING"() {
        given:
        def userId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getRequestedSessions(userId, pageable)

        then:
        1 * sessionRepository.findUpcomingSessions(
                [SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING],
                userId,
                [ParticipantStatus.REQUESTED],
                SessionStatus.PREPARING, SessionStatus.SCHEDULED,
                null, [-1L], pageable) >> new PageImpl([])
    }

    def "getRequestedSessions strips any client-supplied sort, keeping only page/size"() {
        given:
        def userId = UUID.randomUUID()
        def sortedPageable = PageRequest.of(1, 5, Sort.by(Sort.Direction.DESC, "createdAt"))

        when:
        sessionService.getRequestedSessions(userId, sortedPageable)

        then:
        1 * sessionRepository.findUpcomingSessions(*_) >> { args ->
            Pageable used = args[7]
            assert used.pageNumber == 1
            assert used.pageSize == 5
            assert used.sort.isUnsorted()
            new PageImpl([])
        }
    }

    def "getSessionHistory queries JOINED-only across CANCELLED/COMPLETED for the given date, defaulting to UTC"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 14)
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getSessionHistory(userId, date, null, 7L, pageable)

        then:
        1 * sessionRepository.findHistorySessionsByDate(
                [SessionStatus.CANCELLED, SessionStatus.COMPLETED],
                userId, ParticipantStatus.JOINED,
                date.atStartOfDay(ZoneId.of("UTC")).toInstant(),
                date.plusDays(1).atStartOfDay(ZoneId.of("UTC")).toInstant(),
                7L, [-1L], pageable) >> new PageImpl([])
    }

    def "getSessionHistory with a viewerZoneId narrows to that calendar day in the given zone"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 14)
        def zone = ZoneId.of("America/New_York")
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getSessionHistory(userId, date, "America/New_York", 7L, pageable)

        then:
        1 * sessionRepository.findHistorySessionsByDate(
                [SessionStatus.CANCELLED, SessionStatus.COMPLETED],
                userId, ParticipantStatus.JOINED,
                date.atStartOfDay(zone).toInstant(),
                date.plusDays(1).atStartOfDay(zone).toInstant(),
                7L, [-1L], pageable) >> new PageImpl([])
    }

    def "getSessionHistory rejects an invalid viewerZoneId"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 14)
        def pageable = PageRequest.of(0, 20)

        when:
        sessionService.getSessionHistory(userId, date, "Not/AZone", 7L, pageable)

        then:
        thrown(BadRequestException)
        0 * sessionRepository.findHistorySessionsByDate(*_)
    }

    def "getSessionHistory strips any client-supplied sort, keeping only page/size"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 14)
        def sortedPageable = PageRequest.of(2, 10, Sort.by(Sort.Direction.ASC, "id"))

        when:
        sessionService.getSessionHistory(userId, date, null, 7L, sortedPageable)

        then:
        1 * sessionRepository.findHistorySessionsByDate(*_) >> { args ->
            Pageable used = args[7]
            assert used.pageNumber == 2
            assert used.pageSize == 10
            assert used.sort.isUnsorted()
            new PageImpl([])
        }
    }

    def "getSessionHistoryDates returns hasMore=false when the repository's row count is within dateCount"() {
        given:
        def userId = UUID.randomUUID()

        when:
        def result = sessionService.getSessionHistoryDates(userId, 3, null, null, 7L)

        then:
        1 * sessionRepository.findHistoryDateCounts(
                [SessionStatus.CANCELLED.name(), SessionStatus.COMPLETED.name()],
                userId, ParticipantStatus.JOINED.name(), null, "UTC", 7L, [-1L], 4) >> [
                stubDateCount(LocalDate.of(2026, 9, 14), 2L),
                stubDateCount(LocalDate.of(2026, 9, 10), 1L)
        ]
        result.dates.size() == 2
        result.dates[0].date == LocalDate.of(2026, 9, 14)
        result.dates[0].count == 2L
        !result.hasMore
    }

    def "getSessionHistoryDates returns hasMore=true and trims to dateCount when an extra row comes back"() {
        given:
        def userId = UUID.randomUUID()

        when:
        def result = sessionService.getSessionHistoryDates(userId, 2, null, null, 7L)

        then:
        1 * sessionRepository.findHistoryDateCounts(_, _, _, _, _, 7L, _, 3) >> [
                stubDateCount(LocalDate.of(2026, 9, 14), 2L),
                stubDateCount(LocalDate.of(2026, 9, 10), 1L),
                stubDateCount(LocalDate.of(2026, 9, 5), 1L)
        ]
        result.dates.size() == 2
        result.hasMore
    }

    def "getSessionHistoryDates passes the before cursor through unchanged"() {
        given:
        def userId = UUID.randomUUID()
        def before = LocalDate.of(2026, 9, 10)

        when:
        sessionService.getSessionHistoryDates(userId, 5, before, null, 7L)

        then:
        1 * sessionRepository.findHistoryDateCounts(_, userId, _, before, _, 7L, _, 6) >> []
    }

    def "getSessionHistoryDates defaults to UTC when viewerZoneId is omitted"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getSessionHistoryDates(userId, 5, null, null, 7L)

        then:
        1 * sessionRepository.findHistoryDateCounts(_, _, _, _, "UTC", 7L, _, _) >> []
    }

    def "getSessionHistoryDates passes a valid viewerZoneId through to the repository"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getSessionHistoryDates(userId, 5, null, "America/Los_Angeles", 7L)

        then:
        1 * sessionRepository.findHistoryDateCounts(_, _, _, _, "America/Los_Angeles", 7L, _, _) >> []
    }

    def "getSessionHistory passes the sportId through to findHistorySessionsByDate"() {
        given:
        def userId = UUID.randomUUID()
        def date = LocalDate.of(2026, 9, 14)

        when:
        sessionService.getSessionHistory(userId, date, null, 42L, PageRequest.of(0, 20))

        then:
        1 * sessionRepository.findHistorySessionsByDate(_, userId, _, _, _, 42L, _, _) >> new PageImpl([])
        0 * sportService._
    }

    def "getSessionHistoryDates passes the sportId through to findHistoryDateCounts"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getSessionHistoryDates(userId, 5, null, null, 42L)

        then:
        1 * sessionRepository.findHistoryDateCounts(_, userId, _, _, _, 42L, _, _) >> []
        0 * sportService._
    }

    def "getSessionHistoryDates rejects an invalid viewerZoneId"() {
        given:
        def userId = UUID.randomUUID()

        when:
        sessionService.getSessionHistoryDates(userId, 5, null, "Not/AZone", 7L)

        then:
        0 * sessionRepository.findHistoryDateCounts(*_)
        thrown(BadRequestException)
    }

    private static SessionRepository.SessionDateCountProjection stubDateCount(LocalDate date, Long count) {
        return new SessionRepository.SessionDateCountProjection() {
            LocalDate getSessionDate() { date }
            Long getCount() { count }
        }
    }

    def "createSession sets capacity/feeType/feeAmountVnd from the request"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(12).feeType(FeeType.FIXED).feeAmountVnd(50000L)
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).capacity(12).feeType(FeeType.FIXED).feeAmountVnd(50000L).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s ->
            s.capacity == 12 && s.feeType == FeeType.FIXED && s.feeAmountVnd == 50000L
        }) >> saved
        interaction { stubBatchEnrichment() }
        result.capacity == 12
        result.feeType == FeeType.FIXED
        result.feeAmountVnd == 50000L
    }

    def "createSession rejects FIXED feeType with no feeAmountVnd"() {
        given:
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now())
                .capacity(10).feeType(FeeType.FIXED).build()

        when:
        sessionService.createSession(UUID.randomUUID(), request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        thrown(BadRequestException)
        0 * sessionRepository.save(_)
    }

    def "createSession clears feeAmountVnd when feeType isn't FIXED"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(10).feeType(FeeType.FREE).feeAmountVnd(99999L)
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).capacity(10).feeType(FeeType.FREE).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.feeType == FeeType.FREE && s.feeAmountVnd == null }) >> saved
        interaction { stubBatchEnrichment() }
    }

    def "createSession sets initialSlot from the request"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(7).feeType(FeeType.FREE).initialSlot(2)
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).capacity(7).feeType(FeeType.FREE).initialSlot(2).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.initialSlot == 2 }) >> saved
        interaction { stubBatchEnrichment() }
        result.initialSlot == 2
    }

    def "createSession defaults initialSlot to 0 when omitted from the request"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(7).feeType(FeeType.FREE).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).capacity(7).feeType(FeeType.FREE).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.initialSlot == 0 }) >> saved
        interaction { stubBatchEnrichment() }
    }

    def "createSession folds initialSlot on top of the real JOINED participant count"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(7).feeType(FeeType.FREE).initialSlot(2)
                .build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).capacity(7).feeType(FeeType.FREE).initialSlot(2).build()
        def countRow = [getSessionId: { 1L }, getCount: { 1L }] as SessionParticipantRepository.SessionParticipantCount

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save(_) >> saved
        userService.getUserSummariesByIds(_) >> [:]
        sportService.getActiveSportsByIds(_) >> [:]
        locationService.getLocationsByIds(_) >> [1L: basketballLocation]
        sessionParticipantRepository.findBySessionIdInAndUserId(_, _) >> []
        postService.getSessionPostLikeInfo(_, _) >> [:]
        // 1 real JOINED row (the creator, auto-joined) + initialSlot(2) = 3.
        1 * sessionParticipantRepository.countBySessionIdsAndStatus(_, _) >> [countRow]
        result.participantCount == 3L
    }

    def "updateSession applies a partial initialSlot update"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .capacity(10).feeType(FeeType.FREE).initialSlot(0).build()
        def request = UpdateSessionRequest.builder().initialSlot(5).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.initialSlot == 5 }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession applies a partial capacity update"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .capacity(10).feeType(FeeType.FREE).build()
        def request = UpdateSessionRequest.builder().capacity(20).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.capacity == 20 }) >> session
        interaction { stubBatchEnrichment() }
    }

    // SESSION-67: one system comment per changed field of a PREPARING edit

    private Session editedSession(UUID userId) {
        Session.builder().id(1L).postId(77L).createdBy(userId).sportId(1L).locationId(1L).title("Old title")
                .scheduledStart(Instant.parse("2026-11-20T11:00:00Z")).status(SessionStatus.PREPARING)
                .capacity(10).feeType(FeeType.FREE).build()
    }

    def "updateSession writes one batch with a system comment per changed field, naming the editor"() {
        given:
        def userId = UUID.randomUUID()
        def session = editedSession(userId)
        def request = UpdateSessionRequest.builder().title("New title").capacity(20).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        userService.getUserSummariesByIds([userId]) >> [(userId): summaryOf(userId, "Alex")]
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save(_) >> session
        1 * commentService.createSystemSessionComments({ List l ->
            l*.systemCode == [SystemCode.SESSION_TITLE_CHANGED, SystemCode.SESSION_CAPACITY_CHANGED] &&
                    l.every { it.postId == 77L && it.authorUserId == userId } &&
                    l[0].systemParams == [name: "Alex", old: "Old title", new: "New title"] &&
                    l[0].content == 'Alex updated the title "New title"' &&
                    l[1].systemParams == [name: "Alex", old: "10", new: "20"] &&
                    l[1].content == 'Alex changed the capacity from "10" to "20"'
        })
        interaction { stubBatchEnrichment() }
        1 * sessionOutboxWriter.record("session.details.updated", _)
        0 * sessionOutboxWriter.record("session.comment.created", _)
    }

    def "updateSession writes no comment when the request re-sends the stored values, and still notifies"() {
        given:
        def userId = UUID.randomUUID()
        def session = editedSession(userId)
        def request = UpdateSessionRequest.builder().title("Old title").capacity(10).feeType(FeeType.FREE).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save(_) >> session
        0 * commentService.createSystemSessionComments(_)
        0 * userService.getUserSummariesByIds([userId])
        interaction { stubBatchEnrichment() }
        1 * sessionOutboxWriter.record("session.details.updated", _)
    }

    def "updateSession with an empty request writes no comment"() {
        given:
        def userId = UUID.randomUUID()
        def session = editedSession(userId)

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save(_) >> session
        0 * commentService.createSystemSessionComments(_)
        interaction { stubBatchEnrichment() }
    }

    def "updateSession bakes both location names in with one batch lookup"() {
        given:
        def userId = UUID.randomUUID()
        def session = editedSession(userId)
        def courtB = LocationResponse.builder().id(3L).sportId(1L).name("Court B").build()
        def request = UpdateSessionRequest.builder().locationId(3L).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        userService.getUserSummariesByIds([userId]) >> [(userId): summaryOf(userId, "Alex")]
        1 * locationService.getLocation(3L) >> courtB
        1 * locationService.getLocationsByIds([1L, 3L]) >> [1L: basketballLocation, 3L: courtB]
        1 * sessionRepository.save(_) >> session
        1 * commentService.createSystemSessionComments({ List l ->
            l.size() == 1 && l[0].systemCode == SystemCode.SESSION_LOCATION_CHANGED &&
                    l[0].systemParams == [name: "Alex", old: "Court", new: "Court B"]
        })
        interaction { stubBatchEnrichment() }
    }

    def "updateSession by a group admin names the admin, but the comments are authored by the session's creator"() {
        given:
        def creatorId = UUID.randomUUID()
        def adminId = UUID.randomUUID()
        def session = editedSession(creatorId)
        session.groupId = 5L
        def request = UpdateSessionRequest.builder().capacity(20).build()

        when:
        sessionService.updateSession(1L, adminId, request)

        then:
        userService.getUserSummariesByIds([adminId]) >> [(adminId): summaryOf(adminId, "Admin Ann")]
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * groupService.canManageMembers(5L, adminId) >> true
        1 * sessionRepository.save(_) >> session
        1 * commentService.createSystemSessionComments({ List l ->
            l.size() == 1 && l[0].authorUserId == creatorId && l[0].systemParams.name == "Admin Ann" &&
                    l[0].content == 'Admin Ann changed the capacity from "10" to "20"'
        })
        interaction { stubBatchEnrichment() }
    }

    def "updateSession looks up only the new location when the session had none"() {
        given:
        def userId = UUID.randomUUID()
        def session = editedSession(userId)
        session.locationId = null
        def courtB = LocationResponse.builder().id(3L).sportId(1L).name("Court B").build()
        def request = UpdateSessionRequest.builder().locationId(3L).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * locationService.getLocation(3L) >> courtB
        1 * locationService.getLocationsByIds([3L]) >> [3L: courtB]
        1 * sessionRepository.save(_) >> session
        1 * commentService.createSystemSessionComments({ List l ->
            l.size() == 1 && l[0].systemParams.old == "" && l[0].systemParams.new == "Court B" &&
                    l[0].content.endsWith('added the location "Court B"')
        })
        interaction { stubBatchEnrichment() }
    }

    def "updateSession fails, and sends no notification, when the comments cannot be written"() {
        given:
        def userId = UUID.randomUUID()
        def session = editedSession(userId)
        def request = UpdateSessionRequest.builder().capacity(20).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save(_) >> session
        1 * commentService.createSystemSessionComments(_) >> { throw new IllegalStateException("boom") }
        thrown(IllegalStateException)
        0 * sessionOutboxWriter.record(_, _)
    }

    def "updateSession rejects switching to FIXED without ever supplying a feeAmountVnd"() {
        given:
        def userId = UUID.randomUUID()
        // SESSION-24: feeType is only changeable while PREPARING â€” moved off SCHEDULED so this
        // still reaches resolveFeeAmountVnd's own validation rather than the new PREPARING gate.
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .capacity(10).feeType(FeeType.FREE).build()
        def request = UpdateSessionRequest.builder().feeType(FeeType.FIXED).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        thrown(BadRequestException)
        0 * sessionRepository.save(_)
    }

    def "updateSession clears a stale feeAmountVnd when switching away from FIXED"() {
        given:
        def userId = UUID.randomUUID()
        // SESSION-24: feeType is only changeable while PREPARING â€” moved off SCHEDULED (this
        // scenario is no longer reachable there at all, see the rejection test right below).
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .capacity(10).feeType(FeeType.FIXED).feeAmountVnd(30000L).build()
        def request = UpdateSessionRequest.builder().feeType(FeeType.SPLIT).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.feeType == FeeType.SPLIT && s.feeAmountVnd == null }) >> session
        interaction { stubBatchEnrichment() }
        1 * sessionOutboxWriter.record("session.details.updated", _)
    }

    def "updateSession rejects changing feeType once the session is genuinely SCHEDULED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.SCHEDULED)
                .capacity(10).feeType(FeeType.FIXED).feeAmountVnd(30000L).build()
        def request = UpdateSessionRequest.builder().feeType(FeeType.SPLIT).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PREPARING'
        0 * sessionRepository.save(_)
    }

    def "updateSession rejects changing locationId once the session is genuinely SCHEDULED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.SCHEDULED)
                .capacity(10).feeType(FeeType.FREE).build()
        def request = UpdateSessionRequest.builder().locationId(2L).build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PREPARING'
        0 * sessionRepository.save(_)
        0 * locationService.getLocation(_)
    }

    // â”€â”€ SESSION-24 â€” PREPARING status â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    def "createSession starts PREPARING when locationId is missing"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(10).feeType(FeeType.FREE).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.PREPARING).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        0 * locationService.getLocation(_)
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.PREPARING && s.locationId == null }) >> saved
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.PREPARING
    }

    def "createSession starts PREPARING when feeType is missing"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(10).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.PREPARING).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.PREPARING && s.feeType == null }) >> saved
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.PREPARING
    }

    def "createSession starts PREPARING when both locationId and feeType are missing"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).scheduledStart(Instant.now().plusSeconds(86400)).capacity(10).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).scheduledStart(request.scheduledStart).status(SessionStatus.PREPARING).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        0 * locationService.getLocation(_)
        1 * sessionRepository.save({ Session s ->
            s.status == SessionStatus.PREPARING && s.locationId == null && s.feeType == null
        }) >> saved
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.PREPARING
    }

    def "createSession starts PREPARING when location and fee are present but the duration is missing"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(10).feeType(FeeType.FREE).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.PREPARING).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.PREPARING && s.scheduledEndAt == null }) >> saved
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.PREPARING
    }

    def "createSession starts SCHEDULED when location, fee type and duration are all present"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .durationMinutes(90).capacity(10).feeType(FeeType.FREE).build()
        def saved = Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(userId)
                .sportId(1L).locationId(1L).scheduledStart(request.scheduledStart)
                .status(SessionStatus.SCHEDULED).build()

        when:
        def result = sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.SCHEDULED }) >> saved
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.SCHEDULED
    }

    def "updateSession does not flip PREPARING to SCHEDULED even when location, fee and duration are all present"() {
        given:
        def userId = UUID.randomUUID()
        // .feeType(null) explicitly, not omitted - Session.feeType's @Builder.Default only
        // applies when the builder method is never called at all.
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).feeType(null)
                .scheduledStart(Instant.now().plusSeconds(86400)).status(SessionStatus.PREPARING)
                .capacity(10).build()
        def request = UpdateSessionRequest.builder().locationId(1L).feeType(FeeType.FREE).durationMinutes(60).build()

        when:
        def result = sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s ->
            s.status == SessionStatus.PREPARING && s.locationId == 1L && s.scheduledEndAt != null
        }) >> session
        interaction { stubBatchEnrichment() }
        1 * sessionOutboxWriter.record("session.details.updated", { it.sessionId == 1L && it.actorId == userId })
        result.status == SessionStatus.PREPARING
    }

    def "updateSession stays PREPARING when only one of locationId/feeType is completed"() {
        given:
        def userId = UUID.randomUUID()
        // .feeType(null) explicitly â€” see the comment in the sibling "flips PREPARING to
        // SCHEDULED" test above for why omitting the builder call entirely is wrong here.
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).feeType(null)
                .scheduledStart(Instant.now().plusSeconds(86400)).status(SessionStatus.PREPARING)
                .capacity(10).build()
        def request = UpdateSessionRequest.builder().locationId(1L).build()

        when:
        def result = sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.PREPARING && s.locationId == 1L }) >> session
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.PREPARING
    }

    def "updateSession writes a session.details.updated outbox row on every successful update, regardless of field"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING)
                .capacity(10).feeType(FeeType.FREE).build()
        def request = UpdateSessionRequest.builder().title("New title").build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save(_) >> session
        interaction { stubBatchEnrichment() }
        1 * sessionOutboxWriter.record("session.details.updated", { it.sessionId == 1L && it.actorId == userId })
    }

    // â”€â”€ createSession â€” companion SESSION_POST (SESSION-10/A17) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    def "createSession creates the companion SESSION_POST before saving, and uses the returned id as postId"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .sportId(1L).locationId(1L).title("Sunday badminton")
                .scheduledStart(Instant.now().plusSeconds(86400)).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * postService.createSessionPost(userId, "Session: Sunday badminton") >> 42L
        1 * sessionRepository.save({ Session s -> s.postId == 42L }) >> Session.builder().id(1L).postId(42L).build()
        interaction { stubBatchEnrichment() }
    }

    def "createSession creates the companion SESSION_POST for a group-linked session too"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateSessionRequest.builder().title("Test session")
                .groupId(5L).locationId(1L).scheduledStart(Instant.now().plusSeconds(86400)).build()
        def group = GroupResponse.builder().id(5L).sportId(1L).build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * groupService.isGroupMember(5L, userId) >> true
        1 * groupService.getGroup(5L, userId) >> group
        1 * locationService.getLocation(1L) >> basketballLocation
        1 * postService.createSessionPost(userId, _) >> 43L
        1 * sessionRepository.save({ Session s -> s.postId == 43L && s.groupId == 5L }) >> Session.builder().id(2L).postId(43L).groupId(5L).build()
        interaction { stubBatchEnrichment() }
    }

    // â”€â”€ session comment proxy (SESSION-10/A17) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // Gates via SessionGate (a real ResourceGate<Session>, its own SessionGateSpec covers the
    // branch logic â€” see documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md Â§7's supersession note),
    // then delegates to CommentService's bypass methods. sessionGate is mocked here â€” these tests
    // only assert the gate is consulted and its result drives the outcome.

    def "createSessionComment gates via SessionGate then delegates to CommentService.createSessionComment"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateCommentRequest.builder().content("see you there").build()
        def session = Session.builder().id(1L).postId(999L).build()
        def response = CommentResponse.builder().id(5L).postId(999L).content(request.content).build()

        when:
        def result = sessionService.createSessionComment(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * commentService.createSessionComment(999L, userId, request) >> response
        result == response
    }

    def "createSessionComment writes a session.comment.created outbox row with the new comment's id"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateCommentRequest.builder().content("see you there").build()
        def session = Session.builder().id(1L).postId(999L).build()
        def response = CommentResponse.builder().id(5L).postId(999L).content(request.content).build()

        when:
        sessionService.createSessionComment(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * commentService.createSessionComment(999L, userId, request) >> response
        1 * sessionOutboxWriter.record("session.comment.created", { SessionCommentCreatedEvent e ->
            e.sessionId == 1L && e.actorId == userId && e.commentId == 5L
        })
    }

    def "createSessionComment propagates SessionGate's rejection without calling CommentService"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateCommentRequest.builder().content("x").build()
        def session = Session.builder().id(1L).postId(999L).build()

        when:
        sessionService.createSessionComment(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> { throw new ForbiddenException("SESSION_FORBIDDEN", "You don't have access to this session's comments", null) }
        0 * commentService._
        thrown(ForbiddenException)
    }

    def "createSessionComment rejects a nonexistent session before ever consulting SessionGate's isVisibleTo"() {
        given:
        def userId = UUID.randomUUID()
        def request = CreateCommentRequest.builder().content("x").build()

        when:
        sessionService.createSessionComment(999L, userId, request)

        then:
        1 * sessionRepository.findById(999L) >> Optional.empty()
        1 * sessionGate.require(null, userId, _, _, _, _) >> { throw new NotFoundException("SESSION_NOT_FOUND", "Session not found", null) }
        0 * commentService._
        thrown(NotFoundException)
    }

    def "getSessionComments gates via SessionGate then delegates to CommentService.getSessionPostComments"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def session = Session.builder().id(1L).postId(999L).build()
        def page = new PageImpl<>([CommentResponse.builder().id(5L).postId(999L).build()])

        when:
        def result = sessionService.getSessionComments(1L, callerId, pageable)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, callerId, _, _, _, _) >> session
        1 * commentService.getSessionPostComments(999L, callerId, pageable) >> page
        result == page
    }

    // ── searchThreadPeople (SESSION-GL-64) ───────────────────────────────────

    private static SessionParticipant participantOf(UUID userId) {
        SessionParticipant.builder().userId(userId).build()
    }

    private static UserSummaryResponse summaryOf(UUID id, String name) {
        UserSummaryResponse.builder().id(id).fullName(name).avatarUrl("a-" + name).build()
    }

    def "searchThreadPeople on a standalone session gates, searches only the participants and never touches a group"() {
        given:
        def callerId = UUID.randomUUID()
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(null).build()

        when:
        def result = sessionService.searchThreadPeople(1L, callerId, "an", null)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, callerId, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L,
                [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED]) >>
                [participantOf(a), participantOf(b)]
        1 * userService.searchUserSummaries([a, b], "an", 5) >> [summaryOf(a, "An Le")]
        0 * groupService.getMemberUserIds(_)
        result*.userId == [a]
        result*.fullName == ["An Le"]
        result*.avatarUrl == ["a-An Le"]
    }

    def "searchThreadPeople on a group session fills what the participants left free with the other members only"() {
        given:
        def callerId = UUID.randomUUID()
        def inSession = UUID.randomUUID()
        def memberOnly = UUID.randomUUID()
        def found = UUID.randomUUID()
        def session = Session.builder().id(1L).groupId(7L).build()

        when:
        def result = sessionService.searchThreadPeople(1L, callerId, "an", 5)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, callerId, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> [participantOf(inSession)]
        1 * userService.searchUserSummaries([inSession], "an", 5) >> [summaryOf(inSession, "Joined One"), summaryOf(inSession, "Joined Two")]
        1 * groupService.getMemberUserIds(7L) >> [inSession, memberOnly]
        // the participant is not searched again as a member, and only the 3 places left are asked for
        1 * userService.searchUserSummaries([memberOnly], "an", 3) >> [summaryOf(found, "Member Three")]
        result*.fullName == ["Joined One", "Joined Two", "Member Three"]
    }

    def "searchThreadPeople does not look at the group when the participants already fill the size"() {
        given:
        def callerId = UUID.randomUUID()
        def ids = (1..3).collect { UUID.randomUUID() }
        def session = Session.builder().id(1L).groupId(7L).build()

        when:
        def result = sessionService.searchThreadPeople(1L, callerId, null, 3)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, callerId, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> ids.collect { participantOf(it) }
        1 * userService.searchUserSummaries(ids, null, 3) >> ids.collect { summaryOf(it, "P") }
        0 * groupService.getMemberUserIds(_)
        result.size() == 3
    }

    def "searchThreadPeople clamps the size (default 5, at most 20, at least 1) and cuts a very long query"() {
        given:
        def session = Session.builder().id(1L).groupId(null).build()
        def longQuery = "x" * 150

        when:
        sessionService.searchThreadPeople(1L, UUID.randomUUID(), longQuery, requested)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, _, _, _, _, _) >> session
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, _) >> [participantOf(UUID.randomUUID())]
        1 * userService.searchUserSummaries(_, { it.length() == 100 }, expected) >> []

        where:
        requested || expected
        null      || 5
        100       || 20
        20        || 20
        7         || 7
        0         || 1
        -4        || 1
    }

    def "searchThreadPeople searches nobody when the gate refuses the caller"() {
        given:
        def session = Session.builder().id(1L).groupId(7L).build()

        when:
        sessionService.searchThreadPeople(1L, UUID.randomUUID(), "an", 5)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, _, _, _, _, _) >> { throw new ForbiddenException("SESSION_FORBIDDEN", "no", null) }
        thrown(ForbiddenException)
        0 * sessionParticipantRepository.findBySessionIdAndStatusIn(_, _)
        0 * userService.searchUserSummaries(_, _, _)
        0 * groupService.getMemberUserIds(_)
    }

    def "likeSessionComment gates via SessionGate then delegates to CommentService.likeSessionComment"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).build()

        when:
        sessionService.likeSessionComment(1L, 5L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * commentService.likeSessionComment(999L, 5L, userId)
    }

    def "unlikeSessionComment gates via SessionGate then delegates to CommentService.unlikeSessionComment"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).build()

        when:
        sessionService.unlikeSessionComment(1L, 5L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * commentService.unlikeSessionComment(999L, 5L, userId)
    }

    // â”€â”€ likeSession / unlikeSession (SESSION-10/A17) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    def "likeSession gates via SessionGate then delegates to PostService.likeSessionPost"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).build()

        when:
        sessionService.likeSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * postService.likeSessionPost(999L, userId)
    }

    def "likeSession propagates SessionGate's rejection without calling PostService"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).build()

        when:
        sessionService.likeSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> { throw new ForbiddenException("SESSION_FORBIDDEN", "You don't have access to this session", null) }
        0 * postService.likeSessionPost(_, _)
        thrown(ForbiddenException)
    }

    def "unlikeSession gates via SessionGate then delegates to PostService.unlikeSessionPost"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).build()

        when:
        sessionService.unlikeSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * postService.unlikeSessionPost(999L, userId)
    }

    // â”€â”€ getParticipantIdsByStatuses (NTF-2 fan-out recipient resolution) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    //
    // SESSION-20 made the session-status filter an explicit parameter. ACTIVE and ANY below are
    // the two sets notification-impl's SessionEventsConsumer actually passes â€” the cases are
    // written against those rather than ad-hoc lists so this spec breaks if either changes shape.

    private static final List<SessionStatus> ACTIVE = [SessionStatus.SCHEDULED, SessionStatus.ONGOING]
    private static final List<SessionStatus> ANY = SessionStatus.values() as List

    def "getParticipantIdsByStatuses returns distinct participant ids for a SCHEDULED session"() {
        given:
        def session = Session.builder().id(1L).status(SessionStatus.SCHEDULED).build()
        def u1 = UUID.randomUUID()
        def u2 = UUID.randomUUID()
        def rows = [
                SessionParticipant.builder().sessionId(1L).userId(u1).status(ParticipantStatus.JOINED).build(),
                SessionParticipant.builder().sessionId(1L).userId(u2).status(ParticipantStatus.REQUESTED).build(),
        ]

        when:
        def result = sessionService.getParticipantIdsByStatuses(1L,
                [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED], ACTIVE)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L,
                [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED]) >> rows
        result.toSet() == [u1, u2].toSet()
    }

    def "getParticipantIdsByStatuses returns participants for an ONGOING session too"() {
        given:
        def session = Session.builder().id(1L).status(SessionStatus.ONGOING).build()

        when:
        def result = sessionService.getParticipantIdsByStatuses(1L, [ParticipantStatus.JOINED], ACTIVE)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, [ParticipantStatus.JOINED]) >> []
        result == []
    }

    def "getParticipantIdsByStatuses returns empty without querying participants for a session status the caller didn't allow"() {
        given:
        def session = Session.builder().id(1L).status(excludedStatus).build()

        when:
        def result = sessionService.getParticipantIdsByStatuses(1L, [ParticipantStatus.JOINED], ACTIVE)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        0 * sessionParticipantRepository.findBySessionIdAndStatusIn(_, _)
        result == []

        where:
        excludedStatus << [SessionStatus.CANCELLED, SessionStatus.COMPLETED]
    }

    /**
     * SESSION-20's actual fix. Before it, this method hardcoded (SCHEDULED, ONGOING) internally, so
     * a comment on a COMPLETED/CANCELLED session â€” which SessionGate permits â€” resolved zero
     * recipients and notified nobody. With the comment event's ANY_SESSION_STATUS set, the same
     * recipients come back in every lifecycle state.
     */
    def "getParticipantIdsByStatuses resolves the full comment-recipient set for a #sessionStatus session when the caller allows any status"() {
        given:
        def session = Session.builder().id(1L).status(sessionStatus).build()
        def commenterPeer = UUID.randomUUID()
        def invitee = UUID.randomUUID()
        def commentStatuses = [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED]
        def rows = [
                SessionParticipant.builder().sessionId(1L).userId(commenterPeer).status(ParticipantStatus.JOINED).build(),
                SessionParticipant.builder().sessionId(1L).userId(invitee).status(ParticipantStatus.INVITED).build(),
        ]

        when:
        def result = sessionService.getParticipantIdsByStatuses(1L, commentStatuses, ANY)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndStatusIn(1L, commentStatuses) >> rows
        result.toSet() == [commenterPeer, invitee].toSet()

        where:
        sessionStatus << [SessionStatus.COMPLETED, SessionStatus.CANCELLED,
                          SessionStatus.SCHEDULED, SessionStatus.ONGOING]
    }

    def "getParticipantIdsByStatuses returns empty for a nonexistent session even when every status is allowed"() {
        when:
        def result = sessionService.getParticipantIdsByStatuses(999L, [ParticipantStatus.JOINED], ANY)

        then:
        1 * sessionRepository.findById(999L) >> Optional.empty()
        0 * sessionParticipantRepository.findBySessionIdAndStatusIn(_, _)
        result == []
    }

    // â”€â”€ SessionResponse.likeCount / isLikedByCurrentUser (batch, via mapToResponses) â”€

    def "getSession resolves likeCount/isLikedByCurrentUser from PostService.getSessionPostLikeInfo, keyed by the session's postId"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.SCHEDULED)
                .capacity(10).feeType(FeeType.FREE).initialSlot(0).build()

        when:
        def result = sessionService.getSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, userId, _, _, _, _) >> session
        userService.getUserSummariesByIds(_) >> [:]
        sportService.getActiveSportsByIds(_) >> [:]
        locationService.getLocationsByIds(_) >> [1L: basketballLocation]
        sessionParticipantRepository.countBySessionIdsAndStatus(_, _) >> []
        sessionParticipantRepository.findBySessionIdInAndUserId(_, _) >> []
        1 * postService.getSessionPostLikeInfo([999L], userId) >>
                [999L: com.sportconnect.social.post.api.dto.PostLikeInfoResponse.builder()
                        .likeCount(5L).isLikedByCurrentUser(true).build()]
        result.likeCount == 5L
        result.isLikedByCurrentUser == true
    }

    def "getSession defaults likeCount/isLikedByCurrentUser to 0/false when the post isn't in the batch result"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now()).status(SessionStatus.SCHEDULED)
                .capacity(10).feeType(FeeType.FREE).initialSlot(0).build()

        when:
        def result = sessionService.getSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionDetailGate.require(session, userId, _, _, _, _) >> session
        interaction { stubBatchEnrichment() }
        result.likeCount == 0L
        result.isLikedByCurrentUser == false
    }

    // â”€â”€ SESSION-21 system comments in the discussion thread â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

    def "joinSession writes a system comment authored by the session creator when the caller lands on JOINED"() {
        given: "a session created by someone other than the joiner"
        def creatorId = UUID.randomUUID()
        def joinerId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creatorId).autoApprove(true).build()
        def joiner = UserSummaryResponse.builder().id(joinerId).fullName("Alice Nguyen").build()

        when:
        sessionService.joinSession(1L, joinerId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, joinerId) >> Optional.empty()
        1 * sessionParticipantRepository.save(_) >> { SessionParticipant p -> p }
        1 * userService.getUserSummariesByIds([joinerId]) >> [(joinerId): joiner]

        and: "the entry is authored by the creator, not the joiner it is about"
        1 * commentService.createSystemSessionComment(999L, creatorId, "Alice Nguyen joined the session", SystemCode.SESSION_JOINED, [name: "Alice Nguyen"])

        and: "no comment notification â€” participant.joined already covers this moment"
        0 * sessionOutboxWriter.record("session.comment.created", _)
    }

    def "joinSession writes no system comment when the caller only lands on REQUESTED"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).autoApprove(false).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.empty()
        1 * sessionParticipantRepository.save(_) >> { SessionParticipant p -> p }
        0 * commentService.createSystemSessionComment(*_)
    }

    def "joinSession writes no system comment when the caller is already JOINED"() {
        given: "SESSION-16's early return â€” no genuine transition, so nothing to record"
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).autoApprove(true).build()
        def existing = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId)
                .status(ParticipantStatus.JOINED).build()

        when:
        sessionService.joinSession(1L, userId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(existing)
        0 * commentService.createSystemSessionComment(*_)
    }

    def "leaveSession writes a system comment on a genuine JOINED to LEFT transition"() {
        given:
        def creatorId = UUID.randomUUID()
        def leaverId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creatorId).groupId(5L)
                .scheduledStart(LEAVE_NOW.plusSeconds(3600)).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(leaverId)
                .status(ParticipantStatus.JOINED).build()
        def leaver = UserSummaryResponse.builder().id(leaverId).fullName("Alice Nguyen").build()

        when:
        sessionService.leaveSession(1L, leaverId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, leaverId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save(_) >> participant
        1 * userService.getUserSummariesByIds([leaverId]) >> [(leaverId): leaver]
        1 * commentService.createSystemSessionComment(999L, creatorId, "Alice Nguyen left the session", SystemCode.SESSION_LEFT, [name: "Alice Nguyen"])
        0 * sessionOutboxWriter.record("session.comment.created", _)
    }

    def "leaveSession writes no system comment when the row was only #status"() {
        given: "SESSION-19: declining an invite / cancelling a request is not a departure"
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).groupId(5L).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(userId).status(status).build()

        when:
        sessionService.leaveSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, userId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save(_) >> participant
        0 * commentService.createSystemSessionComment(*_)

        where:
        status << [ParticipantStatus.INVITED, ParticipantStatus.REQUESTED]
    }

    def "approveParticipant writes a system comment for the approved requester"() {
        given:
        def creatorId = UUID.randomUUID()
        def requesterId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creatorId)
                .status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(requesterId)
                .status(ParticipantStatus.REQUESTED).build()
        def requester = UserSummaryResponse.builder().id(requesterId).fullName("Alice Nguyen").build()

        when:
        sessionService.approveParticipant(1L, creatorId, requesterId)

        then: "the session is fetched exactly once, then reused for the system comment"
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, requesterId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save(_) >> participant
        1 * userService.getUserSummariesByIds([requesterId]) >> [(requesterId): requester]
        1 * commentService.createSystemSessionComment(999L, creatorId, "Alice Nguyen joined the session", SystemCode.SESSION_JOINED, [name: "Alice Nguyen"])
        0 * sessionOutboxWriter.record("session.comment.created", _)
    }

    def "rejectParticipant writes no system comment"() {
        given: "a rejection is not one of the three moments the thread records"
        def creatorId = UUID.randomUUID()
        def requesterId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creatorId)
                .status(SessionStatus.SCHEDULED).build()
        def participant = SessionParticipant.builder().id(9L).sessionId(1L).userId(requesterId)
                .status(ParticipantStatus.REQUESTED).build()

        when:
        sessionService.rejectParticipant(1L, creatorId, requesterId, null)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, requesterId) >> Optional.of(participant)
        1 * sessionParticipantRepository.save(_) >> participant
        0 * commentService.createSystemSessionComment(*_)
    }

    def "a system comment falls back to a neutral label when the participant cannot be resolved"() {
        given:
        def creatorId = UUID.randomUUID()
        def joinerId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creatorId).autoApprove(true).build()

        when:
        sessionService.joinSession(1L, joinerId)

        then:
        1 * sessionRepository.findByIdForUpdate(1L) >> Optional.of(session)
        1 * sessionParticipantRepository.findBySessionIdAndUserId(1L, joinerId) >> Optional.empty()
        1 * sessionParticipantRepository.save(_) >> { SessionParticipant p -> p }
        1 * userService.getUserSummariesByIds([joinerId]) >> [:]

        and: "an unresolvable name never fails an otherwise valid join"
        1 * commentService.createSystemSessionComment(999L, creatorId, "A participant joined the session", SystemCode.SESSION_JOINED, [name: "A participant"])
    }

    def "createSessionComment still emits session.comment.created for a real user comment"() {
        given: "the notification suppression is scoped to system entries only, not the whole thread"
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).build()
        def request = CreateCommentRequest.builder().content("see you there").build()
        def response = CommentResponse.builder().id(77L).build()

        when:
        sessionService.createSessionComment(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionGate.require(session, userId, _, _, _, _) >> session
        1 * commentService.createSessionComment(999L, userId, request) >> response
        1 * sessionOutboxWriter.record("session.comment.created", _)
        0 * commentService.createSystemSessionComment(*_)
    }

    // -- SESSION-46: slots, game mood, fee note, optional title, PREPARING lifecycle ------------

    private Session preparingSession(UUID creator, Map overrides = [:]) {
        def b = Session.builder().id(1L).createdBy(creator).sportId(1L).feeType(null)
                .scheduledStart(Instant.parse("2026-12-01T10:00:00Z")).status(SessionStatus.PREPARING)
                .capacity(10).initialSlot(0).gameMood(5)
        overrides.each { k, v -> b."$k"(v) }
        return b.build()
    }

    private CreateSessionRequest.CreateSessionRequestBuilder createBase() {
        CreateSessionRequest.builder().title("Test session").sportId(1L).scheduledStart(Instant.now().plusSeconds(86400))
                .capacity(10).gameMood(5)
    }

    def "createSession stores maleSlots, femaleSlots, gameMood and a trimmed feeNote"() {
        given:
        def userId = UUID.randomUUID()
        def request = createBase().maleSlots(2).femaleSlots(3).gameMood(8).feeNote("  bring cash  ").build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * sessionRepository.save({ Session s ->
            s.maleSlots == 2 && s.femaleSlots == 3 && s.gameMood == 8 && s.feeNote == "bring cash"
        }) >> Session.builder().id(1L).postId(999L).build()
        interaction { stubBatchEnrichment() }
    }

    def "createSession stores a blank feeNote as null"() {
        given:
        def request = createBase().feeNote("   ").build()

        when:
        sessionService.createSession(UUID.randomUUID(), request)

        then:
        1 * sessionRepository.save({ Session s -> s.feeNote == null }) >> Session.builder().id(1L).postId(999L).build()
        interaction { stubBatchEnrichment() }
    }

    def "createSession rejects a missing or blank title with SESSION_TITLE_REQUIRED and creates nothing (SESSION-49)"() {
        given:
        def request = createBase().title(badTitle).build()

        when:
        sessionService.createSession(UUID.randomUUID(), request)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_TITLE_REQUIRED"
        0 * postService.createSessionPost(_, _)
        0 * sessionRepository.save(_)

        where:
        badTitle << [null, "", "   "]
    }

    def "createSession stores the trimmed title (SESSION-49)"() {
        given:
        def userId = UUID.randomUUID()
        def request = createBase().title("  Friday game  ").build()

        when:
        sessionService.createSession(userId, request)

        then:
        1 * postService.createSessionPost(userId, "Session: Friday game") >> 42L
        1 * sessionRepository.save({ Session s -> s.title == "Friday game" }) >> Session.builder().id(1L).postId(42L).build()
        interaction { stubBatchEnrichment() }
    }

    def "updateSession rejects a blank title with SESSION_TITLE_REQUIRED and leaves the session untouched (SESSION-49)"() {
        given:
        def userId = UUID.randomUUID()
        def session = Session.builder().id(1L).createdBy(userId).sportId(1L).title("Keep me")
                .scheduledStart(Instant.now()).status(SessionStatus.PREPARING).build()

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().title("   ").build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_TITLE_REQUIRED"
        session.title == "Keep me"
        0 * sessionRepository.save(_)
    }

    def "getSessionTitlesByIds leaves a session without a title out of the map instead of throwing (SESSION-49)"() {
        when:
        def titles = sessionService.getSessionTitlesByIds([1L, 2L])

        then:
        1 * sessionRepository.findAllById([1L, 2L]) >> [
                Session.builder().id(1L).title("Friday game").build(),
                Session.builder().id(2L).title(null).build()]
        titles == [1L: "Friday game"]
    }

    def "createSession accepts slots that exactly fill the open seats"() {
        when:
        sessionService.createSession(UUID.randomUUID(),
                createBase().capacity(10).initialSlot(4).maleSlots(a).femaleSlots(b).build())

        then:
        1 * sessionRepository.save(_) >> Session.builder().id(1L).postId(999L).build()
        interaction { stubBatchEnrichment() }

        where:
        a | b
        3 | 3
        6 | 0
        0 | 6
    }

    def "createSession rejects slots one over the open seats"() {
        when:
        sessionService.createSession(UUID.randomUUID(),
                createBase().capacity(10).initialSlot(4).maleSlots(a).femaleSlots(b).build())

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_GENDER_SLOTS_EXCEED_OPEN'
        0 * sessionRepository.save(_)

        where:
        a | b
        4 | 3
        7 | null
    }

    def "createSession counts slots against capacity minus initialSlot, not capacity"() {
        when:
        sessionService.createSession(UUID.randomUUID(),
                createBase().capacity(5).initialSlot(5).maleSlots(1).build())

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_GENDER_SLOTS_EXCEED_OPEN'
        0 * sessionRepository.save(_)
    }

    def "updateSession is rejected in every status except PREPARING, before any field is applied"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [status: status])

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().title("Changed").build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PREPARING'
        session.title == null
        0 * sessionRepository.save(_)
        0 * sessionOutboxWriter.record(*_)

        where:
        status << [SessionStatus.SCHEDULED, SessionStatus.ONGOING, SessionStatus.COMPLETED, SessionStatus.CANCELLED]
    }

    def "updateSession while PREPARING changes every detail field, not just location and fee"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId)
        def newStart = Instant.parse("2026-12-05T08:00:00Z")
        def request = UpdateSessionRequest.builder()
                .title("T").description("D").locationNote("Court 2").scheduledStart(newStart)
                .durationMinutes(90).capacity(12).feeType(FeeType.SPLIT).autoApprove(true).initialSlot(2)
                .maleSlots(3).femaleSlots(4).gameMood(9).feeNote("split evenly").build()

        when:
        sessionService.updateSession(1L, userId, request)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s ->
            s.title == "T" && s.description == "D" && s.locationNote == "Court 2" && s.scheduledStart == newStart &&
                    s.scheduledEndAt == newStart.plusSeconds(5400) && s.capacity == 12 && s.feeType == FeeType.SPLIT &&
                    s.autoApprove && s.initialSlot == 2 && s.maleSlots == 3 && s.femaleSlots == 4 &&
                    s.gameMood == 9 && s.feeNote == "split evenly"
        }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession slots: 0 clears one and leaves the other untouched"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [maleSlots: 2, femaleSlots: 3])

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().maleSlots(0).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.maleSlots == null && s.femaleSlots == 3 }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession checks the slot rule on the resulting values, so lowering capacity can break it"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [maleSlots: 4, femaleSlots: 4])

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().capacity(6).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_GENDER_SLOTS_EXCEED_OPEN'
        0 * sessionRepository.save(_)
    }

    def "updateSession keeps the feeNote when the fee type changes (unlike feeAmountVnd)"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [feeNote: "old", feeType: FeeType.FIXED, feeAmountVnd: 50000L])

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().feeType(FeeType.FREE).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.feeNote == "old" && s.feeAmountVnd == null }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession clears feeNote with an empty string"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [feeNote: "old"])

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().feeNote("").build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.feeNote == null }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession with only a new start moves the end by the same amount"() {
        given:
        def userId = UUID.randomUUID()
        def start = Instant.parse("2026-12-01T10:00:00Z")
        def session = preparingSession(userId, [scheduledStart: start, scheduledEndAt: start.plusSeconds(3600)])
        def newStart = Instant.parse("2026-12-02T18:30:00Z")

        when:
        sessionService.updateSession(1L, userId, UpdateSessionRequest.builder().scheduledStart(newStart).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s ->
            s.scheduledStart == newStart && s.scheduledEndAt == newStart.plusSeconds(3600)
        }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession with a new start and a duration lets the duration win"() {
        given:
        def userId = UUID.randomUUID()
        def start = Instant.parse("2026-12-01T10:00:00Z")
        def session = preparingSession(userId, [scheduledStart: start, scheduledEndAt: start.plusSeconds(3600)])
        def newStart = Instant.parse("2026-12-02T18:30:00Z")

        when:
        sessionService.updateSession(1L, userId,
                UpdateSessionRequest.builder().scheduledStart(newStart).durationMinutes(30).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.scheduledEndAt == newStart.plusSeconds(1800) }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "updateSession with a new start leaves a session without an end without one"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId)

        when:
        sessionService.updateSession(1L, userId,
                UpdateSessionRequest.builder().scheduledStart(Instant.parse("2026-12-09T10:00:00Z")).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.scheduledEndAt == null }) >> session
        interaction { stubBatchEnrichment() }
    }

    def "scheduleSession moves a ready PREPARING session to SCHEDULED"() {
        given:
        def userId = UUID.randomUUID()
        def start = Instant.parse("2026-12-01T10:00:00Z")
        def session = preparingSession(userId, [locationId: 1L, feeType: FeeType.FREE, scheduledEndAt: start.plusSeconds(3600)])

        when:
        def result = sessionService.scheduleSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionRepository.save({ Session s -> s.status == SessionStatus.SCHEDULED }) >> session
        interaction { stubBatchEnrichment() }
        result.status == SessionStatus.SCHEDULED
    }

    def "scheduleSession lists every missing requirement"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [locationId: loc, feeType: fee, feeAmountVnd: amount,
                                                scheduledEndAt: end])

        when:
        sessionService.scheduleSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(BadRequestException)
        e.errorCode == 'SESSION_NOT_READY'
        e.errorParams.missing == missing
        0 * sessionRepository.save(_)

        where:
        loc  | fee            | amount | end                                   || missing
        null | null           | null   | null                                  || ["location", "fee", "duration"]
        1L   | FeeType.FREE   | null   | null                                  || ["duration"]
        null | FeeType.FREE   | null   | Instant.parse("2026-12-01T11:00:00Z") || ["location"]
        1L   | FeeType.FIXED  | null   | Instant.parse("2026-12-01T11:00:00Z") || ["fee"]
    }

    def "scheduleSession rejects any status but PREPARING"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(userId, [status: status])

        when:
        sessionService.scheduleSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ConflictException)
        e.errorCode == 'SESSION_NOT_PREPARING'
        0 * sessionRepository.save(_)

        where:
        status << [SessionStatus.SCHEDULED, SessionStatus.ONGOING, SessionStatus.COMPLETED, SessionStatus.CANCELLED]
    }

    def "scheduleSession rejects a non-creator of a standalone session before checking readiness"() {
        given:
        def session = preparingSession(UUID.randomUUID())

        when:
        sessionService.scheduleSession(1L, UUID.randomUUID())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_CREATOR_REQUIRED'
        0 * sessionRepository.save(_)
    }

    def "scheduleSession on a group-linked session requires canManageMembers"() {
        given:
        def userId = UUID.randomUUID()
        def session = preparingSession(UUID.randomUUID(), [groupId: 5L])

        when:
        sessionService.scheduleSession(1L, userId)

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * groupService.canManageMembers(5L, userId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_ADMIN_REQUIRED'
    }

    // ---------- SESSION-66: shareSession ----------

    private Session shareable(UUID creatorId, SessionStatus status = SessionStatus.SCHEDULED) {
        Session.builder().id(1L).sessionType(SessionType.STANDALONE).createdBy(creatorId).sportId(1L)
                .status(status).build()
    }

    private static SessionParticipant participantRow(UUID userId, ParticipantStatus status) {
        SessionParticipant.builder().sessionId(1L).userId(userId).status(status).build()
    }

    private static Set<UUID> activeIds(List<UUID> ids) {
        ids as Set
    }

    def "shareSession notifies each friend with one session.share.created event and writes no participant row"() {
        given:
        def caller = UUID.randomUUID()
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([a, b]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [a, b, UUID.randomUUID()]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, _) >> []
        1 * userService.getActiveUserIds([a, b]) >> activeIds([a, b])
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.sessionId == 1L && e.actorId == caller && e.recipientUserId == a }) >> new SessionOutboxEvent()
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.sessionId == 1L && e.actorId == caller && e.recipientUserId == b }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 2 })
        0 * sessionParticipantRepository.save(_)
        0 * sessionParticipantRepository.saveAll(_)
        0 * commentService._
        result.sent == 2
        result.skipped == 0
    }

    def "shareSession allows a session in any status (CLIENT-SESSION-49): #status"() {
        given:
        def caller = UUID.randomUUID()
        def a = UUID.randomUUID()
        def session = shareable(caller, status)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([a]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [a]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, _) >> []
        1 * userService.getActiveUserIds([a]) >> activeIds([a])
        1 * sessionOutboxWriter.build("session.share.created", _ as SessionShareCreatedEvent) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll(_)
        result.sent == 1

        where:
        status << SessionStatus.values().toList()
    }

    // ---------- SESSION-GROUP-3: sharing a group session with the group's members ----------

    private Session shareableGroupSession(UUID creatorId, SessionStatus status = SessionStatus.SCHEDULED) {
        Session.builder().id(1L).groupId(5L).sessionType(SessionType.GROUP_RECURRING).createdBy(creatorId).sportId(1L)
                .status(status).isPublic(false).build()
    }

    def "shareSession on a group session reaches the group's members, not the caller's friends, with the same share event"() {
        given:
        def caller = UUID.randomUUID()
        def memberA = UUID.randomUUID()
        def memberB = UUID.randomUUID()
        def friendNotInGroup = UUID.randomUUID()
        def session = shareableGroupSession(UUID.randomUUID())

        when:
        def result = sessionService.shareSession(1L, caller,
                ShareSessionRequest.builder().userIds([memberA, memberB, friendNotInGroup]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, "SESSION_NOT_FOUND", _, "SESSION_GROUP_MEMBER_REQUIRED", _) >> session
        1 * groupService.getMemberUserIds(5L) >> [caller, memberA, memberB]
        0 * userFriendService._
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, [memberA, memberB]) >> []
        1 * userService.getActiveUserIds([memberA, memberB]) >> activeIds([memberA, memberB])
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.sessionId == 1L && e.actorId == caller && e.recipientUserId == memberA }) >> new SessionOutboxEvent()
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.recipientUserId == memberB }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 2 })
        0 * sessionParticipantRepository.save(_)
        0 * sessionParticipantRepository.saveAll(_)
        result.sent == 2
        result.skipped == 1
    }

    def "shareSession on a group session skips the caller, a deactivated member and a member already in the session"() {
        given:
        def caller = UUID.randomUUID()
        def fresh = UUID.randomUUID()
        def alreadyIn = UUID.randomUUID()
        def deactivated = UUID.randomUUID()
        def session = shareableGroupSession(caller)

        when:
        def result = sessionService.shareSession(1L, caller,
                ShareSessionRequest.builder().userIds([caller, fresh, alreadyIn, deactivated, fresh]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * groupService.getMemberUserIds(5L) >> [caller, fresh, alreadyIn, deactivated]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, [fresh, alreadyIn, deactivated]) >> [
                participantRow(alreadyIn, ParticipantStatus.JOINED)]
        1 * userService.getActiveUserIds([fresh, deactivated]) >> activeIds([fresh])
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e -> e.recipientUserId == fresh }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 1 })
        result.sent == 1
        result.skipped == 3
    }

    def "shareSession on a group session is refused with the member code for a non-member, before anything is read or written"() {
        given:
        def caller = UUID.randomUUID()
        def session = shareableGroupSession(UUID.randomUUID())

        when:
        sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([UUID.randomUUID()]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, "SESSION_NOT_FOUND", _, "SESSION_GROUP_MEMBER_REQUIRED", _) >> {
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED", "Only group members can share this session", null) }
        def e = thrown(ForbiddenException)
        e.errorCode == 'SESSION_GROUP_MEMBER_REQUIRED'
        0 * groupService.getMemberUserIds(*_)
        0 * userFriendService._
        0 * sessionOutboxEventRepository.saveAll(_)
    }

    def "shareSession on a standalone session never asks the group for members and passes the private-session code to the gate"() {
        given:
        def caller = UUID.randomUUID()
        def a = UUID.randomUUID()
        def session = shareable(caller)

        when:
        sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([a]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, "SESSION_NOT_FOUND", _, "SESSION_SHARE_NOT_ALLOWED", _) >> session
        0 * groupService.getMemberUserIds(*_)
        1 * userFriendService.getAcceptedFriendIds(caller) >> [a]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, _) >> []
        1 * userService.getActiveUserIds([a]) >> activeIds([a])
        1 * sessionOutboxWriter.build("session.share.created", _ as SessionShareCreatedEvent) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll(_)
    }

    def "shareSession refuses a caller the gate refuses (missing session, group session) and does nothing else"() {
        given:
        def caller = UUID.randomUUID()
        def session = shareable(caller)

        when:
        sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([UUID.randomUUID()]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, "SESSION_NOT_FOUND", _, "SESSION_SHARE_NOT_ALLOWED", _) >> {
            throw refusal }
        def e = thrown(RuntimeException)
        e.errorCode == code
        0 * userFriendService._
        0 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(*_)
        0 * sessionOutboxEventRepository.saveAll(_)

        where:
        refusal                                                                     | code
        new NotFoundException("SESSION_NOT_FOUND", "Session not found", null)       | 'SESSION_NOT_FOUND'
        new ForbiddenException("SESSION_SHARE_NOT_ALLOWED", "Not allowed", null)    | 'SESSION_SHARE_NOT_ALLOWED'
    }

    def "shareSession silently ignores a recipient who is not a friend: no error, never looked up, counted as skipped"() {
        given:
        def caller = UUID.randomUUID()
        def friend = UUID.randomUUID()
        def stranger = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([friend, stranger]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [friend]
        // only the friend goes on to the participant and user lookups: the stranger is dropped before them
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, [friend]) >> []
        1 * userService.getActiveUserIds([friend]) >> activeIds([friend])
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.recipientUserId == friend }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 1 })
        noExceptionThrown()
        result.sent == 1
        result.skipped == 1
    }

    def "shareSession with only strangers sends nothing, asks nothing about them and does not fail"() {
        given:
        def caller = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller,
                ShareSessionRequest.builder().userIds([UUID.randomUUID(), UUID.randomUUID()]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [UUID.randomUUID()]
        0 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(*_)
        0 * userService.getActiveUserIds(_)
        0 * sessionOutboxEventRepository.saveAll(_)
        result.sent == 0
        result.skipped == 2
    }

    def "shareSession skips the caller, duplicates, friends already in the session and deactivated friends, and counts them"() {
        given:
        def caller = UUID.randomUUID()
        def fresh = UUID.randomUUID()
        def joined = UUID.randomUUID()
        def requested = UUID.randomUUID()
        def invited = UUID.randomUUID()
        def deactivated = UUID.randomUUID()
        def stranger = UUID.randomUUID()
        def session = shareable(caller)
        // the caller's own id and a stranger are not in the friend list: both fall out before any lookup
        def ask = [fresh, fresh, caller, joined, requested, invited, deactivated, stranger]

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds(ask).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [fresh, joined, requested, invited, deactivated]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, _) >> [
                participantRow(joined, ParticipantStatus.JOINED),
                participantRow(requested, ParticipantStatus.REQUESTED),
                participantRow(invited, ParticipantStatus.INVITED)]
        // the user module answers with the active ones only: the deactivated friend is not in it
        1 * userService.getActiveUserIds([fresh, deactivated]) >> ([fresh] as Set)
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.recipientUserId == fresh }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 1 })
        result.sent == 1
        // 7 distinct ids asked for (the duplicate counts once), 1 sent
        result.skipped == 6
    }

    def "shareSession skips a friend the user lookup does not return at all, as it skips a deactivated one"() {
        given:
        def caller = UUID.randomUUID()
        def known = UUID.randomUUID()
        def missing = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([known, missing]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [known, missing]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, _) >> []
        1 * userService.getActiveUserIds([known, missing]) >> activeIds([known])
        1 * sessionOutboxWriter.build("session.share.created", { SessionShareCreatedEvent e ->
            e.recipientUserId == known }) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll({ List l -> l.size() == 1 })
        result.sent == 1
        result.skipped == 1
    }

    def "shareSession notifies a friend who LEFT again: only JOINED, REQUESTED and INVITED count as already in"() {
        given:
        def caller = UUID.randomUUID()
        def left = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([left]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [left]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, { Collection c ->
            c as Set == [ParticipantStatus.JOINED, ParticipantStatus.REQUESTED, ParticipantStatus.INVITED] as Set }, [left]) >> []
        1 * userService.getActiveUserIds([left]) >> activeIds([left])
        1 * sessionOutboxWriter.build("session.share.created", _ as SessionShareCreatedEvent) >> new SessionOutboxEvent()
        1 * sessionOutboxEventRepository.saveAll(_)
        result.sent == 1
    }

    def "shareSession with only the caller's own id sends nothing and writes nothing"() {
        given:
        def caller = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([caller]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> []
        0 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(*_)
        0 * userService.getActiveUserIds(_)
        0 * sessionOutboxEventRepository.saveAll(_)
        result.sent == 0
        result.skipped == 1
    }

    def "shareSession looks nobody up again when every recipient is already in the session"() {
        given:
        def caller = UUID.randomUUID()
        def joined = UUID.randomUUID()
        def session = shareable(caller)

        when:
        def result = sessionService.shareSession(1L, caller, ShareSessionRequest.builder().userIds([joined]).build())

        then:
        1 * sessionRepository.findById(1L) >> Optional.of(session)
        1 * sessionShareGate.require(session, caller, _, _, _, _) >> session
        1 * userFriendService.getAcceptedFriendIds(caller) >> [joined]
        1 * sessionParticipantRepository.findBySessionIdAndStatusInAndUserIdIn(1L, _, _) >> [
                participantRow(joined, ParticipantStatus.JOINED)]
        0 * userService.getActiveUserIds(_)
        0 * sessionOutboxEventRepository.saveAll(_)
        result.sent == 0
        result.skipped == 1
    }

    // ── SESSION-96: like events ─────────────────────────────────────────────

    def "likeSession writes session.like.created for the creator, and nothing for the creator's own like"() {
        given:
        def creator = UUID.randomUUID()
        def liker = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creator).build()
        sessionRepository.findById(1L) >> Optional.of(session)
        sessionGate.require(session, _, _, _, _, _) >> session

        when:
        sessionService.likeSession(1L, liker)

        then:
        1 * postService.likeSessionPost(999L, liker)
        1 * sessionOutboxWriter.record("session.like.created", { SessionLikedEvent e ->
            e.sessionId == 1L && e.actorId == liker && e.recipientUserId == creator })

        when:
        sessionService.likeSession(1L, creator)

        then:
        1 * postService.likeSessionPost(999L, creator)
        0 * sessionOutboxWriter.record(*_)
    }

    def "a refused like writes no event"() {
        given:
        def session = Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).build()
        sessionRepository.findById(1L) >> Optional.of(session)
        sessionGate.require(session, _, _, _, _, _) >> session

        when:
        sessionService.likeSession(1L, UUID.randomUUID())

        then:
        1 * postService.likeSessionPost(999L, _) >> { throw new ConflictException("POST_ALREADY_LIKED", "x", null) }
        thrown(ConflictException)
        0 * sessionOutboxWriter.record(*_)
    }

    def "unlikeSession writes session.like.removed for the creator"() {
        given:
        def creator = UUID.randomUUID()
        def liker = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(creator).build()
        sessionRepository.findById(1L) >> Optional.of(session)
        sessionGate.require(session, _, _, _, _, _) >> session

        when:
        sessionService.unlikeSession(1L, liker)

        then:
        1 * postService.unlikeSessionPost(999L, liker)
        1 * sessionOutboxWriter.record("session.like.removed", { SessionLikeRemovedEvent e ->
            e.sessionId == 1L && e.actorId == liker && e.recipientUserId == creator })
    }

    def "likeSessionComment and unlikeSessionComment write the comment-like events for the comment's author, not for one's own comment"() {
        given:
        def author = UUID.randomUUID()
        def liker = UUID.randomUUID()
        def session = Session.builder().id(1L).postId(999L).createdBy(UUID.randomUUID()).build()
        sessionRepository.findById(1L) >> Optional.of(session)
        sessionGate.require(session, _, _, _, _, _) >> session

        when:
        sessionService.likeSessionComment(1L, 5L, liker)
        sessionService.unlikeSessionComment(1L, 5L, liker)

        then:
        1 * commentService.likeSessionComment(999L, 5L, liker) >> author
        1 * commentService.unlikeSessionComment(999L, 5L, liker) >> author
        1 * sessionOutboxWriter.record("session.comment_like.created", { SessionCommentLikedEvent e ->
            e.sessionId == 1L && e.commentId == 5L && e.actorId == liker && e.recipientUserId == author })
        1 * sessionOutboxWriter.record("session.comment_like.removed", { SessionCommentLikeRemovedEvent e ->
            e.sessionId == 1L && e.commentId == 5L && e.recipientUserId == author })

        when:
        sessionService.likeSessionComment(1L, 6L, liker)
        sessionService.unlikeSessionComment(1L, 6L, liker)

        then:
        1 * commentService.likeSessionComment(999L, 6L, liker) >> liker
        1 * commentService.unlikeSessionComment(999L, 6L, liker) >> liker
        0 * sessionOutboxWriter.record(*_)
    }
}
