package com.sportconnect.session.service

import com.sportconnect.social.post.api.service.PostService
import spock.lang.Specification
import spock.lang.Subject

/** SESSION-113: the after-commit handler removes the announcement posts in one call and never lets a failure out. */
class SessionAnnouncementRemovalListenerSpec extends Specification {

    PostService postService = Mock()

    @Subject
    SessionAnnouncementRemovalListener listener = new SessionAnnouncementRemovalListener(postService)

    def "the handler removes the announcement posts of every session in the event, in one call"() {
        when:
        listener.onEnded(new SessionAnnouncementsEnded([7L, 8L, 9L]))

        then:
        1 * postService.deactivateSessionAnnouncementPosts([7L, 8L, 9L])
    }

    def "a failure while removing is swallowed"() {
        when:
        listener.onEnded(new SessionAnnouncementsEnded([7L]))

        then:
        1 * postService.deactivateSessionAnnouncementPosts([7L]) >> { throw new IllegalStateException("post module down") }
        noExceptionThrown()
    }
}
