package com.sportconnect.session.reminder

import spock.lang.Specification
import spock.lang.Subject

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** SESSION-110: the prune loop and its boundary. At 00:10 on 20/1 Vietnam time (17:10 UTC on the 19th) today is the 20th, so the 19th goes. */
class SessionReminderPrunerSpec extends Specification {

    SessionReminderRepository repository = Mock()
    ReminderCalendar calendar = new ReminderCalendar("Asia/Ho_Chi_Minh")

    @Subject
    SessionReminderPruner pruner = new SessionReminderPruner(repository, calendar)

    def setup() {
        calendar.clock = Clock.fixed(Instant.parse("2027-01-19T17:10:00Z"), ZoneOffset.UTC)
    }

    def "it deletes what is dated before today in Vietnam, so the 19th goes at 00:10 on the 20th"() {
        when:
        def total = pruner.prune()

        then:
        1 * repository.deleteLapsedBatch(LocalDate.of(2027, 1, 20), 1000) >> 3
        total == 3
    }

    def "it keeps going while a batch is full and stops at the first short one"() {
        when:
        def total = pruner.prune()

        then:
        3 * repository.deleteLapsedBatch(_, 1000) >>> [1000, 1000, 5]
        total == 2005
    }

    def "a run never takes more than the batch cap"() {
        when:
        def total = pruner.prune()

        then:
        SessionReminderPruner.MAX_BATCHES * repository.deleteLapsedBatch(_, 1000) >> 1000
        total == 1000 * SessionReminderPruner.MAX_BATCHES
    }
}
