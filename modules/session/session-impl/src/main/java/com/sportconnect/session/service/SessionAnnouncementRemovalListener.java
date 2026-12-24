package com.sportconnect.session.service;

import com.sportconnect.social.post.api.service.PostService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * SESSION-113 — removes the announcement posts of sessions that have started, been cancelled or completed, <b>after</b> the
 * status change has committed, on another thread ({@code @Async}), so it can never slow, fail or roll back the transition. One
 * call to {@code post-api} for the whole batch of ids. Everything is caught and logged: there is no retry and no outbox (same
 * accepted loss as {@link SessionAnnouncementListener}, owner 2026-12-09); a crash between the commit and this handler, or a
 * failure here, leaves the post in the feed and one warn line with the session ids. The delete is idempotent, so two instances
 * running the same job do no harm. {@code fallbackExecution}: also runs when the publisher had no transaction.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionAnnouncementRemovalListener {

    private final PostService postService;

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onEnded(SessionAnnouncementsEnded event) {
        try {
            postService.deactivateSessionAnnouncementPosts(event.sessionIds());
        } catch (Exception e) {
            log.warn("Removing the announcement posts of sessions {} failed; the sessions are unaffected and nothing retries it",
                    event.sessionIds(), e);
        }
    }
}
