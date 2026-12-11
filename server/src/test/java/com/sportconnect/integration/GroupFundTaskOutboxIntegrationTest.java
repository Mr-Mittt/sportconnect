package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.common.outbox.OutboxEventStatus;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupFund;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupOutboxEvent;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupFundTaskRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupOutboxEventRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.user.entity.User;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B31 - every fund task step writes its outbox row, in the same transaction, for the other party of the task. Through the real pipeline
 * (controller, {@code GroupFundTaskServiceImpl}, {@code GroupOutboxWriter}, the real {@code group_outbox_events} table on H2): the key,
 * the recipient and the actor of each row; a self task, a direct expense, an edit that changes nothing and every refused action write
 * nothing. The relay is switched off in tests, so the rows stay {@code PENDING}.
 *
 * <p>Not proven here: publishing to a real broker and the consumer (see {@code GroupEventsConsumerIntegrationTest}), two real instances
 * draining the table.
 */
class GroupFundTaskOutboxIntegrationTest extends BaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_MEMBER = 3;

    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private GroupFundRepository groupFundRepository;
    @Autowired private GroupFundTaskRepository groupFundTaskRepository;
    @Autowired private GroupOutboxEventRepository outboxRepository;
    @Autowired private UserRepository userRepository;

    private UUID ownerId;
    private UUID treasurerId;
    private UUID memberId;
    private Long groupId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ownerId = createUser();
        treasurerId = createUser();
        memberId = createUser();
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("Fund outbox " + UUID.randomUUID()).createdBy(ownerId).isActive(true).build()).getId();
        addMember(ownerId, ROLE_OWNER);
        addMember(treasurerId, ROLE_MEMBER);
        addMember(memberId, ROLE_MEMBER);
        groupFundRepository.save(GroupFund.builder().groupId(groupId).enabled(true).treasurerId(treasurerId)
                .openingBalance(10_000L).balance(10_000L).build());
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        outboxRepository.deleteAll();
        groupFundTaskRepository.deleteAll();
        groupFundRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    private UUID createUser() {
        User user = new User();
        user.setUsername("u_" + UUID.randomUUID());
        user.setEmail("u_" + UUID.randomUUID() + "@example.com");
        user.setFirstName("Fund");
        user.setLastName("Person");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        return userRepository.save(user).getId();
    }

    private void addMember(UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(userId).roleId(roleId).build());
    }

    private ResultActions send(MockHttpServletRequestBuilder builder, UUID caller, Object body) throws Exception {
        builder.header("Authorization", bearerFor(caller, "USER"));
        if (body != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
        }
        return mockMvc.perform(builder);
    }

    private ResultActions act(UUID caller, long taskId, String action) throws Exception {
        return send(post("/api/groups/{g}/fund/tasks/{t}/" + action, groupId, taskId), caller, null);
    }

    private ResultActions edit(UUID caller, long taskId, Map<String, Object> body) throws Exception {
        return send(put("/api/groups/{g}/fund/tasks/{t}", groupId, taskId), caller, body);
    }

    private JsonNode data(ResultActions result) throws Exception {
        MvcResult r = result.andReturn();
        return objectMapper.readTree(r.getResponse().getContentAsString()).get("data");
    }

    private long createInflow(UUID assignee, long amount) throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId,
                Map.of("assigneeIds", List.of(assignee), "amount", amount, "message", "fee"));
        r.andExpect(status().isCreated());
        return data(r).get(0).get("id").asLong();
    }

    private long createOutflow(UUID author, long amount) throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/outflows", groupId), author, Map.of("amount", amount, "message", "balls"));
        r.andExpect(status().isCreated());
        return data(r).get("id").asLong();
    }

    /** The rows written so far, oldest first, as {key, recipient, actor} strings plus the parsed payload. */
    private List<GroupOutboxEvent> events() {
        return outboxRepository.findAll().stream().sorted((a, b) -> Long.compare(a.getId(), b.getId())).toList();
    }

    private void assertLast(String key, UUID recipient, UUID actor) throws Exception {
        List<GroupOutboxEvent> all = events();
        GroupOutboxEvent last = all.get(all.size() - 1);
        assertThat(last.getEventType()).isEqualTo(key);
        JsonNode payload = objectMapper.readTree(last.getPayload());
        assertThat(payload.get("recipientUserId").asText()).isEqualTo(recipient.toString());
        assertThat(payload.get("actorId").asText()).isEqualTo(actor.toString());
        assertThat(payload.get("groupId").asLong()).isEqualTo(groupId);
        assertThat(last.getStatus()).isEqualTo(OutboxEventStatus.PENDING);
    }

    @Test
    void anInflowLifecycleTellsTheOtherPartyAtEveryStep() throws Exception {
        long id = createInflow(memberId, 500);
        assertThat(events()).hasSize(1);
        assertLast("group.fund.task.assigned", memberId, treasurerId);

        act(treasurerId, id, "remind").andExpect(status().isOk());
        assertLast("group.fund.task.reminded", memberId, treasurerId);

        edit(treasurerId, id, Map.of("amount", 600)).andExpect(status().isOk());
        assertLast("group.fund.task.edited", memberId, treasurerId);
        assertThat(objectMapper.readTree(events().get(events().size() - 1).getPayload()).get("reset").asBoolean()).isFalse();

        act(memberId, id, "done").andExpect(status().isOk());
        assertLast("group.fund.task.done", treasurerId, memberId);

        act(memberId, id, "remind").andExpect(status().isOk());
        assertLast("group.fund.task.reminded", treasurerId, memberId);

        edit(treasurerId, id, Map.of("amount", 700)).andExpect(status().isOk());
        assertLast("group.fund.task.edited", memberId, treasurerId);
        assertThat(objectMapper.readTree(events().get(events().size() - 1).getPayload()).get("reset").asBoolean())
                .as("an amount edit on a DONE task sends it back to OPEN").isTrue();

        act(memberId, id, "done").andExpect(status().isOk());
        act(treasurerId, id, "reject").andExpect(status().isOk());
        assertLast("group.fund.task.rejected", memberId, treasurerId);

        act(memberId, id, "decline").andExpect(status().isOk());
        assertLast("group.fund.task.declined", treasurerId, memberId);

        act(treasurerId, id, "cancel").andExpect(status().isOk());
        assertLast("group.fund.task.cancelled", memberId, treasurerId);

        long second = createInflow(memberId, 100);
        act(memberId, second, "done").andExpect(status().isOk());
        act(treasurerId, second, "verify").andExpect(status().isOk());
        assertLast("group.fund.task.verified", memberId, treasurerId);
    }

    @Test
    void aMembersRequestTellsTheTreasurerFirstAndThenTheMemberWhoVerifiesTellsTheTreasurer() throws Exception {
        long id = createOutflow(memberId, 300);
        assertLast("group.fund.task.assigned", treasurerId, memberId);

        act(treasurerId, id, "done").andExpect(status().isOk());
        assertLast("group.fund.task.done", memberId, treasurerId);

        act(memberId, id, "verify").andExpect(status().isOk());
        assertLast("group.fund.task.verified", treasurerId, memberId);
    }

    @Test
    void aSelfTaskAndADirectExpenseWriteNoEvent() throws Exception {
        long self = createInflow(treasurerId, 100);
        send(post("/api/groups/{g}/fund/expenses", groupId), treasurerId, Map.of("amount", 50, "message", "water"))
                .andExpect(status().isCreated());
        act(treasurerId, self, "verify").andExpect(status().isOk());
        long selfOut = createOutflow(treasurerId, 20);
        edit(treasurerId, selfOut, Map.of("amount", 25)).andExpect(status().isOk());
        assertThat(events()).isEmpty();
    }

    @Test
    void anEditThatChangesNothingWritesNoEvent_andAMessageOnlyEditDoes() throws Exception {
        long id = createInflow(memberId, 500);
        outboxRepository.deleteAll();

        edit(treasurerId, id, Map.of("amount", 500)).andExpect(status().isOk());
        assertThat(events()).isEmpty();

        edit(treasurerId, id, Map.of("message", "now with a message")).andExpect(status().isOk());
        assertThat(events()).hasSize(1);
        assertLast("group.fund.task.edited", memberId, treasurerId);
    }

    @Test
    void aRefusedActionWritesNoEvent() throws Exception {
        long id = createInflow(memberId, 500);
        outboxRepository.deleteAll();

        // the wrong party, the wrong status, a stranger's view of it
        act(treasurerId, id, "done").andExpect(status().isForbidden());
        act(memberId, id, "verify").andExpect(status().isForbidden());
        act(treasurerId, id, "reject").andExpect(status().isConflict());
        act(ownerId, id, "remind").andExpect(status().isForbidden());
        assertThat(events()).isEmpty();

        // a disabled fund refuses the step, and nothing is announced
        GroupFund fund = groupFundRepository.findByGroupId(groupId).orElseThrow();
        fund.setEnabled(false);
        groupFundRepository.save(fund);
        act(memberId, id, "done").andExpect(status().isNotFound());
        assertThat(events()).isEmpty();
    }
}
