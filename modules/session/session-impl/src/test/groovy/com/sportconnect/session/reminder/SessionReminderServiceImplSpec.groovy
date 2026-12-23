package com.sportconnect.session.reminder

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.location.api.dto.LocationResponse
import com.sportconnect.location.api.service.LocationService
import com.sportconnect.session.api.dto.CreateSessionReminderRequest
import com.sportconnect.session.api.dto.ReminderAreaType
import com.sportconnect.session.api.dto.ReminderTimeMode
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.dto.UserResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject
import spock.lang.Unroll

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset

/** SESSION-110: the create rules, the cap, the zone of "past" and the owner-only delete. The clock is 2027-01-19 20:00 UTC = 2027-01-20 03:00 in Vietnam. */
class SessionReminderServiceImplSpec extends Specification {

    static final UUID USER = UUID.randomUUID()
    static final Long SPORT = 7L
    static final Long LOCATION = 70L

    SessionReminderRepository repository = Mock()
    UserSportProfileService profiles = Mock()
    LocationService locations = Mock()
    UserService users = Mock()
    ReminderCalendar calendar = new ReminderCalendar("Asia/Ho_Chi_Minh")

    @Subject
    SessionReminderServiceImpl service

    def setup() {
        calendar.clock = Clock.fixed(Instant.parse("2027-01-19T20:00:00Z"), ZoneOffset.UTC)
        service = new SessionReminderServiceImpl(repository, calendar, profiles, locations, users)
        profiles.hasActiveProfileForActiveSport(USER, SPORT) >> true
        repository.countActive(_, _) >> 0L
        locations.getLocation(LOCATION) >> LocationResponse.builder().id(LOCATION).sportId(SPORT).build()
        repository.save(_) >> { SessionReminder r -> r.id = 1L; r }
    }

    private static CreateSessionReminderRequest venue(Map overrides = [:]) {
        def r = CreateSessionReminderRequest.builder().sportId(SPORT).areaType(ReminderAreaType.LOCATION).locationId(LOCATION)
                .date(LocalDate.of(2027, 1, 20)).timeMode(ReminderTimeMode.WINDOW)
                .timeFrom(LocalTime.of(18, 0)).timeTo(LocalTime.of(21, 0)).build()
        overrides.each { k, v -> r."$k" = v }
        r
    }

