package com.sportconnect.session.job

import com.sportconnect.session.reminder.SessionReminderPruner
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.scheduling.support.CronExpression
import spock.lang.Specification
import spock.lang.Subject

import java.time.LocalDateTime

/** SESSION-110: the job only delegates, survives a failure, and its default clock is 00:10 daily in the Vietnam zone. */
class SessionReminderPruneJobSpec extends Specification {

    SessionReminderPruner pruner = Mock()

    @Subject
    SessionReminderPruneJob job = new SessionReminderPruneJob(pruner)

    def "it runs the pruner"() {
        when:
        job.prune()

        then:
        1 * pruner.prune()
    }

    def "a failure is swallowed so the next day's run retries"() {
        when:
        job.prune()

        then:
        1 * pruner.prune() >> { throw new IllegalStateException("db down") }
        noExceptionThrown()
    }

    def "the default schedule is 00:10 every day, in the Vietnam zone"() {
        given:
        Scheduled scheduled = SessionReminderPruneJob.getMethod("prune").getAnnotation(Scheduled)
        def cron = CronExpression.parse(scheduled.cron().replaceAll(/^\$\{[^:]+:(.*)}$/, '$1'))

        expect:
        scheduled.zone().endsWith(":Asia/Ho_Chi_Minh}")
        cron.next(LocalDateTime.of(2027, 1, 19, 12, 0)) == LocalDateTime.of(2027, 1, 20, 0, 10)
        cron.next(LocalDateTime.of(2027, 1, 20, 0, 10)) == LocalDateTime.of(2027, 1, 21, 0, 10)
    }
}
