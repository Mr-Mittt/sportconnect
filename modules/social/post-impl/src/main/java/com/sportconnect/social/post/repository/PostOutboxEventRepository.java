package com.sportconnect.social.post.repository;

import com.sportconnect.common.outbox.OutboxEventStatus;
import com.sportconnect.social.post.entity.PostOutboxEvent;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PostOutboxEventRepository extends JpaRepository<PostOutboxEvent, Long> {

    /** Batch size caps how much a single relay tick drains, see {@code PostOutboxRelayJob}. */
    List<PostOutboxEvent> findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus status);
}
