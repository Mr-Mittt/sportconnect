package com.sportconnect.session.reminder

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.location.api.dto.LocationResponse
import com.sportconnect.location.api.service.LocationService
import com.sportconnect.session.api.dto.CreateSessionReminderRequest
import com.sportconnect.session.api.dto.ReminderAreaType
import com.sportconnect.session.api.dto.ReminderTimeMode
import com.sportconnect.session.service.SqlZoneResolver
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.dto.UserResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject
import spock.lang.Unroll

import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/** SESSION-110: the create rules on an instant range, the cap, the past check and the owner-only delete. The clock is 2027-01-19 20:00 UTC. */
class SessionReminderServiceImplSpec extends Specification {

    static final UUID USER = UUID.randomUUID()
    static final Long SPORT = 7L
    static final Long LOCATION = 70L
    static final Instant NOW = Instant.parse("2027-01-19T20:00:00Z")
    static final Instant FROM = Instant.parse("2027-01-20T11:00:00Z")
    static final Instant TO = Instant.parse("2027-01-20T14:00:00Z")

    SessionReminderRepository repository = Mock()
    UserSportProfileService profiles = Mock()
    LocationService locations = Mock()
    UserService users = Mock()
    SqlZoneResolver sqlZones = Mock()
    Map<String, ZoneId> aliases = [:]
    ReminderCalendar calendar = new ReminderCalendar("Asia/Ho_Chi_Minh")

    @Subject
    SessionReminderServiceImpl service

    def setup() {
        calendar.clock = Clock.fixed(NOW, ZoneOffset.UTC)
        service = new SessionReminderServiceImpl(repository, calendar, profiles, locations, users, sqlZones)
        sqlZones.toSqlZone(_) >> { ZoneId z ->
            if (z.id == "SystemV/AST4") {
                throw new BadRequestException("viewerZoneId is not supported: SystemV/AST4")
            }
            aliases.getOrDefault(z.id, z)
        }
        profiles.hasActiveProfileForActiveSport(USER, SPORT) >> true
        repository.countActive(_, _) >> 0L
        locations.getLocation(LOCATION) >> LocationResponse.builder().id(LOCATION).sportId(SPORT).build()
        repository.save(_) >> { SessionReminder r -> r.id = 1L; r }
    }

    private static CreateSessionReminderRequest venue(Map overrides = [:]) {
        def r = CreateSessionReminderRequest.builder().sportId(SPORT).areaType(ReminderAreaType.LOCATION).locationId(LOCATION)
                .timeMode(ReminderTimeMode.WINDOW).zoneId("Asia/Ho_Chi_Minh").fromAt(FROM).toAt(TO).build()
        overrides.each { k, v -> r."$k" = v }
        r
    }

    private static Exception attempt(Closure call) {
        try {
            call()
            return null
        } catch (Exception e) {
            return e
        }
    }

    def "creates a venue reminder, stores the range as sent and returns it"() {
        when:
        def response = service.create(USER, venue())

        then:
        1 * repository.save({ SessionReminder r ->
            r.userId == USER && r.sportId == SPORT && r.areaType == ReminderAreaType.LOCATION && r.locationId == LOCATION &&
                    r.timeMode == ReminderTimeMode.WINDOW && r.zoneId == "Asia/Ho_Chi_Minh" && r.fromAt == FROM && r.toAt == TO
        }) >> { SessionReminder r -> r.id = 5L; r }
        response.id == 5L
        response.fromAt == FROM
        response.toAt == TO
        response.timeMode == ReminderTimeMode.WINDOW
    }

    def "a region reminder is saved without a venue when the profile has a region"() {
        given:
        users.getUserById(USER) >> UserResponse.builder().regionId(21L).build()

        when:
        service.create(USER, venue(areaType: ReminderAreaType.PROFILE_REGION, locationId: null))

        then:
        1 * repository.save({ SessionReminder r -> r.areaType == ReminderAreaType.PROFILE_REGION && r.locationId == null }) >> { SessionReminder r -> r }
    }

    def "a region reminder is refused when the profile has no region, and nothing is saved"() {
        given:
        users.getUserById(USER) >> UserResponse.builder().regionId(null).build()

        when:
        service.create(USER, venue(areaType: ReminderAreaType.PROFILE_REGION, locationId: null))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_REMINDER_NO_REGION"
        0 * repository.save(_)
    }

