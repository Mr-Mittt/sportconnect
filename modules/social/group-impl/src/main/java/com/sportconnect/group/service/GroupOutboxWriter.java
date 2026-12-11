package com.sportconnect.group.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.group.entity.GroupOutboxEvent;
import com.sportconnect.group.repository.GroupOutboxEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Builds and persists {@code group_outbox_events} rows (B31), the same role as post-impl's {@code PostOutboxWriter}. One place for the
 * row construction, shared by the fund task service and the Treasurer change.
 */
@Component
@RequiredArgsConstructor
public class GroupOutboxWriter {

    private final GroupOutboxEventRepository groupOutboxEventRepository;
    private final ObjectMapper objectMapper;

    /**
     * Serializes {@code payload} and saves one outbox row in the <em>caller's</em> transaction, never a separate one, so a rollback of
     * the task step also rolls this row back (the point of the transactional outbox). A serialization failure is a programmer error
     * (the payloads are this module's own {@code group-api} event DTOs), so it is rethrown unchecked.
     *
     * @param eventType doubles as the RabbitMQ routing key the relay publishes with, one of {@code GroupFundEventTypes}
     * @param payload   a {@code com.sportconnect.group.api.event} DTO
     */
    public void record(String eventType, Object payload) {
        GroupOutboxEvent event = new GroupOutboxEvent();
        event.setEventType(eventType);
        try {
            event.setPayload(objectMapper.writeValueAsString(payload));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize outbox payload for " + eventType, e);
        }
        groupOutboxEventRepository.save(event);
    }
}
