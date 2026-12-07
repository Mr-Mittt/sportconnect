package com.sportconnect.notification.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.notification.config.PostEventsRabbitConfig;
import com.sportconnect.social.post.api.event.PostCommentCreatedEvent;
import com.sportconnect.social.post.api.event.PostCommentLikeRemovedEvent;
import com.sportconnect.social.post.api.event.PostCommentLikedEvent;
import com.sportconnect.social.post.api.event.PostCommentRepliedEvent;
import com.sportconnect.social.post.api.event.PostEventTypes;
import com.sportconnect.social.post.api.event.PostLikeRemovedEvent;
import com.sportconnect.social.post.api.event.PostLikedEvent;
import java.nio.charset.StandardCharsets;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * NTF-9's {@code post.*} consumer on {@code sportconnect.events}, the post half of the event intake next to {@link SessionEventsConsumer} and
 * {@link UserEventsConsumer}. Deserializes the payload and hands a {@link ParsedPostEvent} to {@link PostEventProcessor}.
 *
 * <p>A message that cannot be parsed, or has an unknown routing key, is logged and dropped (returning normally acks it): redelivery
 * would never fix it. Any other exception from {@link PostEventProcessor#process} propagates so RabbitMQ requeues the message.
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class PostEventsConsumer {

    private final ObjectMapper objectMapper;
    private final PostEventProcessor postEventProcessor;

    @RabbitListener(queues = PostEventsRabbitConfig.POST_EVENTS_QUEUE)
    public void onPostEvent(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        String messageId = message.getMessageProperties().getMessageId();
        String body = new String(message.getBody(), StandardCharsets.UTF_8);

        ParsedPostEvent parsed;
        try {
            parsed = parse(routingKey, body);
        } catch (Exception e) {
            log.warn("Dropping unparseable/unrecognized post event: routingKey={} messageId={}", routingKey, messageId, e);
            return;
        }

        postEventProcessor.process(messageId, parsed);
    }

    private ParsedPostEvent parse(String routingKey, String body) throws Exception {
        return switch (routingKey) {
            case PostEventTypes.POST_LIKE_CREATED -> {
                PostLikedEvent e = objectMapper.readValue(body, PostLikedEvent.class);
                yield new ParsedPostEvent(routingKey, ParsedPostEvent.Mode.LIKE, e.getPostId(), e.getActorId(), List.of(e.getRecipientUserId()));
            }
            case PostEventTypes.POST_LIKE_REMOVED -> {
                PostLikeRemovedEvent e = objectMapper.readValue(body, PostLikeRemovedEvent.class);
                yield new ParsedPostEvent(PostEventTypes.POST_LIKE_CREATED, ParsedPostEvent.Mode.RETRACT, e.getPostId(), e.getActorId(),
                        List.of(e.getRecipientUserId()));
            }
            case PostEventTypes.POST_COMMENT_CREATED -> {
                PostCommentCreatedEvent e = objectMapper.readValue(body, PostCommentCreatedEvent.class);
                yield new ParsedPostEvent(routingKey, ParsedPostEvent.Mode.THREAD, e.getPostId(), e.getActorId(), List.of(e.getPostOwnerId()));
            }
            case PostEventTypes.POST_COMMENT_REPLIED -> {
                PostCommentRepliedEvent e = objectMapper.readValue(body, PostCommentRepliedEvent.class);
                yield new ParsedPostEvent(routingKey, ParsedPostEvent.Mode.PLAIN, e.getPostId(), e.getActorId(), e.getRecipientUserIds());
            }
            case PostEventTypes.POST_COMMENT_LIKE_CREATED -> {
                PostCommentLikedEvent e = objectMapper.readValue(body, PostCommentLikedEvent.class);
                yield new ParsedPostEvent(routingKey, ParsedPostEvent.Mode.LIKE, e.getPostId(), e.getActorId(), List.of(e.getRecipientUserId()));
            }
            case PostEventTypes.POST_COMMENT_LIKE_REMOVED -> {
                PostCommentLikeRemovedEvent e = objectMapper.readValue(body, PostCommentLikeRemovedEvent.class);
                yield new ParsedPostEvent(PostEventTypes.POST_COMMENT_LIKE_CREATED, ParsedPostEvent.Mode.RETRACT, e.getPostId(), e.getActorId(),
                        List.of(e.getRecipientUserId()));
            }
            default -> throw new IllegalArgumentException("Unrecognized routing key: " + routingKey);
        };
    }
}
