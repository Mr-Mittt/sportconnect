package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupOutboxEvent;
import com.sportconnect.group.entity.GroupSettings;
import com.sportconnect.group.repository.GroupInvitationInviterRepository;
import com.sportconnect.group.repository.GroupInvitationRepository;
import com.sportconnect.group.repository.GroupJoinRequestRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupOutboxEventRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.repository.GroupSettingsRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.Friendship;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.FriendshipRepository;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B21 - every join request and invitation step writes its outbox row in the same transaction, for the right people. Through the real
 * pipeline (controller, {@code GroupServiceImpl}, {@code GroupMembershipEventPublisher}, {@code GroupOutboxWriter}, the real
 * {@code group_outbox_events} table on H2): the key, the recipient, the actor and the message of each row, the four auto-accept paths, and
 * nothing written for a cancel, a repeated co-invite, the actor's own action or a refused call. The relay is off in tests, so the rows
 * stay {@code PENDING}.
 *
 * <p>Not proven here: publishing to a real broker and the consumer ({@code GroupEventsConsumerIntegrationTest}).
 */
class GroupMembershipOutboxIntegrationTest extends BaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;
    private static final String GROUP_NAME_PREFIX = "Membership outbox ";

    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupSettingsRepository groupSettingsRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private GroupJoinRequestRepository joinRequestRepository;
    @Autowired private GroupInvitationRepository invitationRepository;
    @Autowired private GroupInvitationInviterRepository inviterRepository;
    @Autowired private GroupOutboxEventRepository outboxRepository;
    @Autowired private FriendshipRepository friendshipRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private UserRepository userRepository;

    private UUID ownerId;
    private UUID adminId;
    private UUID memberId;
    private UUID outsiderId;
    private Long groupId;
    private String groupName;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ownerId = createUser();
        adminId = createUser();
        memberId = createUser();
        outsiderId = createUser();
        groupName = GROUP_NAME_PREFIX + UUID.randomUUID();
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName(groupName).createdBy(ownerId).isActive(true).isPrivate(false).build()).getId();
        groupSettingsRepository.save(GroupSettings.builder().groupId(groupId).groupTypeId(1L).allowMemberInvites(true).build());
        addMember(ownerId, ROLE_OWNER);
        addMember(adminId, ROLE_ADMIN);
        addMember(memberId, ROLE_MEMBER);
        befriend(memberId, outsiderId);
        befriend(ownerId, outsiderId);
        befriend(adminId, outsiderId);
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        outboxRepository.deleteAll();
        inviterRepository.deleteAll();
        invitationRepository.deleteAll();
        joinRequestRepository.deleteAll();
        friendshipRepository.deleteAll();
        postRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupSettingsRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    private UUID createUser() {
        User user = new User();
        user.setUsername("u_" + UUID.randomUUID());
        user.setEmail("u_" + UUID.randomUUID() + "@example.com");
        user.setFirstName("Member");
        user.setLastName("Person");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        return userRepository.save(user).getId();
    }

    private void addMember(UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(userId).roleId(roleId).build());
    }

    private void befriend(UUID a, UUID b) {
        friendshipRepository.save(Friendship.builder().userId(a).friendId(b).build());
        friendshipRepository.save(Friendship.builder().userId(b).friendId(a).build());
    }

    private ResultActions send(MockHttpServletRequestBuilder builder, UUID caller, Object body) throws Exception {
        builder.header("Authorization", bearerFor(caller, "USER"));
        if (body != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
        }
        return mockMvc.perform(builder);
    }

    private long requestToJoin(UUID caller) throws Exception {
        ResultActions r = send(post("/api/groups/join-requests"), caller, Map.of("groupName", groupName));
        r.andExpect(status().isCreated());
        return data(r).get("id").asLong();
    }

    private long invite(UUID inviter, UUID invitee) throws Exception {
        ResultActions r = send(post("/api/groups/{g}/invitations", groupId), inviter, Map.of("inviteeId", invitee.toString()));
        r.andExpect(status().isCreated());
        return data(r).get("id").asLong();
    }

    private JsonNode data(ResultActions result) throws Exception {
        MvcResult r = result.andReturn();
        return objectMapper.readTree(r.getResponse().getContentAsString()).get("data");
    }

    private List<GroupOutboxEvent> events() {
        return outboxRepository.findAll().stream().sorted((a, b) -> Long.compare(a.getId(), b.getId())).toList();
    }

    /** The rows from index {@code from} on, as "key>recipient" strings in write order. */
    private List<String> rowsFrom(int from) throws Exception {
        List<GroupOutboxEvent> all = events();
        List<String> out = new java.util.ArrayList<>();
        for (GroupOutboxEvent e : all.subList(from, all.size())) {
            out.add(e.getEventType() + ">" + objectMapper.readTree(e.getPayload()).get("recipientUserId").asText());
        }
        return out;
    }

    private JsonNode payloadOf(int index) throws Exception {
        return objectMapper.readTree(events().get(index).getPayload());
    }

    private String row(String key, UUID recipient) {
        return key + ">" + recipient;
    }

    @Test
    void aNewJoinRequestTellsTheOwnerAndTheAdminAndTheDecisionTellsTheRequester() throws Exception {
        long requestId = requestToJoin(outsiderId);
        assertThat(rowsFrom(0)).containsExactlyInAnyOrder(
                row("group.join_request.created", ownerId), row("group.join_request.created", adminId));
        assertThat(payloadOf(0).get("actorId").asText()).isEqualTo(outsiderId.toString());
        assertThat(payloadOf(0).get("groupId").asLong()).isEqualTo(groupId);
        assertThat(payloadOf(0).get("joinRequestId").asLong()).isEqualTo(requestId);

        send(put("/api/groups/join-requests/{r}/accept", requestId), adminId, null).andExpect(status().isOk());
        assertThat(rowsFrom(2)).containsExactly(row("group.join_request.approved", outsiderId));
        assertThat(payloadOf(2).get("actorId").asText()).isEqualTo(adminId.toString());
    }

    @Test
    void aDeclinedJoinRequestTellsTheRequester() throws Exception {
        long requestId = requestToJoin(outsiderId);

        send(put("/api/groups/join-requests/{r}/decline", requestId), ownerId, null).andExpect(status().isOk());

        assertThat(rowsFrom(2)).containsExactly(row("group.join_request.rejected", outsiderId));
    }

    // B36: the reviewer's optional reason is the message of the declined row (trimmed); a blank one and an approval carry none
    @Test
    void aDeclinedJoinRequestCarriesTheReviewersTrimmedReason() throws Exception {
        long requestId = requestToJoin(outsiderId);

        send(put("/api/groups/join-requests/{r}/decline", requestId), ownerId, Map.of("reason", "  The group is full  "))
                .andExpect(status().isOk());

        assertThat(rowsFrom(2)).containsExactly(row("group.join_request.rejected", outsiderId));
        assertThat(payloadOf(2).path("message").asText("")).isEqualTo("The group is full");
    }

    @Test
    void aBlankReasonOnADeclineAndAnApprovalCarryNoMessage() throws Exception {
        long declined = requestToJoin(outsiderId);
        send(put("/api/groups/join-requests/{r}/decline", declined), ownerId, Map.of("reason", "   ")).andExpect(status().isOk());
        assertThat(payloadOf(2).path("message").asText("")).isEmpty();

        UUID other = createUser();
        long approved = requestToJoin(other);
        send(put("/api/groups/join-requests/{r}/accept", approved), ownerId, null).andExpect(status().isOk());
        assertThat(rowsFrom(5)).containsExactly(row("group.join_request.approved", other));
        assertThat(payloadOf(5).path("message").asText("")).isEmpty();
    }

    @Test
    void aReasonOver500CharactersIsRefusedAndTheRequestStaysPending() throws Exception {
        long requestId = requestToJoin(outsiderId);

        send(put("/api/groups/join-requests/{r}/decline", requestId), ownerId, Map.of("reason", "x".repeat(501)))
                .andExpect(status().isBadRequest());

        assertThat(events()).hasSize(2);
        send(put("/api/groups/join-requests/{r}/decline", requestId), ownerId, Map.of("reason", "x".repeat(500)))
                .andExpect(status().isOk());
        assertThat(payloadOf(2).path("message").asText("")).hasSize(500);
    }

    @Test
    void cancellingAJoinRequestWritesNothing() throws Exception {
        long requestId = requestToJoin(outsiderId);
        int before = events().size();

        send(delete("/api/groups/join-requests/{r}", requestId), outsiderId, null).andExpect(status().isOk());

        assertThat(events()).hasSize(before);
    }

    @Test
    void aRefusedAcceptWritesNothing() throws Exception {
        long requestId = requestToJoin(outsiderId);
        int before = events().size();

        send(put("/api/groups/join-requests/{r}/accept", requestId), memberId, null).andExpect(status().isForbidden());

        assertThat(events()).hasSize(before);
    }

    @Test
    void aMemberInvitationWaitsForApprovalThenReachesTheInviteeAndTheAnswerGoesBackToTheInviter() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        assertThat(rowsFrom(0)).containsExactlyInAnyOrder(
                row("group.invitation.pending_approval", ownerId), row("group.invitation.pending_approval", adminId));
        assertThat(payloadOf(0).get("actorId").asText()).isEqualTo(memberId.toString());
        assertThat(payloadOf(0).get("invitationId").asLong()).isEqualTo(invitationId);

        send(put("/api/groups/invitations/{i}/approve", invitationId), adminId, null).andExpect(status().isOk());
        assertThat(rowsFrom(2)).containsExactly(row("group.invitation.created", outsiderId));
        assertThat(payloadOf(2).get("actorId").asText()).isEqualTo(adminId.toString());

        send(put("/api/groups/invitations/{i}/accept", invitationId), outsiderId, null).andExpect(status().isOk());
        assertThat(rowsFrom(3)).containsExactly(row("group.invitation.accepted", memberId));
        assertThat(payloadOf(3).get("actorId").asText()).isEqualTo(outsiderId.toString());
    }

    @Test
    void aRejectedInvitationTellsEveryInviterWithTheReason() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        send(put("/api/groups/invitations/{i}/approve", invitationId), adminId, null).andExpect(status().isOk());
        int before = events().size();

        send(put("/api/groups/invitations/{i}/reject", invitationId), outsiderId, Map.of("reason", "not for me"))
                .andExpect(status().isOk());

        assertThat(rowsFrom(before)).containsExactly(row("group.invitation.declined", memberId));
        assertThat(payloadOf(before).get("message").asText()).isEqualTo("not for me");
    }

    @Test
    void aCoInviterHearsTheAnswerToo() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        UUID second = createUser();
        addMember(second, ROLE_MEMBER);
        befriend(second, outsiderId);
        send(post("/api/groups/{g}/invitations", groupId), second, Map.of("inviteeId", outsiderId.toString()))
                .andExpect(status().is2xxSuccessful());
        send(put("/api/groups/invitations/{i}/approve", invitationId), adminId, null).andExpect(status().isOk());
        int before = events().size();

        send(put("/api/groups/invitations/{i}/reject", invitationId), outsiderId, Map.of("reason", "no")).andExpect(status().isOk());

        assertThat(rowsFrom(before)).containsExactlyInAnyOrder(
                row("group.invitation.declined", memberId), row("group.invitation.declined", second));
    }

    @Test
    void anOwnersDeclineBeforeTheInviteeSeesItTellsTheInviter() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        int before = events().size();

        send(put("/api/groups/invitations/{i}/decline", invitationId), ownerId, null).andExpect(status().isOk());

        assertThat(rowsFrom(before)).containsExactly(row("group.invitation.declined_by_owner", memberId));
    }

    @Test
    void anOwnerInvitationGoesStraightToTheInviteeAndAdminsAreNotAsked() throws Exception {
        invite(ownerId, outsiderId);

        assertThat(rowsFrom(0)).containsExactly(row("group.invitation.created", outsiderId));
        assertThat(payloadOf(0).get("actorId").asText()).isEqualTo(ownerId.toString());
    }

    @Test
    void aSecondMemberInvitingTheSamePersonWritesNothingMore() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        int before = events().size();
        UUID second = createUser();
        addMember(second, ROLE_MEMBER);
        befriend(second, outsiderId);

        ResultActions r = send(post("/api/groups/{g}/invitations", groupId), second, Map.of("inviteeId", outsiderId.toString()));
        r.andExpect(status().is2xxSuccessful());

        assertThat(data(r).get("id").asLong()).isEqualTo(invitationId);
        assertThat(events()).hasSize(before);
    }

    @Test
    void cancellingAnInvitationWritesNothing() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        int before = events().size();

        send(delete("/api/groups/invitations/{i}", invitationId), memberId, null).andExpect(status().isOk());

        assertThat(events()).hasSize(before);
    }

    @Test
    void anOwnerInvitingSomeoneWhoAlreadyAskedToJoinApprovesTheRequestAndTellsTheInviter() throws Exception {
        long requestId = requestToJoin(outsiderId);
        int before = events().size();

        invite(adminId, outsiderId);

        // the request is approved for the requester, and the invitation counts as accepted by the invitee, so its inviter (the admin) hears it
        assertThat(rowsFrom(before)).containsExactlyInAnyOrder(
                row("group.join_request.approved", outsiderId), row("group.invitation.accepted", adminId));
        assertThat(joinRequestRepository.findById(requestId).orElseThrow().getStatus()).isEqualTo("accepted");
    }

    @Test
    void aMemberInvitationApprovedAfterTheInviteeAskedToJoinTellsTheRequesterAndTheInviter() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        requestToJoin(outsiderId);
        int before = events().size();

        send(put("/api/groups/invitations/{i}/approve", invitationId), adminId, null).andExpect(status().isOk());

        assertThat(rowsFrom(before)).containsExactlyInAnyOrder(
                row("group.join_request.approved", outsiderId), row("group.invitation.accepted", memberId));
    }

    @Test
    void aJoinRequestMadeWhileAnInvitationWaitsForTheInviteeAcceptsItAndTellsTheInviters() throws Exception {
        long invitationId = invite(memberId, outsiderId);
        send(put("/api/groups/invitations/{i}/approve", invitationId), adminId, null).andExpect(status().isOk());
        int before = events().size();

        send(post("/api/groups/join-requests"), outsiderId, Map.of("groupName", groupName)).andExpect(status().isCreated());

        assertThat(rowsFrom(before)).containsExactly(row("group.invitation.accepted", memberId));
    }

    @Test
    void anAdminAddingAMemberDirectlyTellsTheInvitee() throws Exception {
        send(post("/api/groups/{g}/members", groupId).param("targetUserId", outsiderId.toString()), adminId, null)
                .andExpect(status().isOk());

        assertThat(rowsFrom(0)).containsExactly(row("group.invitation.created", outsiderId));
        assertThat(payloadOf(0).get("actorId").asText()).isEqualTo(adminId.toString());
    }
}
