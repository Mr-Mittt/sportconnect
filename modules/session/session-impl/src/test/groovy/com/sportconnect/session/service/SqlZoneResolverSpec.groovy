package com.sportconnect.session.service

import com.sportconnect.common.exception.BadRequestException
import spock.lang.Specification

import java.time.ZoneId
import java.util.function.Supplier

/**
 * The viewer's zone must reach {@code AT TIME ZONE ?} as a name PostgreSQL knows. The list below is what a PostgreSQL on Debian 13
 * reports: the city names, no legacy alias such as Asia/Saigon. The real-database proof is {@code SqlZoneResolverPostgresTest}.
 */
class SqlZoneResolverSpec extends Specification {

    static final List<String> DEBIAN_13 = ["Asia/Ho_Chi_Minh", "Asia/Kolkata", "Europe/Paris", "UTC", "Etc/GMT-7", "Etc/UTC"]

    SqlZoneResolver resolver(Collection<String> names) {
        new SqlZoneResolver({ names } as Supplier)
    }

    def "a zone the database knows passes through untouched"() {
        expect:
        resolver(DEBIAN_13).toSqlZone(ZoneId.of("Asia/Ho_Chi_Minh")).getId() == "Asia/Ho_Chi_Minh"
    }

    def "a legacy alias the database does not know becomes the known zone with the same rules"() {
        expect:
        resolver(DEBIAN_13).toSqlZone(ZoneId.of(alias)).getId() == known

        where:
        alias           | known
        "Asia/Saigon"   | "Asia/Ho_Chi_Minh"
        "Asia/Calcutta" | "Asia/Kolkata"
    }

    def "a fixed offset is mapped to a zone of that offset, never passed as a POSIX string (PostgreSQL reads +07:00 backwards)"() {
        expect:
        resolver(DEBIAN_13).toSqlZone(ZoneId.of("+07:00")).getId() == "Etc/GMT-7"
    }

    def "real city names are preferred over the Etc zones when several have equal rules"() {
        given: "Etc/GMT-7 sorts before Asia/Ho_Chi_Minh alphabetically only by accident of the list; the choice must not depend on it"
        def r = resolver(["Etc/GMT-7", "Asia/Bangkok", "Asia/Ho_Chi_Minh"])

        expect: "Bangkok and Ho Chi Minh differ in history, so only the real equal is chosen"
        r.toSqlZone(ZoneId.of("Asia/Saigon")).getId() == "Asia/Ho_Chi_Minh"
    }

    def "when no known zone has equal rules, one that agrees from 2000 on is used (tz data of different versions)"() {
        given: "Bangkok and Ho Chi Minh differ only in the history before 1975, like an old JDK's CST6CDT against America/Chicago"
        def r = resolver(["Asia/Bangkok", "Europe/Paris"])

        expect:
        !ZoneId.of("Asia/Ho_Chi_Minh").getRules().equals(ZoneId.of("Asia/Bangkok").getRules())
        r.toSqlZone(ZoneId.of("Asia/Ho_Chi_Minh")).getId() == "Asia/Bangkok"
    }

    def "an exactly equal zone wins over one that only agrees from 2000"() {
        expect:
        resolver(["Asia/Bangkok", "Asia/Ho_Chi_Minh"]).toSqlZone(ZoneId.of("Asia/Saigon")).getId() == "Asia/Ho_Chi_Minh"
    }

    def "agreeing from 2000 needs the same offset and the same recurring rule"() {
        expect:
        !SqlZoneResolver.agreeFrom2000(ZoneId.of("Asia/Ho_Chi_Minh").getRules(), ZoneId.of("Europe/Paris").getRules())
        !SqlZoneResolver.agreeFrom2000(ZoneId.of("America/Chicago").getRules(), ZoneId.of("America/Denver").getRules())
        SqlZoneResolver.agreeFrom2000(ZoneId.of("America/Chicago").getRules(), ZoneId.of("America/Chicago").getRules())
    }

    def "a zone with no equal known zone is a 400, not a database error"() {
        when:
        resolver(DEBIAN_13).toSqlZone(ZoneId.of("America/Argentina/Buenos_Aires"))

        then:
        def e = thrown(BadRequestException)
        e.message.contains("America/Argentina/Buenos_Aires")
    }

    def "when the list cannot be read the zone passes through unchanged"() {
        expect:
        new SqlZoneResolver({ throw new IllegalStateException("no pg_timezone_names on H2") } as Supplier)
                .toSqlZone(ZoneId.of("Asia/Saigon")).getId() == "Asia/Saigon"
        resolver(null).toSqlZone(ZoneId.of("Asia/Saigon")).getId() == "Asia/Saigon"
        resolver([]).toSqlZone(ZoneId.of("Asia/Saigon")).getId() == "Asia/Saigon"
    }

    def "the list is read once, and a resolved alias is remembered"() {
        given:
        int reads = 0
        def r = new SqlZoneResolver({ reads++; DEBIAN_13 } as Supplier)

        when:
        3.times { r.toSqlZone(ZoneId.of("Asia/Saigon")) }
        r.toSqlZone(ZoneId.of("Europe/Paris"))

        then:
        reads == 1
    }
}
