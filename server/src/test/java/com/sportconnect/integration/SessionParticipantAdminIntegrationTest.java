package com.sportconnect.integration;

import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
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
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-104 through the real pipeline: the owner or an admin of a group puts one of its members IN or OUT of a SCHEDULED
 * or PREPARING group session. Real tokens, {@code SessionServiceImpl}, {@code GroupServiceImpl} roles and membership, the
 * real outbox and comment tables and {@code GlobalExceptionHandler}. The authorization boundary is the point: owner, admin,
 * plain member, outsider, an admin of another group, a deactivated caller, a deactivated target, a former member, a session
 * of another group and a standalone one. {@code SessionParticipantAdminSpec} covers every branch with mocks.
 */
class SessionParticipantAdminIntegrationTest extends RedisBaseIT {

    private static final Integer OWNER_ROLE_ID = 1;
    private static final Integer ADMIN_ROLE_ID = 2;
    private static final Integer MEMBER_ROLE_ID = 3;
    private static final String JOINED = "session.participant.joined";
    private static final String LEFT = "session.participant.left";

    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository participantRepository;
    @Autowired private SessionOutboxEventRepository outboxRepository;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private UUID ownerId;
    private UUID adminId;
    private UUID memberA;
    private UUID memberB;
    private UUID plainMember;
    private UUID deactivatedMember;
    private UUID deactivatedAdmin;
    private UUID outsiderId;
    private UUID otherGroupAdmin;
    private Long sportId;
    private Long groupId;
    private Long otherGroupId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ownerId = createUserWithRoles(true, "USER");
        adminId = createUserWithRoles(true, "USER");
        memberA = createUserWithRoles(true, "USER");
        memberB = createUserWithRoles(true, "USER");
        plainMember = createUserWithRoles(true, "USER");
        deactivatedMember = createUserWithRoles(false, "USER");
        deactivatedAdmin = createUserWithRoles(false, "USER");
        outsiderId = createUserWithRoles(true, "USER");
        otherGroupAdmin = createUserWithRoles(true, "USER");
        sportId = sportRepository.save(Sport.builder().name("SESSION-104 " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
        groupId = newGroup(ownerId);
        join(groupId, adminId, ADMIN_ROLE_ID);
        join(groupId, deactivatedAdmin, ADMIN_ROLE_ID);
        for (UUID member : List.of(memberA, memberB, plainMember, deactivatedMember)) {
            join(groupId, member, MEMBER_ROLE_ID);
        }
        otherGroupId = newGroup(otherGroupAdmin);
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        outboxRepository.deleteAll();
        commentRepository.deleteAll();
        participantRepository.deleteAll();
        sessionRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
        sportRepository.deleteAll();
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private Long newGroup(UUID owner) {
        Long id = groupRepository.save(Group.builder().countryId(1L).regionId(1L).groupName("SESSION-104 " + UUID.randomUUID())
                .createdBy(owner).isPrivate(true).isActive(true).sportId(sportId).build()).getId();
        join(id, owner, OWNER_ROLE_ID);
        return id;
    }

    private void join(Long group, UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(group).userId(userId).roleId(roleId).build());
    }

    private void leaveGroup(UUID userId) {
        groupMemberRepository.deleteAll(groupMemberRepository.findAll().stream()
                .filter(m -> m.getGroupId().equals(groupId) && m.getUserId().equals(userId)).toList());
    }

    /** A session of {@code group} (null: standalone) in {@code status}, starting in a day, auto-approve off (an IN must not need it). */
    private Long seed(Long group, SessionStatus status, Instant start) {
        Post post = postRepository.save(Post.builder().userId(ownerId).groupId(null).postType(PostType.SESSION_POST)
                .content("Session: fixture").visibility("private").isActive(true).build());
        return sessionRepository.save(Session.builder().title("Admin IN/OUT session")
                .groupId(group).isPublic(group == null).postId(post.getId())
                .sessionType(group == null ? SessionType.STANDALONE : SessionType.GROUP_RECURRING)
                .createdBy(ownerId).sportId(sportId).locationId(1L)
                .scheduledStart(start).scheduledEndAt(start.plusSeconds(3600))
                .status(status).capacity(10).feeType(FeeType.FREE).initialSlot(0).autoApprove(false)
                .build()).getId();
    }

    private Long session(SessionStatus status) {
        return seed(groupId, status, Instant.now().plusSeconds(86400));
    }

    private void row(Long sessionId, UUID userId, ParticipantStatus status) {
        participantRepository.save(SessionParticipant.builder().sessionId(sessionId).userId(userId).status(status).build());
    }

    private ResultActions call(UUID caller, Long sessionId, UUID target, String action) throws Exception {
        return mockMvc.perform(put("/api/sessions/{id}/participants/{userId}", sessionId, target)
                .header("Authorization", bearer(caller))
                .contentType(MediaType.APPLICATION_JSON)
                .content(toJson(Map.of("action", action))));
    }

    private ParticipantStatus statusOf(Long sessionId, UUID userId) {
        return participantRepository.findBySessionIdAndUserId(sessionId, userId).map(SessionParticipant::getStatus).orElse(null);
    }

    private long events(String type) {
        return outboxRepository.findAll().stream().filter(e -> type.equals(e.getEventType())).count();
    }

    private long systemComments(SystemCode code) {
        return commentRepository.findAll().stream().filter(c -> code == c.getSystemCode()).count();
    }

    private void assertNothingWritten(Long sessionId) {
        assertThat(participantRepository.findAll().stream().filter(p -> p.getSessionId().equals(sessionId))).isEmpty();
        assertThat(outboxRepository.count()).isZero();
        assertThat(commentRepository.count()).isZero();
    }

    // ---- IN ---------------------------------------------------------------------------------------------------------

    @Test
    void theOwnerPutsAMemberIn_theRowIsJoined_theJoinedEventNamesTheMember_andOneSystemCommentIsWritten() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);

