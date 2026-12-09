package com.sportconnect.session.service

import spock.lang.Specification
import spock.lang.Subject

/** SESSION-100: the after-commit handler never lets a failure out, so the session it follows is never affected. */
class SessionAnnouncementListenerSpec extends Specification {

    SessionAnnouncer announcer = Mock()

    @Subject
    SessionAnnouncementListener listener = new SessionAnnouncementListener(announcer)

    def "the handler announces the session named by the event"() {
        when:
        listener.onScheduled(new SessionAnnouncementRequested(7L))

        then:
        1 * announcer.announce(7L)
    }

    def "a failure while announcing is swallowed"() {
        when:
        listener.onScheduled(new SessionAnnouncementRequested(7L))

        then:
        1 * announcer.announce(7L) >> { throw new IllegalStateException("post module down") }
        noExceptionThrown()
    }
}
