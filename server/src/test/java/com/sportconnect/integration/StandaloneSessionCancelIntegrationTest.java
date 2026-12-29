package com.sportconnect.integration;

import com.sportconnect.session.api.dto.CancelSessionRequest;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-114 - the host of a standalone session cancels it only while it is {@code PREPARING} or {@code SCHEDULED} and no one
 * but the host has {@code JOINED}: a real {@code MockMvc} request through the real controller, {@code SessionServiceImpl},
 * repositories on H2 and {@code GlobalExceptionHandler}, plus a two-thread race between a join and the host's cancel.
 *
 * <p>The race: {@code joinSession}, {@code approveParticipant} and {@code cancelSession} all load the session row with
 * {@code SELECT ... FOR UPDATE}, so one runs after the other. Either the cancel wins and the join is refused with
 * {@code SESSION_CANCELLED}, or the join wins and the cancel is refused with {@code SESSION_CANCEL_HAS_PARTICIPANTS}; never both
 * succeed. Without the lock both read the old state and the session ends cancelled with a joined player.
 *
 * <p>Not proven here: PostgreSQL's own row-lock behaviour and two real server instances (H2 and one JVM).
 */
class StandaloneSessionCancelIntegrationTest extends RedisBaseIT {

    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository sessionParticipantRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;

    private UUID hostId;
    private UUID playerId;
    private UUID strangerId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        hostId = createUser("host").getId();
        playerId = createUser("player").getId();
        strangerId = createUser("stranger").getId();
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    // -- the rule -------------------------------------------------------------------------------