        call(ownerId, id, memberA, "IN").andExpect(status().isOk());

        assertThat(statusOf(id, memberA)).isEqualTo(ParticipantStatus.JOINED);
        List<SessionOutboxEvent> joined = outboxRepository.findAll().stream().filter(e -> JOINED.equals(e.getEventType())).toList();
        assertThat(joined).hasSize(1);
        assertThat(objectMapper.readTree(joined.get(0).getPayload()).get("actorId").asText()).isEqualTo(memberA.toString());
        assertThat(systemComments(SystemCode.SESSION_JOINED)).isEqualTo(1);
    }

    @Test
    void anAdminPutsAMemberIn_toAPreparingSession() throws Exception {
        Long id = session(SessionStatus.PREPARING);

        call(adminId, id, memberA, "IN").andExpect(status().isOk());

        assertThat(statusOf(id, memberA)).isEqualTo(ParticipantStatus.JOINED);
    }

    @Test
    void inTurnsAnInvitedRequestedOrLeftRowIntoJoined_withNoApprovalStep() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        row(id, memberA, ParticipantStatus.INVITED);
        row(id, memberB, ParticipantStatus.REQUESTED);
        row(id, plainMember, ParticipantStatus.LEFT);

        for (UUID target : List.of(memberA, memberB, plainMember)) {
            call(ownerId, id, target, "IN").andExpect(status().isOk());
            assertThat(statusOf(id, target)).isEqualTo(ParticipantStatus.JOINED);
        }
        assertThat(participantRepository.findAll().stream().filter(p -> p.getSessionId().equals(id)).count()).isEqualTo(3);
        assertThat(events(JOINED)).isEqualTo(3);
    }

    @Test
    void inForAMemberWhoIsAlreadyJoined_is409_andWritesNothingMore() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        call(ownerId, id, memberA, "IN").andExpect(status().isOk());

        call(ownerId, id, memberA, "IN").andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_ALREADY_PARTICIPANT"));

        assertThat(events(JOINED)).isEqualTo(1);
        assertThat(systemComments(SystemCode.SESSION_JOINED)).isEqualTo(1);
    }

    @Test
    void inIgnoresTheCapacity() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        Session full = sessionRepository.findById(id).orElseThrow();
        full.setCapacity(1);
        sessionRepository.save(full);
        row(id, memberB, ParticipantStatus.JOINED);

        call(ownerId, id, memberA, "IN").andExpect(status().isOk());

        assertThat(statusOf(id, memberA)).isEqualTo(ParticipantStatus.JOINED);
    }

    // ---- OUT --------------------------------------------------------------------------------------------------------

    @Test
    void outTakesAJoinedMemberOff_theLeftEventNamesTheMember_andOneSystemCommentIsWritten() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        row(id, memberA, ParticipantStatus.JOINED);

        call(adminId, id, memberA, "OUT").andExpect(status().isOk());

        assertThat(statusOf(id, memberA)).isEqualTo(ParticipantStatus.LEFT);
        List<SessionOutboxEvent> left = outboxRepository.findAll().stream().filter(e -> LEFT.equals(e.getEventType())).toList();
        assertThat(left).hasSize(1);
        assertThat(objectMapper.readTree(left.get(0).getPayload()).get("actorId").asText()).isEqualTo(memberA.toString());
        assertThat(systemComments(SystemCode.SESSION_LEFT)).isEqualTo(1);
    }

    @Test
    void outForAMemberWhoIsNotJoined_is409_forNoRowAndForInvitedRequestedAndLeft() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        row(id, memberA, ParticipantStatus.INVITED);
        row(id, memberB, ParticipantStatus.REQUESTED);
        row(id, plainMember, ParticipantStatus.LEFT);

        for (UUID target : List.of(memberA, memberB, plainMember, ownerId)) {
            call(ownerId, id, target, "OUT").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.errorCode").value("SESSION_NOT_PARTICIPANT"));
        }
        assertThat(statusOf(id, memberA)).isEqualTo(ParticipantStatus.INVITED);
        assertThat(statusOf(id, memberB)).isEqualTo(ParticipantStatus.REQUESTED);
        assertThat(outboxRepository.count()).isZero();
    }

    @Test
    void outKeepsTheFifteenMinuteRule_theMemberStaysJoined() throws Exception {
        Long id = seed(groupId, SessionStatus.SCHEDULED, Instant.now().plusSeconds(10 * 60));
        row(id, memberA, ParticipantStatus.JOINED);

        call(ownerId, id, memberA, "OUT").andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_LEAVE_TOO_LATE"));

        assertThat(statusOf(id, memberA)).isEqualTo(ParticipantStatus.JOINED);
        assertThat(outboxRepository.count()).isZero();
        assertThat(commentRepository.count()).isZero();
    }

    // ---- who may call -----------------------------------------------------------------------------------------------

    @Test
    void aPlainMember_anOutsider_andAnAdminOfAnotherGroup_areRefusedWith403_andNothingIsWritten() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);

        for (UUID caller : List.of(plainMember, outsiderId, otherGroupAdmin)) {
            call(caller, id, memberA, "IN").andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_ADMIN_REQUIRED"));
        }
        assertNothingWritten(id);
    }

    @Test
    void aMemberCannotPutThemselvesIn() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);

        call(memberA, id, memberA, "IN").andExpect(status().isForbidden());

        assertNothingWritten(id);
    }

    @Test
    void aDeactivatedAdmin_getsNothing() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);

        call(deactivatedAdmin, id, memberA, "IN").andExpect(status().is4xxClientError());

        assertNothingWritten(id);
    }

    @Test
    void theOwnerOfAnotherGroup_cannotTouchThisGroupsSession_andThisGroupsOwnerCannotTouchTheirs() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        Long otherSession = seed(otherGroupId, SessionStatus.SCHEDULED, Instant.now().plusSeconds(86400));

        call(otherGroupAdmin, id, memberA, "IN").andExpect(status().isForbidden());
        call(ownerId, otherSession, memberA, "IN").andExpect(status().isForbidden());

        assertNothingWritten(id);
        assertNothingWritten(otherSession);
    }

    @Test
    void aStandaloneSession_is403_forEveryone() throws Exception {
        Long id = seed(null, SessionStatus.SCHEDULED, Instant.now().plusSeconds(86400));

        call(ownerId, id, memberA, "IN").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_ADMIN_REQUIRED"));

        assertNothingWritten(id);
    }

    @Test
    void anUnknownSession_is404() throws Exception {
        call(ownerId, 987654L, memberA, "IN").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("SESSION_NOT_FOUND"));
    }

    @Test
    void aSessionOfADeactivatedGroup_is404() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        Group group = groupRepository.findById(groupId).orElseThrow();
        group.setIsActive(false);
        groupRepository.save(group);

        call(ownerId, id, memberA, "IN").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("SESSION_NOT_FOUND"));

        assertThat(participantRepository.count()).isZero();
    }

    // ---- the status gate and the target -----------------------------------------------------------------------------

    @Test
    void anOngoingCompletedOrCancelledSession_is409_forInAndOut() throws Exception {
        for (SessionStatus status : List.of(SessionStatus.ONGOING, SessionStatus.COMPLETED, SessionStatus.CANCELLED)) {
            Long id = session(status);
            row(id, memberB, ParticipantStatus.JOINED);

            call(ownerId, id, memberA, "IN").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.errorCode").value("SESSION_PARTICIPANT_EDIT_NOT_ALLOWED"));
            call(ownerId, id, memberB, "OUT").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.errorCode").value("SESSION_PARTICIPANT_EDIT_NOT_ALLOWED"));

            assertThat(statusOf(id, memberA)).isNull();
            assertThat(statusOf(id, memberB)).isEqualTo(ParticipantStatus.JOINED);
        }
        assertThat(outboxRepository.count()).isZero();
    }

    @Test
    void aTargetWhoIsNotAMember_aFormerMember_andADeactivatedMember_are409_forInAndOut() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        row(id, memberB, ParticipantStatus.JOINED);
        leaveGroup(memberB);

        for (UUID target : List.of(outsiderId, memberB, deactivatedMember)) {
            for (String action : List.of("IN", "OUT")) {
                call(ownerId, id, target, action).andExpect(status().isConflict())
                        .andExpect(jsonPath("$.errorCode").value("SESSION_TARGET_NOT_GROUP_MEMBER"));
            }
        }
        assertThat(statusOf(id, outsiderId)).isNull();
        assertThat(statusOf(id, deactivatedMember)).isNull();
        assertThat(statusOf(id, memberB)).isEqualTo(ParticipantStatus.JOINED);
        assertThat(outboxRepository.count()).isZero();
    }

    @Test
    void aBodyWithNoAction_is400() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);

        mockMvc.perform(put("/api/sessions/{id}/participants/{userId}", id, memberA)
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());

        assertNothingWritten(id);
    }

    // ---- two at once ------------------------------------------------------------------------------------------------

    @Test
    void twoSimultaneousIns_ofTheSameMember_giveOneOkAndOne409_andOneEvent() throws Exception {
        Long id = session(SessionStatus.SCHEDULED);
        CyclicBarrier barrier = new CyclicBarrier(2);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> inCall = () -> {
                barrier.await(10, TimeUnit.SECONDS);
                return call(ownerId, id, memberA, "IN").andReturn().getResponse().getStatus();
            };
            Future<Integer> first = pool.submit(inCall);
            Future<Integer> second = pool.submit(inCall);

            assertThat(List.of(first.get(30, TimeUnit.SECONDS), second.get(30, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(participantRepository.findAll().stream().filter(p -> p.getSessionId().equals(id)).count()).isEqualTo(1);
        assertThat(events(JOINED)).isEqualTo(1);
        assertThat(systemComments(SystemCode.SESSION_JOINED)).isEqualTo(1);
    }
}
