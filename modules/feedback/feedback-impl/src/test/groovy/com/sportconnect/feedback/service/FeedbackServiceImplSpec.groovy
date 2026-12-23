package com.sportconnect.feedback.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.TooManyRequestsException
import com.sportconnect.common.exception.UnauthorizedException
import com.sportconnect.feedback.api.dto.SubmitFeedbackRequest
import com.sportconnect.feedback.entity.Feedback
import com.sportconnect.feedback.repository.FeedbackListRow
import com.sportconnect.feedback.repository.FeedbackRepository
import com.sportconnect.user.api.dto.UserAccessState
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import org.springframework.data.domain.Page
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.Pageable
import spock.lang.Specification
import spock.lang.Subject

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** FEEDBACK-1: the submit rules and the admin list's batching, with the repository and the user service mocked. */
class FeedbackServiceImplSpec extends Specification {

    static final UUID USER = UUID.randomUUID()
    static final Instant NOW = Instant.parse('2026-12-22T10:00:00Z')

    FeedbackRepository repository = Mock()
    UserService userService = Mock()

    @Subject
    FeedbackServiceImpl service = new FeedbackServiceImpl(repository, userService)

    def setup() {
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
        userService.getAccessState(USER) >> Optional.of(new UserAccessState(true))
        repository.findCreatedAtSince(USER, _) >> []
    }

    def "submit trims the message, stores it and returns the id"() {
        when:
        def result = service.submit(USER, new SubmitFeedbackRequest('  hello  ', '/home'))

        then:
        1 * repository.save({ Feedback f ->
            f.message == 'hello' && f.pagePath == '/home' && f.userId == USER && f.createdAt == NOW && f.id != null
        }) >> { Feedback f -> f }
        result.id() != null
    }

    def "an empty, blank or missing message is FEEDBACK_MESSAGE_REQUIRED and nothing is saved"() {
        when:
        service.submit(USER, new SubmitFeedbackRequest(message, '/x'))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'FEEDBACK_MESSAGE_REQUIRED'
        0 * repository.save(_)

        where:
        message << ['', '   \n ', null]
    }

    def "2000 characters are accepted, 2001 are FEEDBACK_MESSAGE_TOO_LONG"() {
        when:
        service.submit(USER, new SubmitFeedbackRequest('a' * 2000, '/x'))

        then:
        1 * repository.save(_ as Feedback) >> { Feedback f -> f }

        when:
        service.submit(USER, new SubmitFeedbackRequest('a' * 2001, '/x'))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'FEEDBACK_MESSAGE_TOO_LONG'
        0 * repository.save(_)
    }

    def "the length is counted after trimming"() {
        when:
        service.submit(USER, new SubmitFeedbackRequest(' ' + 'a' * 2000 + ' ', '/x'))

        then:
        1 * repository.save({ Feedback f -> f.message.length() == 2000 }) >> { Feedback f -> f }
    }

    def "the page path is truncated to 200 and a missing one is stored empty"() {
        when:
        service.submit(USER, new SubmitFeedbackRequest('hi', path))

        then:
        1 * repository.save({ Feedback f -> f.pagePath == expected }) >> { Feedback f -> f }

        where:
        path        | expected
        '/p' * 150  | ('/p' * 150).substring(0, 200)
        null        | ''
    }

    def "a user with four messages in the hour can send one more"() {
        given:
        def userService2 = Mock(UserService)
        repository = Mock(FeedbackRepository)
        service = new FeedbackServiceImpl(repository, userService2)
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
        userService2.getAccessState(USER) >> Optional.of(new UserAccessState(true))

        when:
        service.submit(USER, new SubmitFeedbackRequest('hi', '/x'))

        then:
        1 * repository.findCreatedAtSince(USER, NOW.minusSeconds(3600)) >> (1..4).collect { NOW.minusSeconds(600 * it) }
        1 * repository.save(_ as Feedback) >> { Feedback f -> f }
    }