    @Test
    void host_withOnlyTheirOwnJoinedRow_cancelsAScheduledStandaloneSession() throws Exception {
        Long sessionId = seedSession(SessionStatus.SCHEDULED, false);
        seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
        cancel(sessionId, hostId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));
        assertThat(sessionRepository.findById(sessionId).orElseThrow().getStatus()).isEqualTo(SessionStatus.CANCELLED);
    }

    @Test
    void host_cancelsAPreparingStandaloneSession() throws Exception {
        Long sessionId = seedSession(SessionStatus.PREPARING, false);
        seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
        cancel(sessionId, hostId).andExpect(status().isOk());
        assertThat(sessionRepository.findById(sessionId).orElseThrow().getStatus()).isEqualTo(SessionStatus.CANCELLED);
    }

    @Test
    void anotherUsersJoinedRow_refusesWith409SessionCancelHasParticipants_andNothingChanges() throws Exception {
        Long sessionId = seedSession(SessionStatus.SCHEDULED, false);
        seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
        seedParticipant(sessionId, playerId, ParticipantStatus.JOINED);
        cancel(sessionId, hostId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_CANCEL_HAS_PARTICIPANTS"));
        assertThat(sessionRepository.findById(sessionId).orElseThrow().getStatus()).isEqualTo(SessionStatus.SCHEDULED);
    }

    @Test
    void invitedAndRequestedAndLeftRows_doNotBlockTheCancel() throws Exception {
        Long sessionId = seedSession(SessionStatus.SCHEDULED, false);
        seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
        seedParticipant(sessionId, playerId, ParticipantStatus.INVITED);
        seedParticipant(sessionId, strangerId, ParticipantStatus.REQUESTED);
        seedParticipant(sessionId, createUser("left").getId(), ParticipantStatus.LEFT);
        cancel(sessionId, hostId).andExpect(status().isOk());
        assertThat(sessionRepository.findById(sessionId).orElseThrow().getStatus()).isEqualTo(SessionStatus.CANCELLED);
    }

    @Test
    void anOngoingStandaloneSession_is409SessionNotCancellableWithItsStatus() throws Exception {
        Long sessionId = seedSession(SessionStatus.ONGOING, false);
        seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
        cancel(sessionId, hostId)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_NOT_CANCELLABLE"))
                .andExpect(jsonPath("$.errorParams.status").value("ONGOING"));
    }

    @Test
    void aNonHost_is403SessionCreatorRequired_evenWhenNobodyHasJoined() throws Exception {
        Long sessionId = seedSession(SessionStatus.SCHEDULED, false);
        seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
        cancel(sessionId, strangerId)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("SESSION_CREATOR_REQUIRED"));
        assertThat(sessionRepository.findById(sessionId).orElseThrow().getStatus()).isEqualTo(SessionStatus.SCHEDULED);
    }

    // -- two at once ----------------------------------------------------------------------------

    @Test
    void aJoinAndTheHostsCancelAtOnce_neverBothSucceed() throws Exception {
        raceACancelAgainstAnAddition(false);
    }

    @Test
    void anApprovalAndTheHostsCancelAtOnce_neverBothSucceed() throws Exception {
        raceACancelAgainstAnAddition(true);
    }

    /**
     * Round after round, the host's cancel and one more write of a {@code JOINED} row start together behind a barrier: the player's
     * own join on an auto-approving session, or (viaApproval) the host's approval of the player's pending request.
     */
    private void raceACancelAgainstAnAddition(boolean viaApproval) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 25; round++) {
                sessionParticipantRepository.deleteAll();
                sessionRepository.deleteAll();
                commentRepository.deleteAll();
                postRepository.deleteAll();
                Long sessionId = seedSession(SessionStatus.SCHEDULED, !viaApproval);
                seedParticipant(sessionId, hostId, ParticipantStatus.JOINED);
                if (viaApproval) {
                    seedParticipant(sessionId, playerId, ParticipantStatus.REQUESTED);
                }

                CyclicBarrier barrier = new CyclicBarrier(2);
                Future<MockHttpServletResponse> cancelled = pool.submit(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    return cancel(sessionId, hostId).andReturn().getResponse();
                });
                Future<MockHttpServletResponse> joined = pool.submit(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    return (viaApproval ? approve(sessionId, hostId, playerId) : join(sessionId, playerId)).andReturn().getResponse();
                });
                MockHttpServletResponse cancelResponse = cancelled.get(30, TimeUnit.SECONDS);
                MockHttpServletResponse joinResponse = joined.get(30, TimeUnit.SECONDS);
                int cancelStatus = cancelResponse.getStatus();
                int joinStatus = joinResponse.getStatus();

                SessionStatus finalStatus = sessionRepository.findById(sessionId).orElseThrow().getStatus();
                boolean playerJoined = sessionParticipantRepository.findBySessionIdAndUserId(sessionId, playerId)
                        .filter(p -> p.getStatus() == ParticipantStatus.JOINED).isPresent();

                assertThat(finalStatus == SessionStatus.CANCELLED && playerJoined)
                        .as("round %d: a cancelled session must not hold a joined player (cancel=%d, join=%d)", round, cancelStatus, joinStatus)
                        .isFalse();
                if (cancelStatus == 200) {
                    assertThat(joinStatus).as("round %d join answered %s", round, joinResponse.getContentAsString()).isEqualTo(409);
                    assertThat(finalStatus).as("round %d", round).isEqualTo(SessionStatus.CANCELLED);
                } else {
                    assertThat(cancelStatus).as("round %d cancel answered %s", round, cancelResponse.getContentAsString()).isEqualTo(409);
                    assertThat(joinStatus).as("round %d join answered %s", round, joinResponse.getContentAsString()).isEqualTo(200);
                    assertThat(finalStatus).as("round %d", round).isEqualTo(SessionStatus.SCHEDULED);
                    assertThat(playerJoined).as("round %d", round).isTrue();
                }
            }
        } finally {
            pool.shutdownNow();
        }
    }

    // -- helpers --------------------------------------------------------------------------------

    private ResultActions cancel(Long sessionId, UUID caller) throws Exception {
        return mockMvc.perform(post("/api/sessions/{id}/cancel", sessionId).header("Authorization", bearerFor(caller, "USER"))
                .contentType(MediaType.APPLICATION_JSON).content(toJson(new CancelSessionRequest())));
    }

    private ResultActions join(Long sessionId, UUID caller) throws Exception {
        return mockMvc.perform(post("/api/sessions/{id}/join", sessionId).header("Authorization", bearerFor(caller, "USER")));
    }

    private ResultActions approve(Long sessionId, UUID caller, UUID target) throws Exception {
        return mockMvc.perform(post("/api/sessions/{id}/participants/{userId}/approve", sessionId, target)
                .header("Authorization", bearerFor(caller, "USER")));
    }

    private Long seedSession(SessionStatus status, boolean autoApprove) {
        return sessionRepository.save(Session.builder().title("Standalone cancel")
                .isPublic(true)
                .postId(seedSessionPost())
                .sessionType(SessionType.STANDALONE)
                .createdBy(hostId)
                .sportId(1L)
                .locationId(1L)
                .scheduledStart(Instant.now().plusSeconds(86400))
                .status(status)
                .capacity(9999)
                .feeType(FeeType.FREE)
                .initialSlot(0)
                .autoApprove(autoApprove)
                .build()).getId();
    }

    /** A join writes a system comment into the session's companion post, so the post must exist (as in SessionSystemCommentIntegrationTest). */
    private Long seedSessionPost() {
        return postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SESSION_POST)
                .content("Session: fixture").visibility("private").isActive(true).build()).getId();
    }

    private void seedParticipant(Long sessionId, UUID userId, ParticipantStatus participantStatus) {
        sessionParticipantRepository.save(SessionParticipant.builder()
                .sessionId(sessionId).userId(userId).status(participantStatus).build());
    }

    private void clearAll() {
        sessionParticipantRepository.deleteAll();
        sessionRepository.deleteAll();
        commentRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
    }

    private User createUser(String label) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        return userRepository.save(user);
    }
}
