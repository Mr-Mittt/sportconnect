package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.social.post.api.dto.CommentType;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.service.CommentService;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.social.post.entity.Comment;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.entity.PostOutboxEvent;
import com.sportconnect.social.post.repository.CommentLikeRepository;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostOutboxEventRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B7: the post module writes a notification outbox row ({@code post_outbox_events}) in the same transaction as a like, a comment, a
 * reply and a comment like. Real MockMvc requests, real services and an H2 round trip. Proves: each action writes exactly the expected
 * event with the expected recipients; an own action, a refused action (already liked) and the session bypass methods write nothing; the
 * row joins the caller's transaction (a rollback takes it away); {@code getDistinctCommenterIds} is one distinct list without system
 * comments. What it cannot prove: the relay publishing to RabbitMQ (switched off in the suite), PostgreSQL itself.
 */
class PostOutboxIntegrationTest extends RedisBaseIT {

    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private CommentLikeRepository commentLikeRepository;
    @Autowired private PostOutboxEventRepository outboxRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PostService postService;
    @Autowired private CommentService commentService;
    @Autowired private PlatformTransactionManager transactionManager;

    private UUID ownerId;
    private UUID otherId;
    private Long postId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        // other integration tests write post outbox rows too (every like and comment does now) and do not clear them
        outboxRepository.deleteAll();
        ownerId = createUser("owner");
        otherId = createUser("other");
        postId = seedPost(PostType.USER_FEED, ownerId);
    }

    @AfterEach
    void cleanup() {
        outboxRepository.deleteAll();
        commentLikeRepository.deleteAll();
        // replies first: comments.parent_comment_id is a foreign key to comments.id
        commentRepository.findAll().stream().filter(c -> c.getParentCommentId() != null).forEach(commentRepository::delete);
        commentRepository.flush();
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
    }

    private UUID createUser(String label) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        return userRepository.save(user).getId();
    }

    private Long seedPost(PostType type, UUID author) {
        return postRepository.save(Post.builder().userId(author).postType(type).content("post")
                .sportId(7L) // A21: a post with no sport is author-and-friends only, and these tests like and comment as strangers
                .visibility("public").isActive(true).build()).getId();
    }

    private Long seedComment(Long onPost, UUID author, Long parent, CommentType type) {
        return commentRepository.save(Comment.builder().postId(onPost).userId(author).content("c").parentCommentId(parent)
                .commentType(type).isActive(true).build()).getId();
    }

    private List<String> eventTypes() {
        List<String> types = new ArrayList<>();
        outboxRepository.findAll().forEach(e -> types.add(e.getEventType()));
        return types;
    }

    private JsonNode onlyPayload() throws Exception {
        List<PostOutboxEvent> all = outboxRepository.findAll();
        assertEquals(1, all.size(), "expected exactly one outbox row but got " + eventTypes());
        return objectMapper.readTree(all.get(0).getPayload());
    }

    private void comment(Long onPost, Long parent) throws Exception {
        mockMvc.perform(post("/api/posts/{postId}/comments", onPost)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(CreateCommentRequest.builder().content("hello").parentCommentId(parent).build())))
                .andExpect(status().isCreated());
    }

    @Test
    void like_byAnotherUser_writesOneLikeCreatedRowForTheOwner() throws Exception {
        authenticateAs(otherId);

        mockMvc.perform(post("/api/posts/{postId}/like", postId)).andExpect(status().isOk());

        JsonNode payload = onlyPayload();
        assertEquals("post.like.created", outboxRepository.findAll().get(0).getEventType());
        assertEquals("PENDING", outboxRepository.findAll().get(0).getStatus().name());
        assertEquals(postId.longValue(), payload.get("postId").asLong());
        assertEquals(otherId.toString(), payload.get("actorId").asText());
        assertEquals(ownerId.toString(), payload.get("recipientUserId").asText());
    }

    @Test
    void like_twice_secondIsRefusedAndWritesNoSecondRow() throws Exception {
        authenticateAs(otherId);

        mockMvc.perform(post("/api/posts/{postId}/like", postId)).andExpect(status().isOk());
        mockMvc.perform(post("/api/posts/{postId}/like", postId)).andExpect(status().isConflict());

        assertEquals(List.of("post.like.created"), eventTypes());
    }

    @Test
    void likeThenUnlike_writesCreatedThenRemoved() throws Exception {
        authenticateAs(otherId);

        mockMvc.perform(post("/api/posts/{postId}/like", postId)).andExpect(status().isOk());
        mockMvc.perform(delete("/api/posts/{postId}/like", postId)).andExpect(status().isOk());

        assertEquals(List.of("post.like.created", "post.like.removed"), eventTypes());
    }

    @Test
    void like_ownPost_writesNothing() throws Exception {
        authenticateAs(ownerId);

        mockMvc.perform(post("/api/posts/{postId}/like", postId)).andExpect(status().isOk());

        assertTrue(eventTypes().isEmpty());
    }

    @Test
    void rootComment_writesCommentCreatedWithNoRecipientBakedIn() throws Exception {
        authenticateAs(otherId);

        comment(postId, null);

        JsonNode payload = onlyPayload();
        assertEquals("post.comment.created", outboxRepository.findAll().get(0).getEventType());
        assertEquals(postId.longValue(), payload.get("postId").asLong());
        assertEquals(otherId.toString(), payload.get("actorId").asText());
        assertTrue(payload.get("commentId").asLong() > 0);
        assertTrue(payload.path("recipientUserId").isMissingNode());
        assertEquals(ownerId.toString(), payload.get("postOwnerId").asText());
    }

    @Test
    void reply_writesOnlyCommentReplied_toTheParentAuthorAndThePostOwner() throws Exception {
        UUID parentAuthor = createUser("parentAuthor");
        Long parentId = seedComment(postId, parentAuthor, null, CommentType.USER);
        authenticateAs(otherId);

        comment(postId, parentId);

        JsonNode payload = onlyPayload();
        assertEquals("post.comment.replied", outboxRepository.findAll().get(0).getEventType());
        assertEquals(parentId.longValue(), payload.get("parentCommentId").asLong());
        List<String> recipients = new ArrayList<>();
        payload.get("recipientUserIds").forEach(n -> recipients.add(n.asText()));
        assertEquals(List.of(parentAuthor.toString(), ownerId.toString()), recipients);
    }

    @Test
    void commentLike_writesCreatedForTheCommentAuthor_andOwnCommentLikeWritesNothing() throws Exception {
        Long commentId = seedComment(postId, ownerId, null, CommentType.USER);
        authenticateAs(otherId);

        mockMvc.perform(post("/api/posts/comments/{commentId}/like", commentId)).andExpect(status().isOk());

        JsonNode payload = onlyPayload();
        assertEquals("post.comment_like.created", outboxRepository.findAll().get(0).getEventType());
        assertEquals(commentId.longValue(), payload.get("commentId").asLong());
        assertEquals(ownerId.toString(), payload.get("recipientUserId").asText());
    }

    @Test
    void commentLike_ownComment_writesNothing() throws Exception {
        Long commentId = seedComment(postId, otherId, null, CommentType.USER);
        authenticateAs(otherId);

        mockMvc.perform(post("/api/posts/comments/{commentId}/like", commentId)).andExpect(status().isOk());

        assertTrue(eventTypes().isEmpty());
    }

    @Test
    void sessionBypassMethods_writeNothing() {
        Long sessionPostId = seedPost(PostType.SESSION_POST, ownerId);

        postService.likeSessionPost(sessionPostId, otherId);
        postService.unlikeSessionPost(sessionPostId, otherId);
        Long commentId = commentService.createSessionComment(sessionPostId, otherId,
                CreateCommentRequest.builder().content("see you").build()).getId();
        commentService.likeSessionComment(sessionPostId, commentId, ownerId);
        commentService.unlikeSessionComment(sessionPostId, commentId, ownerId);

        assertTrue(eventTypes().isEmpty(), "session paths must stay silent, got " + eventTypes());
    }

    @Test
    void theRowJoinsTheCallersTransaction_aRollbackTakesItAway() {
        TransactionTemplate template = new TransactionTemplate(transactionManager);

        template.executeWithoutResult(tx -> {
            postService.likePost(postId, otherId);
            tx.setRollbackOnly();
        });

        assertTrue(eventTypes().isEmpty(), "a rolled-back like must not leave an outbox row");
        assertEquals(0, postLikeRepository.count());
    }

    @Test
    void getDistinctCommenterIds_isDistinct_andLeavesOutSystemEntriesAndDeletedComments() {
        UUID a = createUser("a");
        UUID b = createUser("b");
        seedComment(postId, a, null, CommentType.USER);
        seedComment(postId, a, null, CommentType.USER);
        Long parent = seedComment(postId, b, null, CommentType.USER);
        seedComment(postId, ownerId, parent, CommentType.USER);
        seedComment(postId, otherId, null, CommentType.SESSION_SYSTEM);
        Long deleted = seedComment(postId, createUser("gone"), null, CommentType.USER);
        commentRepository.findById(deleted).ifPresent(c -> {
            c.setIsActive(false);
            commentRepository.save(c);
        });

        List<UUID> ids = postService.getDistinctCommenterIds(postId);

        assertEquals(3, ids.size());
        assertTrue(ids.containsAll(List.of(a, b, ownerId)));
    }
}