    @Unroll
    def "a WINDOW from #from to #to gives #expected"() {
        when:
        def failure = attempt { service.create(USER, venue(fromAt: from ? Instant.parse(from) : null, toAt: to ? Instant.parse(to) : null)) }

        then:
        (failure == null ? null : failure.errorCode) == expected
        failure == null || failure.errorParams == [timeMode: "WINDOW"]

        where:
        from                   | to                     | expected
        "2027-01-20T11:00:00Z" | "2027-01-20T14:00:00Z" | null
        "2027-01-20T11:00:00Z" | "2027-01-21T12:00:00Z" | null
        "2027-01-20T14:00:00Z" | "2027-01-20T11:00:00Z" | "SESSION_REMINDER_TIME_INVALID"
        "2027-01-20T11:00:00Z" | "2027-01-20T11:00:00Z" | "SESSION_REMINDER_TIME_INVALID"
        "2027-01-20T11:00:00Z" | "2027-01-21T12:00:01Z" | "SESSION_REMINDER_TIME_INVALID"
        null                   | "2027-01-20T14:00:00Z" | "SESSION_REMINDER_TIME_INVALID"
        "2027-01-20T11:00:00Z" | null                   | "SESSION_REMINDER_TIME_INVALID"
    }

    def "a refused range saves nothing"() {
        when:
        service.create(USER, venue(fromAt: TO, toAt: FROM))

        then:
        thrown(BadRequestException)
        0 * repository.save(_)
    }

    def "BEFORE runs from the moment of creation to the instant given"() {
        when:
        service.create(USER, venue(timeMode: ReminderTimeMode.BEFORE, fromAt: null, toAt: Instant.parse("2027-01-20T02:00:00Z")))

        then:
        1 * repository.save({ SessionReminder r ->
            r.timeMode == ReminderTimeMode.BEFORE && r.fromAt == NOW && r.toAt == Instant.parse("2027-01-20T02:00:00Z")
        }) >> { SessionReminder r -> r }
    }

    @Unroll
    def "a BEFORE with from=#from and to=#to gives #expected"() {
        when:
        def failure = attempt { service.create(USER, venue(timeMode: ReminderTimeMode.BEFORE, fromAt: from ? Instant.parse(from) : null, toAt: to ? Instant.parse(to) : null)) }

        then:
        (failure == null ? null : failure.errorCode) == expected

        where:
        from                   | to                     | expected
        null                   | "2027-04-19T20:00:00Z" | null
        null                   | "2027-04-19T20:00:01Z" | "SESSION_REMINDER_TIME_INVALID"
        "2027-01-19T21:00:00Z" | "2027-01-20T02:00:00Z" | "SESSION_REMINDER_TIME_INVALID"
        null                   | null                   | "SESSION_REMINDER_TIME_INVALID"
        null                   | "2027-01-19T20:00:00Z" | "SESSION_REMINDER_DATE_PAST"
    }

    def "AFTER runs from the instant given to the start of the next local day in the zone"() {
        when: "18:00 on 20/1 in Vietnam"
        service.create(USER, venue(timeMode: ReminderTimeMode.AFTER, fromAt: Instant.parse("2027-01-20T11:00:00Z"), toAt: null))

        then: "to = 00:00 on 21/1 in Vietnam = 17:00 UTC on the 20th"
        1 * repository.save({ SessionReminder r ->
            r.timeMode == ReminderTimeMode.AFTER && r.fromAt == Instant.parse("2027-01-20T11:00:00Z") &&
                    r.toAt == Instant.parse("2027-01-20T17:00:00Z")
        }) >> { SessionReminder r -> r }
    }

    def "AFTER reads the next day in the zone it was set in"() {
        when: "18:00 on 20/1 in New York is 23:00 UTC"
        service.create(USER, venue(timeMode: ReminderTimeMode.AFTER, zoneId: "America/New_York",
                fromAt: Instant.parse("2027-01-20T23:00:00Z"), toAt: null))

        then: "to = 00:00 on 21/1 in New York = 05:00 UTC"
        1 * repository.save({ SessionReminder r ->
            r.zoneId == "America/New_York" && r.toAt == Instant.parse("2027-01-21T05:00:00Z")
        }) >> { SessionReminder r -> r }
    }

    def "AFTER with an end of its own, or without a start, is invalid"() {
        when:
        service.create(USER, venue(timeMode: ReminderTimeMode.AFTER, fromAt: FROM, toAt: TO))

        then:
        thrown(BadRequestException)

        when:
        service.create(USER, venue(timeMode: ReminderTimeMode.AFTER, fromAt: null, toAt: null))

        then:
        thrown(BadRequestException)
    }

    def "a legacy zone name is converted to the zone the database knows, so the prune finds it"() {
        given:
        aliases["Asia/Saigon"] = ZoneId.of("Asia/Ho_Chi_Minh")

        when:
        service.create(USER, venue(zoneId: "Asia/Saigon"))

        then:
        1 * repository.save({ SessionReminder r -> r.zoneId == "Asia/Ho_Chi_Minh" }) >> { SessionReminder r -> r }
    }

    def "a zone the database has no equivalent for is a technical 400 and saves nothing"() {
        when:
        service.create(USER, venue(zoneId: "SystemV/AST4"))

        then:
        def e = thrown(BadRequestException)
        e.message.contains("zoneId is not supported")
        0 * repository.save(_)
    }