    def "creates a venue window reminder and returns it"() {
        when:
        def response = service.create(USER, venue())

        then:
        1 * repository.save({ SessionReminder r ->
            r.userId == USER && r.sportId == SPORT && r.areaType == ReminderAreaType.LOCATION && r.locationId == LOCATION &&
                    r.remindDate == LocalDate.of(2027, 1, 20) && r.timeMode == ReminderTimeMode.WINDOW &&
                    r.timeFrom == LocalTime.of(18, 0) && r.timeTo == LocalTime.of(21, 0)
        }) >> { SessionReminder r -> r.id = 5L; r }
        response.id == 5L
        response.date == LocalDate.of(2027, 1, 20)
        response.timeFrom == LocalTime.of(18, 0)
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

    private static Exception attempt(Closure call) {
        try {
            call()
            return null
        } catch (Exception e) {
            return e
        }
    }

    @Unroll
    def "a #mode reminder with from=#from and to=#to gives #expected"() {
        when:
        def failure = attempt { service.create(USER, venue(timeMode: mode, timeFrom: from, timeTo: to)) }

        then:
        (failure == null ? null : failure.errorCode) == expected

        where:
        mode                     | from                | to                  | expected
        ReminderTimeMode.WINDOW  | LocalTime.of(18, 0) | LocalTime.of(21, 0) | null
        ReminderTimeMode.WINDOW  | LocalTime.of(21, 0) | LocalTime.of(18, 0) | "SESSION_REMINDER_TIME_INVALID"
        ReminderTimeMode.WINDOW  | LocalTime.of(18, 0) | LocalTime.of(18, 0) | "SESSION_REMINDER_TIME_INVALID"
        ReminderTimeMode.WINDOW  | LocalTime.of(18, 0) | null                | "SESSION_REMINDER_TIME_INVALID"
        ReminderTimeMode.BEFORE  | null                | LocalTime.of(9, 0)  | null
        ReminderTimeMode.BEFORE  | LocalTime.of(8, 0)  | LocalTime.of(9, 0)  | "SESSION_REMINDER_TIME_INVALID"
        ReminderTimeMode.BEFORE  | null                | null                | "SESSION_REMINDER_TIME_INVALID"
        ReminderTimeMode.AFTER   | LocalTime.of(18, 0) | null                | null
        ReminderTimeMode.AFTER   | LocalTime.of(18, 0) | LocalTime.of(20, 0) | "SESSION_REMINDER_TIME_INVALID"
        ReminderTimeMode.AFTER   | null                | null                | "SESSION_REMINDER_TIME_INVALID"
    }

    def "a refused time rule saves nothing"() {
        when:
        service.create(USER, venue(timeFrom: LocalTime.of(21, 0), timeTo: LocalTime.of(18, 0)))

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

    def "yesterday in Vietnam is past for a caller with no zone, and today is not"() {
        when:
        service.create(USER, venue(date: LocalDate.of(2027, 1, 19)))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "SESSION_REMINDER_DATE_PAST"
        0 * repository.save(_)

        when:
        service.create(USER, venue(date: LocalDate.of(2027, 1, 20)))

        then:
        noExceptionThrown()
    }

    def "the past test follows the caller's own zone"() {
        when: "it is still the 19th in UTC, so the 19th is not past for a caller in UTC"
        service.create(USER, venue(date: LocalDate.of(2027, 1, 19), viewerZoneId: "UTC"))

        then:
        noExceptionThrown()
    }

    def "a viewer zone that is not an IANA zone is a technical 400"() {
        when:
        service.create(USER, venue(viewerZoneId: "Mars/Base"))

        then:
        thrown(BadRequestException)
    }

    def "no active profile for the sport refuses the reminder"() {
        given:
        def other = Mock(UserSportProfileService)
        service = new SessionReminderServiceImpl(repository, calendar, other, locations, users)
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
        service = new SessionReminderServiceImpl(repository, calendar, profiles, other, users)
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
        service = new SessionReminderServiceImpl(repo, calendar, profiles, locations, users)
        repo.countActive(USER, LocalDate.of(2027, 1, 20)) >> active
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
        service = new SessionReminderServiceImpl(repo, calendar, profiles, locations, users)
        repo.countActive(USER, _) >> 10L

        when:
        service.create(USER, venue())

        then:
        thrown(ConflictException)
        0 * repo.save(_)
    }

    def "the cap counts from today in the app zone"() {
        given:
        def repo = Mock(SessionReminderRepository)
        service = new SessionReminderServiceImpl(repo, calendar, profiles, locations, users)
        repo.save(_) >> { SessionReminder r -> r }

        when:
        service.create(USER, venue())

        then:
        1 * repo.countActive(USER, LocalDate.of(2027, 1, 20)) >> 0L
    }

    def "list returns the caller's active reminders from today in the app zone"() {
        given:
        def reminder = SessionReminder.builder().id(3L).userId(USER).sportId(SPORT).areaType(ReminderAreaType.LOCATION)
                .locationId(LOCATION).remindDate(LocalDate.of(2027, 1, 21)).timeMode(ReminderTimeMode.AFTER)
                .timeFrom(LocalTime.of(17, 0)).build()

        when:
        def result = service.list(USER)

        then:
        1 * repository.findActive(USER, LocalDate.of(2027, 1, 20)) >> [reminder]
        result*.id == [3L]
        result[0].timeMode == ReminderTimeMode.AFTER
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
