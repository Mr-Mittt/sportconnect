package com.sportconnect.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.notification.entity.Notification;
import com.sportconnect.notification.repository.NotificationRepository;
import com.sportconnect.social.post.api.dto.CommentType;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.event.PostCommentCreatedEvent;
import com.sportconnect.social.post.api.event.PostCommentRepliedEvent;
import com.sportconnect.social.post.api.event.PostLikeRemovedEvent;
import com.sportconnect.social.post.api.event.PostLikedEvent;
import com.sportconnect.social.post.entity.Comment;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/**
 * NTF-9, end to end over a real RabbitMQ broker and the H2 schema: publishes {@code post.*} events on {@code sportconnect.events} and
 * asserts the {@code notifications} rows, through the real exchange, queue {@code notification.events.post}, binding {@code post.*.*},
 * listener, processor and service. Proves the wiring (a queue/binding mistake between post-api's routing keys and notification-impl's
 * config is invisible to Spock) and the aggregation rules for likes, comments and replies, the active-recipient filter and the
 * thread audience read from the post module. The two-writers-at-once guard is proven on PostgreSQL in
 * {@link NotificationLikeRowPostgresTest} (H2 has no partial index).
 */
class PostEventsConsumerIntegrationTest extends RabbitMqTestContainerBase {

    private static final String EXCHANGE = "sportconnect.events";

    @Autowired private RabbitTemplate rabbitTemplate;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private UserRepository userRepository;

    private UUID ownerId;
    private UUID aId;
    private UUID bId;
    private Long postId;

    @BeforeEach
    void setup() {
        ownerId = createUser("owner", true);
        aId = createUser("a", true);
        bId = createUser("b", true);
        postId = postRepository.save(Post.builder().userId(ownerId).postType(PostType.USER_FEED).content("p")
                .visibility("public").isActive(true).build()).getId();
    }

    @AfterEach
    void cleanup() {
        notificationRepository.deleteAll();
        commentRepository.findAll().stream().filter(c -> c.getParentCommentId() != null).forEach(commentRepository::delete);
        commentRepository.flush();
        commentRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
    }

    private UUID createUser(String label, boolean active) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(active);
        return userRepository.save(user).getId();
    }

    private void publish(String routingKey, Object payload) throws Exception {
        String body = objectMapper.writeValueAsString(payload);
        rabbitTemplate.convertAndSend(EXCHANGE, routingKey, body, message -> {
            message.getMessageProperties().setMessageId(UUID.randomUUID().toString());
            return message;
        });
    }

    private PostLikedEvent liked(UUID actor) {
        return PostLikedEvent.builder().postId(postId).actorId(actor).recipientUserId(ownerId).build();
    }

    private List<Notification> forRecipient(UUID recipient, String type) {
        return notificationRepository.findAll().stream()
                .filter(n -> n.getRecipientUserId().equals(recipient) && n.getType().equals(type)).toList();
    }

    @Test
    void likes_aggregateOnOneRow_newestLikerFirst_andAReadRowIsReopened() throws Exception {
        publish("post.like.created", liked(aId));
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> assertThat(forRecipient(ownerId, "post.like.created")).hasSize(1));
        publish("post.like.created", liked(bId));
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(ownerId, "post.like.created").get(0).getActorCount()).isEqualTo(2));

        Notification row = forRecipient(ownerId, "post.like.created").get(0);
        assertThat(row.getActorIds()).containsExactly(bId, aId);
        assertThat(row.getEntityType()).isEqualTo("POST");
        assertThat(row.getEntityId()).isEqualTo(postId.toString());

        row.setIsRead(true);
        notificationRepository.save(row);
        publish("post.like.created", liked(createUser("c", true)));
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            List<Notification> rows = forRecipient(ownerId, "post.like.created");
            assertThat(rows).as("still one row").hasSize(1);
            assertThat(rows.get(0).getIsRead()).isFalse();
            assertThat(rows.get(0).getActorCount()).isEqualTo(3);
        });
    }

    @Test
    void anUnlike_takesOneOffTheCount_keepsActors_andTheLastOneDeletesTheRow() throws Exception {
        publish("post.like.created", liked(aId));
        publish("post.like.created", liked(bId));
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(ownerId, "post.like.created")).hasSize(1)
                        .allSatisfy(n -> assertThat(n.getActorCount()).isEqualTo(2)));

        publish("post.like.removed", PostLikeRemovedEvent.builder().postId(postId).actorId(aId).recipientUserId(ownerId).build());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(ownerId, "post.like.created")).hasSize(1)
                        .allSatisfy(n -> {
                            assertThat(n.getActorCount()).isEqualTo(1);
                            assertThat(n.getActorIds()).hasSize(2);
                        }));

        publish("post.like.removed", PostLikeRemovedEvent.builder().postId(postId).actorId(bId).recipientUserId(ownerId).build());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> assertThat(forRecipient(ownerId, "post.like.created")).isEmpty());
    }

    @Test
    void aRootComment_reachesTheOwnerAndEarlierCommenters_notTheCommenter_andAReadRowStartsANewOne() throws Exception {
        commentRepository.save(Comment.builder().postId(postId).userId(aId).content("first").commentType(CommentType.USER).isActive(true).build());
        Long commentId = commentRepository.save(Comment.builder().postId(postId).userId(bId).content("second")
                .commentType(CommentType.USER).isActive(true).build()).getId();

        publish("post.comment.created", PostCommentCreatedEvent.builder().postId(postId).commentId(commentId).actorId(bId).postOwnerId(ownerId).build());

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> {
            assertThat(forRecipient(ownerId, "post.comment.created")).hasSize(1);
            assertThat(forRecipient(aId, "post.comment.created")).hasSize(1);
        });
        assertThat(forRecipient(bId, "post.comment.created")).as("the commenter is not told").isEmpty();

        Notification ownerRow = forRecipient(ownerId, "post.comment.created").get(0);
        ownerRow.setIsRead(true);
        notificationRepository.save(ownerRow);
        publish("post.comment.created", PostCommentCreatedEvent.builder().postId(postId).commentId(commentId).actorId(bId).postOwnerId(ownerId).build());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(ownerId, "post.comment.created")).as("a read row closes the group").hasSize(2));
    }

    @Test
    void aReply_reachesItsRecipients_andADeactivatedOneIsSkipped() throws Exception {
        UUID gone = createUser("gone", false);

        publish("post.comment.replied", PostCommentRepliedEvent.builder().postId(postId).commentId(1L).parentCommentId(2L)
                .actorId(aId).recipientUserIds(List.of(gone, ownerId)).build());

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() -> assertThat(forRecipient(ownerId, "post.comment.replied")).hasSize(1));
        assertThat(forRecipient(gone, "post.comment.replied")).isEmpty();
    }
}
