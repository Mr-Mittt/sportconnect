package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupFund;
import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.entity.GroupFundTaskStatus;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupFundTaskRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.social.post.repository.PostRepository;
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

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B30 - the fund's money flow through the real pipeline (controller, {@code GroupFundTaskServiceImpl}, real repositories and their
 * native compare-and-set SQL on H2, {@code UserServiceImpl}). Covers who may create and act, visibility (an owner or admin who is
 * neither author nor assignee sees nothing), a disabled fund refusing everything, the balance rule
 * ({@code balance = opening + the sum of counted entries}), edits (amount and message only while OPEN), reminders, and two-thread races.
 *
 * <p>Not proven here: PostgreSQL's own execution of the SQL (see {@code GroupFundTaskPostgresRaceTest}) and two real instances.
 */
class GroupFundTaskIntegrationTest extends BaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;

    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private GroupFundRepository groupFundRepository;
    @Autowired private GroupFundTaskRepository groupFundTaskRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PostRepository postRepository;

    private UUID ownerId;
    private UUID adminId;
    private UUID treasurerId;
    private UUID memberId;
    private UUID otherMemberId;
    private UUID strangerId;
    private Long groupId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ownerId = createUser(true);
        adminId = createUser(true);
        treasurerId = createUser(true);
        memberId = createUser(true);
        otherMemberId = createUser(true);
        strangerId = createUser(true);
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("Fund group " + UUID.randomUUID()).createdBy(ownerId).isActive(true).build()).getId();
        addMember(ownerId, ROLE_OWNER);
        addMember(adminId, ROLE_ADMIN);
        addMember(treasurerId, ROLE_MEMBER);
        addMember(memberId, ROLE_MEMBER);
        addMember(otherMemberId, ROLE_MEMBER);
        groupFundRepository.save(GroupFund.builder().groupId(groupId).enabled(true).treasurerId(treasurerId)
                .openingBalance(10_000L).balance(10_000L).build());
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        postRepository.deleteAll();
        groupFundTaskRepository.deleteAll();
        groupFundRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    // -- fixtures and helpers ------------------------------------------------

    private UUID createUser(boolean active) {
        User user = new User();
        user.setUsername("u_" + UUID.randomUUID());
        user.setEmail("u_" + UUID.randomUUID() + "@example.com");
        user.setFirstName("Fund");
        user.setLastName("Person");
        user.setIsEmailVerified(false);
        user.setIsActive(active);
        return userRepository.save(user).getId();
    }

    private void addMember(UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(userId).roleId(roleId).build());
    }

    private long balance() {
        return groupFundRepository.findByGroupId(groupId).orElseThrow().getBalance();
    }

    private ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder builder, UUID caller, Object body) throws Exception {
        builder.header("Authorization", bearerFor(caller, "USER"));
        if (body != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
        }
        return mockMvc.perform(builder);
    }

    private ResultActions act(UUID caller, long taskId, String action, Object body) throws Exception {
        return send(post("/api/groups/{g}/fund/tasks/{t}/" + action, groupId, taskId), caller, body);
    }

    private JsonNode data(ResultActions result) throws Exception {
        MvcResult r = result.andReturn();
        return objectMapper.readTree(r.getResponse().getContentAsString()).get("data");
    }

    private long createInflow(UUID assignee, long amount) throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId,
                Map.of("assigneeIds", List.of(assignee), "amount", amount, "message", "monthly fee"));
        r.andExpect(status().isCreated());
        return data(r).get(0).get("id").asLong();
    }

    private long createOutflow(UUID author, long amount) throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/outflows", groupId), author, Map.of("amount", amount, "message", "balls"));
        r.andExpect(status().isCreated());
        return data(r).get("id").asLong();
    }

    // -- creation ---------------------------------------------------------------

    @Test
    void treasurerCreatesOneTaskPerAssigneeIncludingThemselvesWithDefaultDeadline() throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId,
                Map.of("assigneeIds", List.of(memberId, treasurerId), "amount", 500));
        r.andExpect(status().isCreated()).andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].status").value("OPEN")).andExpect(jsonPath("$.data[0].kind").value("IN"));
        JsonNode tasks = data(r);
        assertThat(tasks.get(1).get("assigneeId").asText()).isEqualTo(treasurerId.toString());
        assertThat(tasks.get(1).get("authorId").asText()).isEqualTo(treasurerId.toString());
        assertThat(Instant.parse(tasks.get(0).get("deadline").asText())).isAfter(Instant.now());
    }

    @Test
    void onlyTheTreasurerCreatesInflowsAndExpenses() throws Exception {
        for (UUID caller : List.of(ownerId, adminId, memberId)) {
            send(post("/api/groups/{g}/fund/inflows", groupId), caller, Map.of("assigneeIds", List.of(memberId), "amount", 5))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_TREASURER"));
            send(post("/api/groups/{g}/fund/expenses", groupId), caller, Map.of("amount", 5, "message", "x"))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_TREASURER"));
        }
        send(post("/api/groups/{g}/fund/inflows", groupId), strangerId, Map.of("assigneeIds", List.of(memberId), "amount", 5))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_REQUIRED"));
    }

    @Test
    void invalidAssigneesRefuseTheWholeRequestNamingThem() throws Exception {
        UUID deactivated = createUser(false);
        addMember(deactivated, ROLE_MEMBER);
        send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId,
                Map.of("assigneeIds", List.of(memberId, strangerId, deactivated, memberId), "amount", 5))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_ASSIGNEE_INVALID"));
        assertThat(groupFundTaskRepository.count()).isZero();
    }

    @Test
    void aDeadlineInThePastIsRefusedOnCreate() throws Exception {
        send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId,
                Map.of("assigneeIds", List.of(memberId), "amount", 5, "deadline", Instant.now().minus(1, ChronoUnit.DAYS).toString()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_DEADLINE_IN_PAST"));
    }

    @Test
    void anOutflowIsAssignedToTheTreasurerAndRefusedWhileTheyAreDeactivated() throws Exception {
        long id = createOutflow(memberId, 300);
        assertThat(groupFundTaskRepository.findById(id).orElseThrow().getAssigneeId()).isEqualTo(treasurerId);

        User t = userRepository.findById(treasurerId).orElseThrow();
        t.setIsActive(false);
        userRepository.save(t);
        send(post("/api/groups/{g}/fund/outflows", groupId), memberId, Map.of("amount", 300))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_INACTIVE"));
    }

    @Test
    void aDirectExpenseNeedsAMessageIsVerifiedAndLowersTheBalance() throws Exception {
        send(post("/api/groups/{g}/fund/expenses", groupId), treasurerId, Map.of("amount", 200, "message", "  "))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_MESSAGE_REQUIRED"));
        assertThat(balance()).isEqualTo(10_000L);
        send(post("/api/groups/{g}/fund/expenses", groupId), treasurerId, Map.of("amount", 200, "message", "court"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.status").value("VERIFIED"))
                .andExpect(jsonPath("$.data.direct").value(true));
        assertThat(balance()).isEqualTo(9_800L);
    }

    // -- the money rule ---------------------------------------------------------

    @Test
    void inflowDoneThenVerifiedAddsTheAmountOnce() throws Exception {
        long id = createInflow(memberId, 400);
        act(memberId, id, "done", Map.of("comment", "paid")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("DONE"));
        assertThat(balance()).isEqualTo(10_000L);
        act(treasurerId, id, "verify", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("VERIFIED"));
        assertThat(balance()).isEqualTo(10_400L);
        act(treasurerId, id, "verify", null).andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_STATE_CHANGED"));
        assertThat(balance()).isEqualTo(10_400L);
    }

    @Test
    void inflowMayBeVerifiedStraightFromOpenButAnOutflowMayNot() throws Exception {
        long in = createInflow(memberId, 100);
        act(treasurerId, in, "verify", null).andExpect(status().isOk());
        assertThat(balance()).isEqualTo(10_100L);

        long out = createOutflow(memberId, 100);
        // the author of an OutFlow is the member; verifying from OPEN is not allowed for an OutFlow with a different assignee
        act(memberId, out, "verify", null).andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_STATE_CHANGED"));
        assertThat(balance()).isEqualTo(10_100L);
    }

    @Test
    void outflowDoneThenVerifiedByItsAuthorSubtractsTheAmount() throws Exception {
        long id = createOutflow(memberId, 700);
        act(treasurerId, id, "done", null).andExpect(status().isOk());
        act(memberId, id, "verify", null).andExpect(status().isOk());
        assertThat(balance()).isEqualTo(9_300L);
    }

    private long createContribution(UUID author, long amount) throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/contributions", groupId), author, Map.of("amount", amount, "message", "cash"));
        r.andExpect(status().isCreated());
        return data(r).get("id").asLong();
    }

    @Test
    void aContributionIsMadeDoneForTheTreasurerWhoVerifiesItAndTheMoneyMoves() throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/contributions", groupId), memberId, Map.of("amount", 300, "message", "cash"));
        r.andExpect(status().isCreated()).andExpect(jsonPath("$.data.kind").value("CONTRIBUTION"))
                .andExpect(jsonPath("$.data.status").value("DONE")).andExpect(jsonPath("$.data.assigneeId").value(treasurerId.toString()));
        long id = data(r).get("id").asLong();
        assertThat(balance()).isEqualTo(10_000L);

        // only the Treasurer verifies: the member who paid cannot confirm their own payment
        act(memberId, id, "verify", null).andExpect(status().isForbidden());
        act(treasurerId, id, "verify", Map.of("comment", "got it")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("VERIFIED"));
        assertThat(balance()).isEqualTo(10_300L);
        send(get("/api/groups/{g}/fund/history", groupId), otherMemberId, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.content[0].amount").value(300));
    }

    @Test
    void aDeclinedContributionWaitsForTheMember_whoAcceptsItOrSendsItBack() throws Exception {
        long id = createContribution(memberId, 400);
        act(treasurerId, id, "decline", Map.of("comment", "not received")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("DECLINED"));
        act(treasurerId, id, "verify", null).andExpect(status().isForbidden());
        // the member sends it back (the Treasurer answers again), or accepts the decline: CANCELLED and no money
        act(memberId, id, "reject", Map.of("comment", "I did pay")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("DONE"));
        act(treasurerId, id, "decline", null).andExpect(status().isOk());
        act(memberId, id, "verify", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("CANCELLED"));
        assertThat(balance()).isEqualTo(10_000L);
    }

    @Test
    void aContributionIsEditedOrCancelledByTheMemberOnlyBeforeTheTreasurerAnswers() throws Exception {
        long id = createContribution(memberId, 400);
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), memberId, Map.of("amount", 450))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.amount").value(450));
        act(treasurerId, id, "decline", null).andExpect(status().isOk());
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), memberId, Map.of("amount", 500)).andExpect(status().isConflict());
        act(memberId, id, "cancel", null).andExpect(status().isConflict());

        long fresh = createContribution(memberId, 100);
        act(memberId, fresh, "cancel", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("CANCELLED"));
        assertThat(balance()).isEqualTo(10_000L);
    }

    @Test
    void aTreasurerChangeMovesTheContributionsWaitingForTheOldTreasurer() throws Exception {
        long id = createContribution(memberId, 250);
        send(put("/api/groups/{g}/fund/treasurer", groupId), ownerId, Map.of("treasurerId", otherMemberId)).andExpect(status().isOk());
        act(otherMemberId, id, "verify", null).andExpect(status().isOk());
        act(treasurerId, createContribution(memberId, 10), "verify", null).andExpect(status().isForbidden());
        assertThat(balance()).isEqualTo(10_250L);
    }

    @Test
    void aDeclinedTaskVerifiedMovesNoMoneyAndIsShownAsNotCounted() throws Exception {
        long id = createOutflow(memberId, 700);
        act(treasurerId, id, "decline", Map.of("comment", "no budget")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("DECLINED"));
        act(memberId, id, "verify", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"))
                .andExpect(jsonPath("$.data.authorAction").value("ACCEPTED"));
        assertThat(balance()).isEqualTo(10_000L);
        // accepted declines are CANCELLED, so they never reach the history
        send(get("/api/groups/{g}/fund/history", groupId), otherMemberId, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.content").isEmpty());
    }

    @Test
    void aTreasurersOwnTaskMarkedDoneIsDoneAndVerifiedAtOnce() throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId, Map.of("assigneeIds", List.of(treasurerId), "amount", 400));
        long id = data(r).get(0).get("id").asLong();

        act(treasurerId, id, "done", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("VERIFIED"))
                .andExpect(jsonPath("$.data.actions").isEmpty());
        assertThat(balance()).isEqualTo(10_400L);

        // a self task is only listed as the assignee's, not again as the author's
        send(get("/api/groups/{g}/fund/tasks?as=author&status=VERIFIED", groupId), treasurerId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content").isEmpty());
        send(get("/api/groups/{g}/fund/tasks?as=assignee&status=VERIFIED", groupId), treasurerId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].id").value(id));

        // a self OutFlow too: the money leaves at once; declining a self task is accepting the decline: CANCELLED, no money
        long out = createOutflow(treasurerId, 100);
        act(treasurerId, out, "done", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("VERIFIED"));
        assertThat(balance()).isEqualTo(10_300L);
        long declined = createOutflow(treasurerId, 50);
        act(treasurerId, declined, "decline", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("CANCELLED"));
        assertThat(balance()).isEqualTo(10_300L);
    }

    @Test
    void aTreasurersOwnTaskIsVerifiedByHandFromOpen() throws Exception {
        ResultActions r = send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId, Map.of("assigneeIds", List.of(treasurerId), "amount", 250));
        long id = data(r).get(0).get("id").asLong();
        assertThat(data(r).get(0).get("actions").toString()).contains("VERIFY").doesNotContain("REMIND");
        act(treasurerId, id, "verify", Map.of("comment", "brought balls")).andExpect(status().isOk());
        assertThat(balance()).isEqualTo(10_250L);
    }

    @Test
    void balanceEqualsOpeningPlusCountedEntriesAfterAMixedSequence() throws Exception {
        long a = createInflow(memberId, 1_000);
        long b = createInflow(otherMemberId, 2_000);
        long c = createOutflow(memberId, 500);
        long d = createOutflow(otherMemberId, 300);
        act(memberId, a, "done", null);
        act(treasurerId, a, "verify", null);                  // +1000
        act(treasurerId, b, "verify", null);                  // +2000 from OPEN
        act(treasurerId, c, "decline", null);
        act(memberId, c, "verify", null);                     // acknowledged, 0
        act(treasurerId, d, "done", null);
        act(otherMemberId, d, "reject", Map.of("comment", "not received")).andExpect(status().isOk());
        act(treasurerId, d, "done", null);
        act(otherMemberId, d, "verify", null);                // -300
        send(post("/api/groups/{g}/fund/expenses", groupId), treasurerId, Map.of("amount", 100, "message", "x")); // -100

        long expected = 10_000 + 1_000 + 2_000 - 300 - 100;
        assertThat(balance()).isEqualTo(expected);
        // the same figure rebuilt from the history: counted entries only
        JsonNode history = data(send(get("/api/groups/{g}/fund/history?size=50", groupId), memberId, null)).get("content");
        long rebuilt = 10_000;
        for (JsonNode e : history) {
            if (e.get("counted").asBoolean()) {
                rebuilt += ("IN".equals(e.get("kind").asText()) ? 1 : -1) * e.get("amount").asLong();
            }
        }
        assertThat(rebuilt).isEqualTo(expected);
    }

    // -- who may do what, visibility ---------------------------------------------

    @Test
    void thePartyRulesHold() throws Exception {
        long id = createInflow(memberId, 100);
        act(treasurerId, id, "done", null).andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_ACTION_FORBIDDEN"));
        act(memberId, id, "verify", null).andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_ACTION_FORBIDDEN"));
        act(memberId, id, "cancel", null).andExpect(status().isForbidden());
        act(memberId, id, "reject", null).andExpect(status().isForbidden());
        act(memberId, id, "decline", null).andExpect(status().isOk());
        act(memberId, id, "done", null).andExpect(status().isConflict());
    }

    @Test
    void anOwnerOrAdminWhoIsNeitherPartyCannotSeeOrActOnTheTask() throws Exception {
        long id = createInflow(memberId, 100);
        for (UUID caller : List.of(ownerId, adminId, otherMemberId)) {
            act(caller, id, "verify", null).andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_FORBIDDEN"));
            send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), caller, Map.of("amount", 1))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_FORBIDDEN"));
            send(get("/api/groups/{g}/fund/tasks?as=assignee", groupId), caller, null)
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.content.length()").value(0));
            send(get("/api/groups/{g}/fund/tasks?as=author", groupId), caller, null)
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.content.length()").value(0));
        }
        send(get("/api/groups/{g}/fund/tasks?as=assignee", groupId), memberId, null)
                .andExpect(jsonPath("$.data.content.length()").value(1)).andExpect(jsonPath("$.data.content[0].authorName").value("Fund Person"));
    }

    @Test
    void aTaskOfAnotherGroupIsNotFoundThroughThisOne() throws Exception {
        long id = createInflow(memberId, 100);
        Long other = groupRepository.save(Group.builder().countryId(1L).regionId(1L).groupName("Other " + UUID.randomUUID())
                .createdBy(ownerId).isActive(true).build()).getId();
        send(post("/api/groups/{g}/fund/tasks/{t}/done", other, id), memberId, null)
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_NOT_FOUND"));
    }

    @Test
    void aDisabledFundRefusesEveryReadAndWrite() throws Exception {
        long id = createInflow(memberId, 100);
        GroupFund fund = groupFundRepository.findByGroupId(groupId).orElseThrow();
        fund.setEnabled(false);
        groupFundRepository.save(fund);

        act(memberId, id, "done", null).andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_ENABLED"));
        send(get("/api/groups/{g}/fund/tasks", groupId), memberId, null).andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_ENABLED"));
        send(get("/api/groups/{g}/fund/history", groupId), memberId, null).andExpect(status().isNotFound());
        send(post("/api/groups/{g}/fund/outflows", groupId), memberId, Map.of("amount", 5)).andExpect(status().isNotFound());
        send(post("/api/groups/{g}/fund/expenses", groupId), treasurerId, Map.of("amount", 5, "message", "x")).andExpect(status().isNotFound());
        assertThat(balance()).isEqualTo(10_000L);
    }

    @Test
    void aNonMemberIsRefusedAndAnInactiveGroupIsNotFound() throws Exception {
        send(get("/api/groups/{g}/fund/tasks", groupId), strangerId, null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_REQUIRED"));
        send(get("/api/groups/{g}/fund/history", groupId), strangerId, null).andExpect(status().isForbidden());
        Group g = groupRepository.findById(groupId).orElseThrow();
        g.setIsActive(false);
        groupRepository.save(g);
        send(get("/api/groups/{g}/fund/history", groupId), strangerId, null).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("GROUP_NOT_FOUND"));
    }

    // -- reject, cancel, edit, remind ---------------------------------------------

    @Test
    void rejectSendsItBackToOpenKeepingTheAssigneesLastAction() throws Exception {
        long id = createInflow(memberId, 100);
        act(memberId, id, "done", Map.of("comment", "paid cash")).andExpect(status().isOk());
        act(treasurerId, id, "reject", Map.of("comment", "not received")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("OPEN")).andExpect(jsonPath("$.data.authorAction").value("REJECTED"))
                .andExpect(jsonPath("$.data.assigneeAction").value("DONE")).andExpect(jsonPath("$.data.assigneeComment").value("paid cash"));
    }

    @Test
    void cancelIsFinalAndMovesNoMoney() throws Exception {
        long id = createInflow(memberId, 100);
        act(memberId, id, "done", null);
        // owner, 2026-12-11: once the assignee has answered, the author can no longer cancel (the member would lose the money)
        act(treasurerId, id, "cancel", Map.of("comment", "mistake")).andExpect(status().isConflict());
        act(treasurerId, id, "reject", null).andExpect(status().isOk());
        act(treasurerId, id, "cancel", null).andExpect(status().isConflict());

        long fresh = createInflow(memberId, 100);
        act(treasurerId, fresh, "cancel", Map.of("comment", "mistake")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("CANCELLED"));
        act(treasurerId, fresh, "verify", null).andExpect(status().isConflict());
        assertThat(balance()).isEqualTo(10_000L);
    }

    @Test
    void theAmountAndTheMessageChangeOnlyWhileTheTaskIsOpen_theDeadlineAlsoLater_andNothingResetsTheTask() throws Exception {
        long id = createInflow(memberId, 100);
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), treasurerId, Map.of("amount", 150, "message", "new text"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("OPEN"))
                .andExpect(jsonPath("$.data.amount").value(150)).andExpect(jsonPath("$.data.message").value("new text"));

        act(memberId, id, "done", Map.of("comment", "paid")).andExpect(status().isOk());
        // DONE: the amount and the message are what the assignee answered to, so they are frozen (owner, 2026-12-11)
        for (Map<String, Object> body : List.<Map<String, Object>>of(Map.of("amount", 999), Map.of("message", "other"), Map.of("amount", 999, "message", "other"))) {
            send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), treasurerId, body)
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_EDIT_NOT_ALLOWED"));
        }
        // the deadline still moves, and the task keeps its status and the assignee's answer
        Instant later = Instant.now().plus(40, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), treasurerId, Map.of("deadline", later.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("DONE"))
                .andExpect(jsonPath("$.data.amount").value(150)).andExpect(jsonPath("$.data.assigneeAction").value("DONE"))
                .andExpect(jsonPath("$.data.assigneeComment").value("paid"));
        GroupFundTask stored = groupFundTaskRepository.findById(id).orElseThrow();
        assertThat(stored.getDeadline()).isEqualTo(later);

        // a declined task is frozen the same way
        long declined = createInflow(otherMemberId, 70);
        act(otherMemberId, declined, "decline", null).andExpect(status().isOk());
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, declined), treasurerId, Map.of("amount", 1))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TASK_EDIT_NOT_ALLOWED"));

        // the assignee cannot edit; the verify moves the amount the assignee answered to; a final task cannot be edited
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), memberId, Map.of("amount", 1)).andExpect(status().isForbidden());
        act(treasurerId, id, "verify", null).andExpect(status().isOk());
        assertThat(balance()).isEqualTo(10_150L);
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), treasurerId, Map.of("amount", 1)).andExpect(status().isConflict());
    }

    @Test
    void anEditDeadlineInThePastIsRefused() throws Exception {
        long id = createInflow(memberId, 100);
        send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), treasurerId, Map.of("deadline", Instant.now().minus(2, ChronoUnit.DAYS).toString()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_DEADLINE_IN_PAST"));
    }

    @Test
    void remindFollowsTheStatusAndParty() throws Exception {
        long id = createInflow(memberId, 100);
        act(treasurerId, id, "remind", null).andExpect(status().isOk());                       // author reminds while OPEN
        act(memberId, id, "remind", null).andExpect(status().isForbidden());                   // assignee cannot while OPEN
        act(memberId, id, "done", null);
        act(memberId, id, "remind", null).andExpect(status().isOk());                          // assignee reminds while DONE
        act(treasurerId, id, "remind", null).andExpect(status().isForbidden());
        act(treasurerId, id, "verify", null);
        act(treasurerId, id, "remind", null).andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_REMIND_NOT_ALLOWED"));

        ResultActions self = send(post("/api/groups/{g}/fund/inflows", groupId), treasurerId, Map.of("assigneeIds", List.of(treasurerId), "amount", 5));
        long selfId = data(self).get(0).get("id").asLong();
        act(treasurerId, selfId, "remind", null).andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_REMIND_NOT_ALLOWED"));
    }

    @Test
    void theListFiltersByStatusAndPages() throws Exception {
        for (int i = 0; i < 3; i++) {
            createInflow(memberId, 10 + i);
        }
        long done = createInflow(memberId, 99);
        act(memberId, done, "done", null);
        act(treasurerId, done, "verify", null);
        send(get("/api/groups/{g}/fund/tasks?as=assignee", groupId), memberId, null).andExpect(jsonPath("$.data.totalElements").value(3));
        send(get("/api/groups/{g}/fund/tasks?as=assignee&status=VERIFIED", groupId), memberId, null).andExpect(jsonPath("$.data.totalElements").value(1));
        send(get("/api/groups/{g}/fund/tasks?as=assignee&size=2", groupId), memberId, null).andExpect(jsonPath("$.data.content.length()").value(2));
        send(get("/api/groups/{g}/fund/tasks?as=bogus", groupId), memberId, null).andExpect(status().isBadRequest());
    }

    // -- two at once -------------------------------------------------------------

    @Test
    void twoVerifiesAtOnceCountTheTaskOnce() throws Exception {
        for (int round = 0; round < 15; round++) {
            long before = balance();
            long id = createInflow(memberId, 100);
            List<Integer> codes = runTogether(
                    () -> act(treasurerId, id, "verify", null).andReturn().getResponse().getStatus(),
                    () -> act(treasurerId, id, "verify", null).andReturn().getResponse().getStatus());
            assertThat(codes).containsExactlyInAnyOrder(200, 409);
            assertThat(balance()).isEqualTo(before + 100);
        }
    }

    @Test
    void verifyAndCancelAtOnceLeaveExactlyOneOutcome() throws Exception {
        for (int round = 0; round < 15; round++) {
            long before = balance();
            long id = createInflow(memberId, 100);
            act(memberId, id, "done", null);
            List<Integer> codes = runTogether(
                    () -> act(treasurerId, id, "verify", null).andReturn().getResponse().getStatus(),
                    () -> act(treasurerId, id, "cancel", null).andReturn().getResponse().getStatus());
            assertThat(codes).containsExactlyInAnyOrder(200, 409);
            GroupFundTaskStatus end = groupFundTaskRepository.findById(id).orElseThrow().getStatus();
            assertThat(balance()).isEqualTo(end == GroupFundTaskStatus.VERIFIED ? before + 100 : before);
        }
    }

    @Test
    void anAmountEditAndAVerifyAtOnceNeverMoveTheBalanceByAStaleAmount() throws Exception {
        for (int round = 0; round < 15; round++) {
            long before = balance();
            long id = createInflow(memberId, 100);
            act(memberId, id, "done", null);
            runTogether(
                    () -> act(treasurerId, id, "verify", null).andReturn().getResponse().getStatus(),
                    () -> send(put("/api/groups/{g}/fund/tasks/{t}", groupId, id), treasurerId, Map.of("amount", 777)).andReturn().getResponse().getStatus());
            GroupFundTask end = groupFundTaskRepository.findById(id).orElseThrow();
            if (end.getStatus() == GroupFundTaskStatus.VERIFIED) {
                assertThat(balance()).isEqualTo(before + end.getAmount());
            } else {
                assertThat(balance()).isEqualTo(before);
            }
        }
    }

    private List<Integer> runTogether(java.util.concurrent.Callable<Integer> a, java.util.concurrent.Callable<Integer> b) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CyclicBarrier barrier = new CyclicBarrier(2);
            List<Future<Integer>> futures = new ArrayList<>();
            for (java.util.concurrent.Callable<Integer> c : List.of(a, b)) {
                futures.add(pool.submit(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    return c.call();
                }));
            }
            List<Integer> out = new ArrayList<>();
            for (Future<Integer> f : futures) {
                out.add(f.get(30, TimeUnit.SECONDS));
            }
            return out;
        } finally {
            pool.shutdownNow();
        }
    }
}