    def "the sixth message in the hour is FEEDBACK_RATE_LIMITED with the seconds until the oldest frees"() {
        given:
        repository = Mock(FeedbackRepository)
        service = new FeedbackServiceImpl(repository, userService)
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
        // oldest first: the first one was sent 50 minutes ago, so it frees in 10 minutes
        repository.findCreatedAtSince(USER, _) >> [3000, 2000, 1500, 900, 300].collect { NOW.minusSeconds(it) }

        when:
        service.submit(USER, new SubmitFeedbackRequest('hi', '/x'))

        then:
        def e = thrown(TooManyRequestsException)
        e.errorCode == 'FEEDBACK_RATE_LIMITED'
        e.errorParams == [seconds: 600L]
        0 * repository.save(_)
    }

    def "with six messages in the hour (the accepted race) the wait is until the second oldest frees"() {
        given:
        repository = Mock(FeedbackRepository)
        service = new FeedbackServiceImpl(repository, userService)
        service.setClock(Clock.fixed(NOW, ZoneOffset.UTC))
        // oldest first: one more fits once the two oldest are gone, so the wait is the second oldest's (40 minutes old: 20 minutes)
        repository.findCreatedAtSince(USER, _) >> [3300, 2400, 1500, 900, 600, 300].collect { NOW.minusSeconds(it) }

        when:
        service.submit(USER, new SubmitFeedbackRequest('hi', '/x'))

        then:
        def e = thrown(TooManyRequestsException)
        e.errorParams == [seconds: 1200L]
    }

    def "a deactivated or unprovisioned caller is refused before anything else"() {
        given:
        def other = UUID.randomUUID()
        userService.getAccessState(other) >> access

        when:
        service.submit(other, new SubmitFeedbackRequest('hi', '/x'))

        then:
        thrown(UnauthorizedException)
        0 * repository.save(_)

        where:
        access << [Optional.of(new UserAccessState(false)), Optional.empty()]
    }

    def "the admin list resolves every sender with one batch call and keeps the row order"() {
        given:
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()
        def rows = [
                new FeedbackListRow(UUID.randomUUID(), a, 'm1', '/p1', NOW),
                new FeedbackListRow(UUID.randomUUID(), b, 'm2', '/p2', NOW.minusSeconds(5)),
                new FeedbackListRow(UUID.randomUUID(), a, 'm3', '/p3', NOW.minusSeconds(9))]

        when:
        def page = service.listForAdmin(0, null)

        then:
        1 * repository.findAdminRows({ Pageable p -> p.pageNumber == 0 && p.pageSize == 20 }) >> new PageImpl<FeedbackListRow>(rows)
        1 * userService.getUserSummariesByIds({ List ids -> ids.size() == 2 && ids.containsAll([a, b]) }) >> [
                (a): new UserSummaryResponse(a, 'Ann', 'http://a'), (b): new UserSummaryResponse(b, 'Bob', null)]
        page.content*.message == ['m1', 'm2', 'm3']
        page.content*.senderName == ['Ann', 'Bob', 'Ann']
        page.content[0].avatarUrl == 'http://a'
    }

    def "the page size defaults to 20, is capped at 50 and a negative page is page 0"() {
        when:
        service.listForAdmin(page, size)

        then:
        1 * repository.findAdminRows({ Pageable p -> p.pageSize == expectedSize && p.pageNumber == expectedPage }) >> Page.empty()
        0 * userService.getUserSummariesByIds(_)

        where:
        page | size | expectedSize | expectedPage
        0    | null | 20           | 0
        2    | 0    | 20           | 2
        0    | 50   | 50           | 0
        0    | 500  | 50           | 0
        -3   | 10   | 10           | 0
    }

    def "a sender whose row is gone shows no name"() {
        given:
        def a = UUID.randomUUID()

        when:
        def page = service.listForAdmin(0, 20)

        then:
        1 * repository.findAdminRows(_) >> new PageImpl<FeedbackListRow>([new FeedbackListRow(UUID.randomUUID(), a, 'm', '/p', NOW)])
        1 * userService.getUserSummariesByIds([a]) >> [:]
        page.content[0].senderName == null
    }
}
