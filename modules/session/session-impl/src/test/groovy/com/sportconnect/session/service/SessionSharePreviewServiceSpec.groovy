package com.sportconnect.session.service

import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.share.PublicBaseUrl
import com.sportconnect.common.share.SharePreviewHtml
import com.sportconnect.location.api.dto.LocationResponse
import com.sportconnect.reference.api.service.ReferenceService
import com.sportconnect.session.api.dto.SessionResponse
import com.sportconnect.session.api.service.LeaderboardService
import com.sportconnect.session.api.service.SessionService
import com.sportconnect.sport.api.service.SportService
import spock.lang.Specification

import java.time.Instant

class SessionSharePreviewServiceSpec extends Specification {

    SessionService sessions = Mock()
    LeaderboardService boards = Mock()
    SportService sports = Mock()
    ReferenceService reference = Mock()
    def base = new PublicBaseUrl('https://yoursport.vn')

    def service = new SessionSharePreviewService(sessions, boards, sports, reference, base)
    def generic = SharePreviewHtml.render(SharePreviewHtml.genericCard(base))

    private SessionResponse session(Map over = [:]) {
        def s = SessionResponse.builder().id(7L).title('Sunday doubles').sportName('Badminton')
                .scheduledStart(Instant.parse('2026-12-13T12:00:00Z')).capacity(10).participantCount(9L)
                .location(LocationResponse.builder().name('Court 1').timezone('Asia/Ho_Chi_Minh').build()).build()
        over.each { k, v -> s."$k" = v }
        s
    }

    def "the session card lists sport, local time, place and the spots left"() {
        given:
        sessions.getSession(7L, null) >> session()

        when:
        def html = service.renderSession('7')

        then:
        html.contains('content="Sunday doubles"')
        html.contains('Badminton · Sun 13 Dec, 19:00 · Court 1 · 1 spot left')
        html.contains('content="https://yoursport.vn/sessions/7"')
    }

    def "an unknown zone falls back to Vietnam time, and a full session says 0 spots left"() {
        given:
        sessions.getSession(7L, null) >> session(participantCount: 12L, location: LocationResponse.builder().name('X').timezone('Mars/Base').build())

        expect:
        service.renderSession('7').contains('Sun 13 Dec, 19:00 · X · 0 spots left')
    }

    def "a blank title still gets a title"() {
        given:
        sessions.getSession(7L, null) >> session(title: '  ')

        expect:
        service.renderSession('7').contains('content="A session on YourSport"')
    }

    def "a session the gate refuses, a malformed id and a failure are the generic card"() {
        given:
        sessions.getSession(8L, null) >> { throw new ForbiddenException('SESSION_FORBIDDEN', 'no', null) }
        sessions.getSession(9L, null) >> { throw new IllegalStateException('boom') }

        expect:
        service.renderSession('8') == generic
        service.renderSession('9') == generic
        service.renderSession('abc') == generic
        service.renderSession('99999999999999999999999') == generic
    }

    def "a board scope other than regions or countries is the generic card"() {
        expect:
        service.renderBoard('groups', '1', '1') == generic
        service.renderBoard('regions', '1', null) == generic
    }
}
