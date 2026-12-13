package com.sportconnect.group.repository;

import com.sportconnect.common.outbox.OutboxEventStatus;
import com.sportconnect.group.entity.GroupOutboxEvent;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GroupOutboxEventRepository extends JpaRepository<GroupOutboxEvent, Long> {

    /** Batch size caps how much a single relay tick drains, see {@code GroupOutboxRelayJob}. */
    List<GroupOutboxEvent> findTop50ByStatusOrderByCreatedAtAsc(OutboxEventStatus status);
}