    def "a zone that is not an IANA zone is a technical 400 and saves nothing"() {
        when:
        service.create(USER, venue(zoneId: "Mars/Base"))

        then:
        thrown(BadRequestException)
        0 * repository.save(_)
    }

    def "an area without its place, or a region with a place, is a technical 400"() {
        when:
        service.create(USER, venue(locationId: null))

        then:
        thrown(BadRequestException)

        when:
        service.create(USER, venue(areaType: ReminderAreaType.PROFILE_REGION))

        then:
        thrown(BadRequestException)
    }

    def "a range that has ended is past, one that ends later is not"() {
        when:
        service.create(USER, venue(fromAt: Instant.parse("2027-01-19T17:00:00Z"), toAt: Instant.parse("2027-01-19T20:00:00Z")))

        then: "it ends exactly now"
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_REMINDER_DATE_PAST"
        0 * repository.save(_)

        when:
        service.create(USER, venue(fromAt: Instant.parse("2027-01-19T17:00:00Z"), toAt: Instant.parse("2027-01-19T20:00:01Z")))

        then:
        noExceptionThrown()
    }

    def "no active profile for the sport refuses the reminder"() {
        given:
        def other = Mock(UserSportProfileService)
        service = new SessionReminderServiceImpl(repository, calendar, other, locations, users, sqlZones)
        other.hasActiveProfileForActiveSport(USER, SPORT) >> false

        when:
        service.create(USER, venue())

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_REMINDER_NO_SPORT_PROFILE"
        0 * repository.save(_)
    }

    def "a venue of another sport is refused with the session's mismatch code"() {
        given:
        def other = Mock(LocationService)
        service = new SessionReminderServiceImpl(repository, calendar, profiles, other, users, sqlZones)
        other.getLocation(LOCATION) >> LocationResponse.builder().id(LOCATION).sportId(99L).build()

        when:
        service.create(USER, venue())

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_LOCATION_SPORT_MISMATCH"
        0 * repository.save(_)
    }

    @Unroll
    def "with #active active reminders the create gives #expected"() {
        given:
        def repo = Mock(SessionReminderRepository)
        service = new SessionReminderServiceImpl(repo, calendar, profiles, locations, users, sqlZones)
        repo.countActive(USER, NOW) >> active
        repo.save(_) >> { SessionReminder r -> r }

        when:
        def failure = attempt { service.create(USER, venue()) }

        then:
        (failure == null ? null : failure.errorCode) == expected
        failure == null || failure.errorParams == [max: 10]

        where:
        active | expected
        0L     | null
        9L     | null
        10L    | "SESSION_REMINDER_LIMIT_REACHED"
        11L    | "SESSION_REMINDER_LIMIT_REACHED"
    }

    def "a refused cap saves nothing and is a 409"() {
        given:
        def repo = Mock(SessionReminderRepository)
        service = new SessionReminderServiceImpl(repo, calendar, profiles, locations, users, sqlZones)
        repo.countActive(USER, _) >> 10L

        when:
        service.create(USER, venue())

        then:
        thrown(ConflictException)
        0 * repo.save(_)
    }

    def "the cap counts the reminders that have not ended by now"() {
        given:
        def repo = Mock(SessionReminderRepository)
        service = new SessionReminderServiceImpl(repo, calendar, profiles, locations, users, sqlZones)
        repo.save(_) >> { SessionReminder r -> r }

        when:
        service.create(USER, venue())

        then:
        1 * repo.countActive(USER, NOW) >> 0L
    }

    def "list returns the caller's reminders that have not ended, soonest first as the repository gives them"() {
        given:
        def reminder = SessionReminder.builder().id(3L).userId(USER).sportId(SPORT).areaType(ReminderAreaType.LOCATION)
                .locationId(LOCATION).timeMode(ReminderTimeMode.AFTER).fromAt(FROM).toAt(TO).build()

        when:
        def result = service.list(USER)

        then:
        1 * repository.findActive(USER, NOW) >> [reminder]
        result*.id == [3L]
        result[0].timeMode == ReminderTimeMode.AFTER
        result[0].fromAt == FROM
        result[0].toAt == TO
    }

    def "delete removes the caller's own reminder"() {
        given:
        def reminder = SessionReminder.builder().id(3L).userId(USER).build()

        when:
        service.delete(USER, 3L)

        then:
        1 * repository.findByIdAndUserId(3L, USER) >> Optional.of(reminder)
        1 * repository.delete(reminder)
    }

    def "deleting a reminder that is not the caller's is a 404 and deletes nothing"() {
        when:
        service.delete(USER, 3L)

        then:
        1 * repository.findByIdAndUserId(3L, USER) >> Optional.empty()
        def e = thrown(NotFoundException)
        e.errorCode == "SESSION_REMINDER_NOT_FOUND"
        0 * repository.delete(_)
    }
}
