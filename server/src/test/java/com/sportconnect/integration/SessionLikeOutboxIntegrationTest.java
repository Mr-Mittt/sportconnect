package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionOutboxEvent;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionOutboxEventRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Comment;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentLikeRepository;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-96: liking a session, or a comment in its thread, writes a session outbox row for the creator (or the comment's author) in
 * the same transaction. Real MockMvc requests through {@code SessionController}, {@code SessionServiceImpl}, {@code SessionGate},
 * {@code CommentServiceImpl} (whose bypass methods now return the comment's author) and an H2 round trip. A Spock spec cannot show that
 * the new return value really arrives through the real wiring. Not proven here: the relay and the consumer (see
 * {@code PostEventsConsumerIntegrationTest} and the Postgres test for the like row itself).
 */
class SessionLikeOutboxIntegrationTest extends RedisBaseIT {

    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private CommentLikeRepository commentLikeRepository;
    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository sessionParticipantRepository;
    @Autowired private SessionOutboxEventRepository sessionOutboxEventRepository;
    @Autowired private UserRepository userRepository;

    private UUID creatorId;
    private UUID participantId;
    private Long postId;
    private Long sessionId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        sessionOutboxEventRepository.deleteAll();
        creatorId = createUser("creator");
        participantId = createUser("participant");
        postId = postRepository.save(Post.builder().userId(creatorId).postType(PostType.SESSION_POST).content("Session: fixture")
                .visibility("private").isActive(true).build()).getId();
        sessionId = sessionRepository.save(Session.builder().title("Test session").isPublic(true).postId(postId)
                .sessionType(SessionType.STANDALONE).createdBy(creatorId).sportId(1L).locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400)).status(SessionStatus.SCHEDULED).capacity(9999)
                .feeType(FeeType.FREE).initialSlot(0).autoApprove(false).build()).getId();
        join(creatorId);
        join(participantId);
    }

    @AfterEach
    void cleanup() {
        sessionOutboxEventRepository.deleteAll();
        sessionParticipantRepository.deleteAll();
        sessionRepository.deleteAll();
        commentLikeRepository.deleteAll();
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

    private void join(UUID userId) {
        sessionParticipantRepository.save(SessionParticipant.builder().sessionId(sessionId).userId(userId).status(ParticipantStatus.JOINED).build());
    }

    private Long comment(UUID author) {
        return commentRepository.save(Comment.builder().postId(postId).userId(author).content("c").isActive(true).build()).getId();
    }

    private List<SessionOutboxEvent> likeEvents() {
        return sessionOutboxEventRepository.findAll().stream().filter(e -> e.getEventType().contains("like")).toList();
    }

    @Test
    void likeSession_byAParticipant_writesSessionLikeCreatedForTheCreator() throws Exception {
        authenticateAs(participantId);

        mockMvc.perform(post("/api/sessions/{id}/like", sessionId)).andExpect(status().isOk());

        assertEquals(1, likeEvents().size());
        SessionOutboxEvent event = likeEvents().get(0);
        assertEquals("session.like.created", event.getEventType());
        JsonNode payload = objectMapper.readTree(event.getPayload());
        assertEquals(sessionId.longValue(), payload.get("sessionId").asLong());
        assertEquals(participantId.toString(), payload.get("actorId").asText());
        assertEquals(creatorId.toString(), payload.get("recipientUserId").asText());
    }

    @Test
    void likeSession_twiceAndUnlike_secondIsRefusedWithNoRowAndUnlikeWritesRemoved() throws Exception {
        authenticateAs(participantId);

        mockMvc.perform(post("/api/sessions/{id}/like", sessionId)).andExpect(status().isOk());
        mockMvc.perform(post("/api/sessions/{id}/like", sessionId)).andExpect(status().isConflict());
        mockMvc.perform(delete("/api/sessions/{id}/like", sessionId)).andExpect(status().isOk());

        assertEquals(List.of("session.like.created", "session.like.removed"), likeEvents().stream().map(SessionOutboxEvent::getEventType).toList());
    }

    @Test
    void likeSession_byTheCreator_writesNothing() throws Exception {
        authenticateAs(creatorId);

        mockMvc.perform(post("/api/sessions/{id}/like", sessionId)).andExpect(status().isOk());

        assertTrue(likeEvents().isEmpty());
    }

    @Test
    void likeSessionComment_writesCommentLikeCreatedForTheCommentAuthor_andOwnCommentWritesNothing() throws Exception {
        Long creatorsComment = comment(creatorId);
        Long ownComment = comment(participantId);
        authenticateAs(participantId);

        mockMvc.perform(post("/api/sessions/{id}/comments/{c}/like", sessionId, creatorsComment)).andExpect(status().isOk());
        mockMvc.perform(post("/api/sessions/{id}/comments/{c}/like", sessionId, ownComment)).andExpect(status().isOk());

        assertEquals(1, likeEvents().size());
        SessionOutboxEvent event = likeEvents().get(0);
        assertEquals("session.comment_like.created", event.getEventType());
        JsonNode payload = objectMapper.readTree(event.getPayload());
        assertEquals(creatorsComment.longValue(), payload.get("commentId").asLong());
        assertEquals(creatorId.toString(), payload.get("recipientUserId").asText());
    }

    @Test
    void unlikeSessionComment_writesCommentLikeRemoved() throws Exception {
        Long creatorsComment = comment(creatorId);
        authenticateAs(participantId);

        mockMvc.perform(post("/api/sessions/{id}/comments/{c}/like", sessionId, creatorsComment)).andExpect(status().isOk());
        mockMvc.perform(delete("/api/sessions/{id}/comments/{c}/like", sessionId, creatorsComment)).andExpect(status().isOk());

        assertEquals(List.of("session.comment_like.created", "session.comment_like.removed"),
                likeEvents().stream().map(SessionOutboxEvent::getEventType).toList());
    }
}
