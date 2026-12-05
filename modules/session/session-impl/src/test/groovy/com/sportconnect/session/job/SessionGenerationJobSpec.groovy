package com.sportconnect.session.job

import com.sportconnect.session.service.SessionGenerationService
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.scheduling.support.CronExpression
import spock.lang.Specification
import spock.lang.Subject

import java.time.LocalDateTime

class SessionGenerationJobSpec extends Specification {

    SessionGenerationService sessionGenerationService = Mock()

    @Subject
    SessionGenerationJob job = new SessionGenerationJob(sessionGenerationService)

    def "startOngoingSessions delegates to the service"() {
        when:
        job.startOngoingSessions()

        then:
        1 * sessionGenerationService.startOngoingSessions()
    }

    def "closePastSessions delegates to the service"() {
        when:
        job.closePastSessions()

        then:
        1 * sessionGenerationService.closePastSessions()
    }

    def "cancelUnpreparedSessions delegates to the service"() {
        when:
        job.cancelUnpreparedSessions()

        then:
        1 * sessionGenerationService.cancelUnpreparedSessions()
    }

    def "SESSION-95: #method runs every #minutes minute(s) by default, from property #property"() {
        given:
        def cron = SessionGenerationJob.getMethod(method).getAnnotation(Scheduled).cron()
        def parts = (cron =~ /^\$\{([^:]+):(.+)\}$/)[0]
        def from = LocalDateTime.of(2026, 12, 5, 18, 0, 0)

        expect:
        parts[1] == property
        CronExpression.parse(parts[2]).next(from) == from.plusMinutes(minutes)

        where:
        method                     | property                            || minutes
        'startOngoingSessions'     | 'app.session.lifecycle.start-cron'  || 1
        'closePastSessions'        | 'app.session.lifecycle.close-cron'  || 5
        'cancelUnpreparedSessions' | 'app.session.lifecycle.cancel-cron' || 5
    }
}
