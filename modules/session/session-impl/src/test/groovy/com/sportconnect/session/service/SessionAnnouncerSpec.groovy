package com.sportconnect.session.service

import com.sportconnect.location.api.dto.LocationResponse
import com.sportconnect.location.api.service.LocationService
import com.sportconnect.session.api.dto.ParticipantStatus
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.entity.Session
import com.sportconnect.session.repository.SessionParticipantRepository
import com.sportconnect.session.repository.SessionRepository
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.user.api.dto.UserResponse
import com.sportconnect.user.api.service.UserService
import org.springframework.dao.DataIntegrityViolationException
import spock.lang.Specification
import spock.lang.Subject

import static com.sportconnect.session.service.SessionAnnouncer.Outcome

/** SESSION-100: the rule behind the announcement post, one case per reason a post is not made. */
class SessionAnnouncerSpec extends Specification {

    SessionRepository sessionRepository = Mock()
    SessionParticipantRepository participantRepository = Mock()
    LocationService locationService = Mock()
    UserService userService = Mock()
    PostService postService = Mock()

    @Subject
    SessionAnnouncer announcer = new SessionAnnouncer(sessionRepository, participantRepository, locationService, userService, postService)

    UUID host = UUID.randomUUID()

    private Session session(Map overrides = [:]) {
        def b = Session.builder().id(7L).createdBy(host).sportId(3L).title("Friday hoops").locationId(11L)
                .status(SessionStatus.SCHEDULED).isPublic(true).capacity(10).initialSlot(0)
        overrides.each { k, v -> b."$k"(v) }
        b.build()
    }

    private void happyPath(Session s = session()) {
        sessionRepository.findById(7L) >> Optional.of(s)
        participantRepository.countBySessionIdAndStatus(7L, ParticipantStatus.JOINED) >> 1L
        userService.getActiveUserIds([host]) >> ([host] as Set)
        locationService.getLocationsByIds([11L]) >> [(11L): LocationResponse.builder().id(11L).countryId(1L).regionId(21L).build()]
    }

    def "a scheduled public standalone session with a slot, an active host and a location region creates the post"() {
        given:
        happyPath()

        when:
        def outcome = announcer.announce(7L)

        then:
        1 * postService.createSessionAnnouncementPost(host, 7L, 3L, 1L, 21L, "Friday hoops") >> true
        outcome == Outcome.CREATED
    }

    def "a session whose location has no region takes the host's own region"() {
        given:
        sessionRepository.findById(7L) >> Optional.of(session())
        participantRepository.countBySessionIdAndStatus(7L, ParticipantStatus.JOINED) >> 1L
        userService.getActiveUserIds([host]) >> ([host] as Set)
        locationService.getLocationsByIds([11L]) >> [(11L): LocationResponse.builder().id(11L).countryId(1L).build()]
        userService.getUserById(host) >> UserResponse.builder().id(host).countryId(2L).regionId(33L).build()

        when:
        def outcome = announcer.announce(7L)

        then:
        1 * postService.createSessionAnnouncementPost(host, 7L, 3L, 2L, 33L, "Friday hoops") >> true
        outcome == Outcome.CREATED
    }

    def "a session with no location takes the host's own region"() {
        given:
        happyPath(session(locationId: null))
        userService.getUserById(host) >> UserResponse.builder().id(host).countryId(2L).regionId(33L).build()

        when:
        announcer.announce(7L)

        then:
        0 * locationService._
        1 * postService.createSessionAnnouncementPost(host, 7L, 3L, 2L, 33L, "Friday hoops") >> true
    }

    def "no region on the location nor on the host creates nothing"() {
        given:
        happyPath(session(locationId: null))
        userService.getUserById(host) >> UserResponse.builder().id(host).build()

        when:
        def outcome = announcer.announce(7L)

        then:
        0 * postService._
        outcome == Outcome.NO_REGION
    }

    def "no post for a #why session"() {
        given:
        happyPath(session(overrides))

        when:
        def result = announcer.announce(7L)

        then:
        0 * postService._
        result == outcome

        where:
        why                   | overrides                                   | outcome
        'PREPARING'           | [status: SessionStatus.PREPARING]           | Outcome.NOT_SCHEDULED
        'private'             | [isPublic: false]                           | Outcome.NOT_PUBLIC
        'group'               | [groupId: 5L]                               | Outcome.GROUP_SESSION
        'sport-less'          | [sportId: null]                             | Outcome.NO_SPORT
        'full (capacity 1)'   | [capacity: 1]                               | Outcome.NO_OPEN_SLOT
        'initial-slot-filled' | [capacity: 5, initialSlot: 4]               | Outcome.NO_OPEN_SLOT
    }

    def "a deactivated host announces nothing"() {
        given:
        sessionRepository.findById(7L) >> Optional.of(session())
        participantRepository.countBySessionIdAndStatus(7L, ParticipantStatus.JOINED) >> 1L
        userService.getActiveUserIds([host]) >> ([] as Set)

        when:
        def outcome = announcer.announce(7L)

        then:
        0 * postService._
        outcome == Outcome.HOST_INACTIVE
    }

    def "an unknown session announces nothing"() {
        given:
        sessionRepository.findById(7L) >> Optional.empty()

        when:
        def outcome = announcer.announce(7L)

        then:
        0 * postService._
        outcome == Outcome.SESSION_NOT_FOUND
    }

    def "a session that already has its post is reported as already announced"() {
        given:
        happyPath()

        when:
        def outcome = announcer.announce(7L)

        then:
        1 * postService.createSessionAnnouncementPost(*_) >> false
        outcome == Outcome.ALREADY_ANNOUNCED
    }

    def "the race for the unique key is absorbed"() {
        given:
        happyPath()

        when:
        def outcome = announcer.announce(7L)

        then:
        1 * postService.createSessionAnnouncementPost(*_) >> { throw new DataIntegrityViolationException("uq_posts_source_session_id") }
        outcome == Outcome.ALREADY_ANNOUNCED
    }
}
