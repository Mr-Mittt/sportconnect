package com.sportconnect.session.reminder

import com.sportconnect.location.api.dto.LocationResponse
import com.sportconnect.location.api.service.LocationService
import com.sportconnect.session.api.dto.ReminderAreaType
import com.sportconnect.session.api.dto.ReminderTimeMode
import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.entity.Session
import com.sportconnect.session.repository.SessionRepository
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject

import java.time.Instant

/** SESSION-111: who a newly scheduled session notifies. The reminder query itself (the mode rules in SQL) is covered by the integration test. */
class SessionReminderMatcherSpec extends Specification {

    static final Long SESSION = 7L
    static final Long SPORT = 3L
    static final Long LOCATION = 11L
    static final Long VENUE_REGION = 21L
    static final UUID HOST = UUID.randomUUID()
    static final Instant START = Instant.parse("2027-01-20T11:00:00Z")
    static final Instant END = Instant.parse("2027-01-20T13:00:00Z")

    SessionRepository sessions = Mock()
    SessionReminderRepository reminders = Mock()
    SessionReminderMatchWriter writer = Mock()
    LocationService locations = Mock()
    UserService users = Mock()

    @Subject
    SessionReminderMatcher matcher = new SessionReminderMatcher(sessions, reminders, writer, locations, users)

    UUID a = UUID.randomUUID()
    UUID b = UUID.randomUUID()
    UUID c = UUID.randomUUID()
    Set<UUID> deactivated = [] as Set

    def setup() {
        locations.getLocation(LOCATION) >> LocationResponse.builder().id(LOCATION).sportId(SPORT).regionId(VENUE_REGION).build()
        users.getActiveUserIds(_) >> { args -> (args[0] as Set) - deactivated }
    }

    private Session session(Map overrides = [:]) {
        def s = Session.builder().id(SESSION).createdBy(HOST).sportId(SPORT).locationId(LOCATION).isPublic(true)
                .status(SessionStatus.SCHEDULED).scheduledStart(START).scheduledEndAt(END).build()
        overrides.each { k, v -> s."$k" = v }
        s
    }

    private static SessionReminderMatchRow row(UUID user, long venue, long region) {
        new SessionReminderMatchRow(user, venue, region)
    }

    def "a venue reminder notifies the player once, with the host as actor"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session())

        when:
        def notified = matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(SPORT, LOCATION, START, END, _, ReminderAreaType.LOCATION, ReminderAreaType.PROFILE_REGION,
                ReminderTimeMode.WINDOW, ReminderTimeMode.BEFORE, ReminderTimeMode.AFTER, _) >> [row(a, 2, 1)]
        1 * writer.write(SESSION, HOST, [a])
        notified == 1
    }

    def "a session with no end is matched on its start"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session(scheduledEndAt: null))

        when:
        matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(SPORT, LOCATION, START, START, *_) >> []
    }

    def "the host is never notified, nor a deactivated account"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session())
        deactivated << c

        when:
        def notified = matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(*_) >> [row(a, 1, 0), row(HOST, 1, 0), row(c, 1, 0)]
        1 * writer.write(SESSION, HOST, [a])
        notified == 1
    }

    def "a region reminder notifies a player whose profile region is the venue's, and no one else"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session())

        when:
        def notified = matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(*_) >> [row(a, 0, 1), row(b, 0, 1), row(c, 0, 1)]
        1 * users.getRegionIdsByUserIds([a, b, c]) >> [(a): VENUE_REGION, (b): 99L]
        1 * writer.write(SESSION, HOST, [a])
        notified == 1
    }

    def "a venue with no region matches no region reminder and reads no profile"() {
        given:
        def other = Mock(LocationService)
        matcher = new SessionReminderMatcher(sessions, reminders, writer, other, users)
        other.getLocation(LOCATION) >> LocationResponse.builder().id(LOCATION).sportId(SPORT).regionId(null).build()
        sessions.findById(SESSION) >> Optional.of(session())

        when:
        def notified = matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(*_) >> [row(a, 0, 1), row(b, 1, 1)]
        0 * users.getRegionIdsByUserIds(_)
        1 * writer.write(SESSION, HOST, [b])
        notified == 1
    }

    def "a player with a venue and a region reminder is notified once and needs no profile read"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session())

        when:
        matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(*_) >> [row(a, 1, 3)]
        0 * users.getRegionIdsByUserIds(_)
        1 * writer.write(SESSION, HOST, [a])
    }

    def "a session that no longer qualifies queries nothing"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session(overrides))

        when:
        def notified = matcher.match(SESSION)

        then:
        0 * reminders._
        0 * writer._
        notified == 0

        where:
        overrides << [[status: SessionStatus.CANCELLED], [status: SessionStatus.PREPARING], [isPublic: false],
                      [isPublic: null], [sportId: null], [locationId: null]]
    }

    def "a missing session is nothing to do"() {
        given:
        sessions.findById(SESSION) >> Optional.empty()

        when:
        def notified = matcher.match(SESSION)

        then:
        0 * reminders._
        notified == 0
    }

    def "a group session that is public is matched like any other (no standalone rule)"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session(groupId: 5L))

        when:
        matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(*_) >> [row(a, 1, 0)]
        1 * writer.write(SESSION, HOST, [a])
    }

    def "a full chunk is followed by the next one from the last player, a short one ends it, one write per chunk"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session())
        def first = (1..SessionReminderMatcher.CHUNK).collect { row(UUID.randomUUID(), 1, 0) }
        def last = first.last().userId()

        when:
        def notified = matcher.match(SESSION)

        then:
        1 * reminders.findMatchingUsers(SPORT, LOCATION, START, END, new UUID(0L, 0L), *_) >> first
        1 * reminders.findMatchingUsers(SPORT, LOCATION, START, END, last, *_) >> [row(b, 1, 0)]
        1 * writer.write(SESSION, HOST, { it.size() == SessionReminderMatcher.CHUNK })
        1 * writer.write(SESSION, HOST, [b])
        notified == SessionReminderMatcher.CHUNK + 1
    }

    def "one session never goes past the chunk bound"() {
        given:
        sessions.findById(SESSION) >> Optional.of(session())

        when:
        def notified = matcher.match(SESSION)

        then:
        SessionReminderMatcher.MAX_CHUNKS * reminders.findMatchingUsers(*_) >> {
            (1..SessionReminderMatcher.CHUNK).collect { row(UUID.randomUUID(), 1, 0) }
        }
        SessionReminderMatcher.MAX_CHUNKS * writer.write(*_)
        notified == SessionReminderMatcher.CHUNK * SessionReminderMatcher.MAX_CHUNKS
    }
}
