package com.sportconnect.session.season

import com.sportconnect.session.api.dto.SessionStatus
import com.sportconnect.session.entity.Session
import spock.lang.Specification
import spock.lang.Unroll

import java.time.Instant

/**
 * SESSION-91: the adding gate and the counting gate, both on the session's END time against the season's half-open window [startAt, endAt).
 */
class SeasonLinkRulesSpec extends Specification {

    def start = Instant.parse("2026-12-01T00:00:00Z")
    def end = Instant.parse("2027-01-01T00:00:00Z")

    @Unroll
    def "the adding gate: #label"() {
        expect:
        SeasonLinkRules.addRefusal(start, end, status, sessionEnd) == reason

        where:
        label                                            | status                  | sessionEnd                            || reason
        "a scheduled session ending inside"              | SessionStatus.SCHEDULED | Instant.parse("2026-12-10T08:00:00Z") || null
        "an ongoing session ending inside"               | SessionStatus.ONGOING   | Instant.parse("2026-12-10T08:00:00Z") || null
        "a completed session ending inside"              | SessionStatus.COMPLETED | Instant.parse("2026-12-10T08:00:00Z") || null
        "a session ending exactly at the start"          | SessionStatus.SCHEDULED | Instant.parse("2026-12-01T00:00:00Z") || null
        "a session ending the last instant before the end" | SessionStatus.SCHEDULED | Instant.parse("2026-12-31T23:59:59Z") || null
        "a session ending exactly at the exclusive end"  | SessionStatus.SCHEDULED | Instant.parse("2027-01-01T00:00:00Z") || "OUT_OF_RANGE"
        "a session ending before the start"              | SessionStatus.COMPLETED | Instant.parse("2026-11-30T23:59:59Z") || "OUT_OF_RANGE"
        "a cancelled session ending inside"              | SessionStatus.CANCELLED | Instant.parse("2026-12-10T08:00:00Z") || "CANCELLED"
        "a cancelled session outside (the status first)" | SessionStatus.CANCELLED | Instant.parse("2025-01-01T00:00:00Z") || "CANCELLED"
        "a preparing draft ending inside"                | SessionStatus.PREPARING | Instant.parse("2026-12-10T08:00:00Z") || "NOT_SCHEDULED"
    }

    @Unroll
    def "the counting gate: #label"() {
        expect:
        SeasonLinkRules.counts(start, end, status, sessionEnd) == counted

        where:
        label                                  | status                  | sessionEnd                            || counted
        "a completed session ending inside"    | SessionStatus.COMPLETED | Instant.parse("2026-12-10T08:00:00Z") || true
        "a completed session ending at the start" | SessionStatus.COMPLETED | Instant.parse("2026-12-01T00:00:00Z") || true
        "a completed session ending at the end"  | SessionStatus.COMPLETED | Instant.parse("2027-01-01T00:00:00Z") || false
        "a completed session ending before"    | SessionStatus.COMPLETED | Instant.parse("2026-11-30T23:00:00Z") || false
        "a scheduled session ending inside"    | SessionStatus.SCHEDULED | Instant.parse("2026-12-10T08:00:00Z") || false
        "an ongoing session ending inside"     | SessionStatus.ONGOING   | Instant.parse("2026-12-10T08:00:00Z") || false
        "a cancelled session ending inside"    | SessionStatus.CANCELLED | Instant.parse("2026-12-10T08:00:00Z") || false
    }

    def "a session crossing the last midnight belongs to the season its END is in"() {
        given: "starts on the last day of the season, ends after the exclusive end"
        def session = new Session()
        session.scheduledStart = Instant.parse("2026-12-31T23:00:00Z")
        session.scheduledEndAt = Instant.parse("2027-01-01T01:00:00Z")

        expect:
        !SeasonLinkRules.counts(start, end, SessionStatus.COMPLETED, session.effectiveEnd())
        SeasonLinkRules.counts(end, Instant.parse("2027-02-01T00:00:00Z"), SessionStatus.COMPLETED, session.effectiveEnd())
    }

    def "a session with no end is read at its start"() {
        given:
        def session = new Session()
        session.scheduledStart = Instant.parse("2026-12-10T08:00:00Z")

        expect:
        session.effectiveEnd() == Instant.parse("2026-12-10T08:00:00Z")
        SeasonLinkRules.addRefusal(start, end, SessionStatus.SCHEDULED, session.effectiveEnd()) == null
    }
}
