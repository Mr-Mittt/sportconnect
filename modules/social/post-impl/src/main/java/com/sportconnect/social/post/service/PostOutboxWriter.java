package com.sportconnect.social.post.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.social.post.entity.PostOutboxEvent;
import com.sportconnect.social.post.repository.PostOutboxEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Builds and persists {@code post_outbox_events} rows (B7), the same role as {@code UserOutboxWriter} (U13) and {@code SessionOutboxWriter}.
 * One place for the row construction, shared by {@code PostServiceImpl} (likes) and {@code CommentServiceImpl} (comments, replies,
 * comment likes).
 */
@Component
@RequiredArgsConstructor
public class PostOutboxWriter {

    private final PostOutboxEventRepository postOutboxEventRepository;
    private final ObjectMapper objectMapper;

    /**
     * Serializes {@code payload} and saves one outbox row in the <em>caller's</em> transaction, never a separate one, so a rollback of the
     * like or comment also rolls this row back (the point of the transactional outbox). A serialization failure is a programmer error
     * (the payloads are this module's own {@code post-api} event DTOs), so it is rethrown unchecked.
     *
     * @param eventType doubles as the RabbitMQ routing key {@code PostOutboxRelayJob} publishes with, one of {@code PostEventTypes}
     * @param payload   a {@code com.sportconnect.social.post.api.event} DTO
     */
    public void record(String eventType, Object payload) {
        PostOutboxEvent event = new PostOutboxEvent();
        event.setEventType(eventType);
        try {
            event.setPayload(objectMapper.writeValueAsString(payload));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize outbox payload for " + eventType, e);
        }
        postOutboxEventRepository.save(event);
    }
}
