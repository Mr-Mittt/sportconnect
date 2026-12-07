package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.sportconnect.session.job.SessionOutboxRelayJob;
import com.sportconnect.social.post.job.PostOutboxRelayJob;
import com.sportconnect.user.job.UserOutboxRelayJob;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;

/**
 * The three outbox relays (session, user, post) tick every 10 seconds in production. In the suite they must not: a tick that lands between one test's
 * cleanup ({@code outboxRepository.deleteAll()}) and its next step saves the copy it loaded before the delete, which Hibernate
 * merges back as a NEW row, so a later test counts an event it never made (CI failures of
 * {@code SessionShareIntegrationTest} and {@code SessionGroupCustomSessionIntegrationTest}: one test's rows showing up in the next).
 * No test needs the relay running; the RabbitMQ ITs publish straight to the exchange. This pins the switch
 * ({@code app.outbox.relay.enabled=false} in application-test.yml) so it cannot be dropped without a failing test.
 */
class OutboxRelayIsOffInTestsIntegrationTest extends BaseIT {

    @Autowired
    private ApplicationContext context;

    @Test
    void noRelayJobIsPartOfTheTestContext() {
        assertThat(context.getBeanNamesForType(SessionOutboxRelayJob.class)).isEmpty();
        assertThat(context.getBeanNamesForType(UserOutboxRelayJob.class)).isEmpty();
        assertThat(context.getBeanNamesForType(PostOutboxRelayJob.class)).isEmpty();
    }
}
