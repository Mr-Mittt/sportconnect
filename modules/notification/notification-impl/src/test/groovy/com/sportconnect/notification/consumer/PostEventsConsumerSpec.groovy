package com.sportconnect.notification.consumer

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.social.post.api.event.PostCommentCreatedEvent
import com.sportconnect.social.post.api.event.PostCommentLikeRemovedEvent
import com.sportconnect.social.post.api.event.PostCommentLikedEvent
import com.sportconnect.social.post.api.event.PostCommentRepliedEvent
import com.sportconnect.social.post.api.event.PostLikeRemovedEvent
import com.sportconnect.social.post.api.event.PostLikedEvent
import org.springframework.amqp.core.Message
import org.springframework.amqp.core.MessageProperties
import spock.lang.Specification
import spock.lang.Subject

class PostEventsConsumerSpec extends Specification {

    ObjectMapper objectMapper = new ObjectMapper()
    PostEventProcessor processor = Mock()

    @Subject
    PostEventsConsumer consumer = new PostEventsConsumer(objectMapper, processor)

    UUID actor = UUID.randomUUID()
    UUID ownerId = UUID.randomUUID()

    private Message msg(String key, Object payload) {
        def props = new MessageProperties()
        props.receivedRoutingKey = key
        props.messageId = "mid-1"
        new Message(objectMapper.writeValueAsString(payload).bytes, props)
    }

    def "post.like.created is a LIKE of the ownerId"() {
        when:
        consumer.onPostEvent(msg("post.like.created", PostLikedEvent.builder().postId(5L).actorId(actor).recipientUserId(ownerId).build()))

        then:
        1 * processor.process("mid-1", { ParsedPostEvent e ->
            e.type() == "post.like.created" && e.mode() == ParsedPostEvent.Mode.LIKE && e.postId() == 5L && e.actorId() == actor && e.recipients() == [ownerId] })
    }

    def "post.like.removed retracts from the post.like.created notification"() {
        when:
        consumer.onPostEvent(msg("post.like.removed", PostLikeRemovedEvent.builder().postId(5L).actorId(actor).recipientUserId(ownerId).build()))

        then:
        1 * processor.process("mid-1", { ParsedPostEvent e ->
            e.type() == "post.like.created" && e.mode() == ParsedPostEvent.Mode.RETRACT && e.recipients() == [ownerId] })
    }

    def "post.comment.created is a THREAD event led by the post ownerId"() {
        when:
        consumer.onPostEvent(msg("post.comment.created", PostCommentCreatedEvent.builder().postId(5L).commentId(9L).actorId(actor).postOwnerId(ownerId).build()))

        then:
        1 * processor.process("mid-1", { ParsedPostEvent e ->
            e.type() == "post.comment.created" && e.mode() == ParsedPostEvent.Mode.THREAD && e.recipients() == [ownerId] })
    }

    def "post.comment.replied is a PLAIN event for its recipient list"() {
        given:
        def parentAuthor = UUID.randomUUID()

        when:
        consumer.onPostEvent(msg("post.comment.replied", PostCommentRepliedEvent.builder().postId(5L).commentId(9L).parentCommentId(8L)
                .actorId(actor).recipientUserIds([parentAuthor, ownerId]).build()))

        then:
        1 * processor.process("mid-1", { ParsedPostEvent e ->
            e.type() == "post.comment.replied" && e.mode() == ParsedPostEvent.Mode.PLAIN && e.recipients() == [parentAuthor, ownerId] })
    }

    def "comment like and its removal map to LIKE and RETRACT of post.comment_like.created"() {
        when:
        consumer.onPostEvent(msg("post.comment_like.created", PostCommentLikedEvent.builder().postId(5L).commentId(9L).actorId(actor).recipientUserId(ownerId).build()))
        consumer.onPostEvent(msg("post.comment_like.removed", PostCommentLikeRemovedEvent.builder().postId(5L).commentId(9L).actorId(actor).recipientUserId(ownerId).build()))

        then:
        1 * processor.process("mid-1", { ParsedPostEvent e -> e.type() == "post.comment_like.created" && e.mode() == ParsedPostEvent.Mode.LIKE })
        1 * processor.process("mid-1", { ParsedPostEvent e -> e.type() == "post.comment_like.created" && e.mode() == ParsedPostEvent.Mode.RETRACT })
    }

    def "an unknown routing key or a broken body is dropped without calling the processor"() {
        when:
        consumer.onPostEvent(msg("post.something.else", [a: 1]))
        consumer.onPostEvent(new Message("{not json".bytes, new MessageProperties(receivedRoutingKey: "post.like.created", messageId: "x")))

        then:
        0 * processor._
        noExceptionThrown()
    }
}
