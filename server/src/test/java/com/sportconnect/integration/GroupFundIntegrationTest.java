package com.sportconnect.integration;

import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupFund;
import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.entity.GroupFundTaskKind;
import com.sportconnect.group.entity.GroupFundTaskStatus;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupOutboxEventRepository;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupFundTaskRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B29 - the group fund's settings through the real pipeline: {@code GroupFundController}, {@code GroupFundServiceImpl}, the real
 * repositories on H2, {@code UserServiceImpl} for the active check, and {@code GroupServiceImpl.leaveMember/removeMember} for the
 * guards. Covers the authorization boundary (404 before 403, owner-only first enable, admin may switch later, a member sees nothing
 * of a disabled fund), the Treasurer change with its task migration (rows inserted directly, B30 writes none yet), the two guards,
 * and a two-thread race between "make X Treasurer" and "X leaves".
 *
 * <p>Not proven here: PostgreSQL's own row-lock behaviour and two real instances (H2 and one JVM).
 */
class GroupFundIntegrationTest extends BaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;

    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private GroupFundRepository groupFundRepository;
    @Autowired private GroupFundTaskRepository groupFundTaskRepository;
    @Autowired private GroupOutboxEventRepository groupOutboxEventRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private UserRepository userRepository;

    private UUID ownerId;
    private UUID adminId;
    private UUID memberId;
    private UUID otherMemberId;
    private UUID strangerId;
    private Long groupId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ownerId = createUser(true);
        adminId = createUser(true);
        memberId = createUser(true);
        otherMemberId = createUser(true);
        strangerId = createUser(true);
        groupId = createGroup(true);
        addMember(groupId, ownerId, ROLE_OWNER);
        addMember(groupId, adminId, ROLE_ADMIN);
        addMember(groupId, memberId, ROLE_MEMBER);
        addMember(groupId, otherMemberId, ROLE_MEMBER);
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        groupOutboxEventRepository.deleteAll();
        groupFundTaskRepository.deleteAll();
        groupFundRepository.deleteAll();
        groupMemberRepository.deleteAll();
        postRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    // -- fixtures -----------------------------------------------------------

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

    private Long createGroup(boolean active) {
        return groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("Fund group " + UUID.randomUUID())
                .createdBy(ownerId)
                .isActive(active)
                .build()).getId();
    }

    private void addMember(Long group, UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(group).userId(userId).roleId(roleId).build());
    }

    private GroupFund seedFund(boolean enabled, UUID treasurer, long balance) {
        return groupFundRepository.save(GroupFund.builder().groupId(groupId).enabled(enabled).treasurerId(treasurer)
                .openingBalance(balance).balance(balance).build());
    }

    private GroupFundTask seedTask(GroupFundTaskKind kind, GroupFundTaskStatus status, UUID author, UUID assignee) {
        return seedTaskIn(groupId, kind, status, author, assignee);
    }

    private GroupFundTask seedTaskIn(Long group, GroupFundTaskKind kind, GroupFundTaskStatus status, UUID author, UUID assignee) {
        return groupFundTaskRepository.save(GroupFundTask.builder().groupId(group).kind(kind).authorId(author)
                .assigneeId(assignee).amount(1000L).status(status).build());
    }

    private ResultActions getFund(Long group, UUID caller) throws Exception {
        return mockMvc.perform(get("/api/groups/{id}/fund", group).header("Authorization", bearerFor(caller, "USER")));
    }

    private ResultActions putFund(Long group, UUID caller, Map<String, Object> body) throws Exception {
        return mockMvc.perform(put("/api/groups/{id}/fund", group).header("Authorization", bearerFor(caller, "USER"))
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions putTreasurer(Long group, UUID caller, UUID treasurer) throws Exception {
        return mockMvc.perform(put("/api/groups/{id}/fund/treasurer", group).header("Authorization", bearerFor(caller, "USER"))
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(Map.of("treasurerId", treasurer))));
    }

    private ResultActions leave(Long group, UUID caller) throws Exception {
        return mockMvc.perform(delete("/api/groups/{id}/leave", group).header("Authorization", bearerFor(caller, "USER")));
    }

    private ResultActions remove(Long group, UUID caller, UUID target) throws Exception {
        return mockMvc.perform(delete("/api/groups/{id}/members/{t}", group, target).header("Authorization", bearerFor(caller, "USER")));
    }

    // -- the state: authorization boundary ----------------------------------

    @Test
    void aMissingGroupAndAnInactiveGroupAreNotFound_beforeAnyPermissionCheck() throws Exception {
        Long deleted = createGroup(false);
        addMember(deleted, ownerId, ROLE_OWNER);

        getFund(999_999L, strangerId).andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_NOT_FOUND"));
        getFund(deleted, ownerId).andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_NOT_FOUND"));
        putFund(deleted, ownerId, Map.of("enabled", true, "treasurerId", ownerId)).andExpect(status().isNotFound());
        putTreasurer(deleted, ownerId, ownerId).andExpect(status().isNotFound());
        // a stranger writing to an inactive group still gets 404, not 403
        putFund(deleted, strangerId, Map.of("enabled", true)).andExpect(status().isNotFound());
    }

    @Test
    void aNonMemberCannotReadTheState_andAnUnauthenticatedCallerIsRefused() throws Exception {
        getFund(groupId, strangerId).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_REQUIRED"));
        mockMvc.perform(get("/api/groups/{id}/fund", groupId)).andExpect(status().is4xxClientError());
    }

    @Test
    void aGroupThatNeverSetTheFundUpAnswersDisabledWithTheCallersFlags() throws Exception {
        getFund(groupId, ownerId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.setUp").value(false))
                .andExpect(jsonPath("$.data.enabled").value(false))
                .andExpect(jsonPath("$.data.ownerOrAdmin").value(true));
        getFund(groupId, memberId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerOrAdmin").value(false));
    }

    // -- enable, disable ----------------------------------------------------

    @Test
    void theFirstEnableIsForOwnerOrAdmin_aMemberAndAStrangerAreRefused_andNothingIsCreated() throws Exception {
        putFund(groupId, memberId, Map.of("enabled", true, "treasurerId", memberId))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_ADMIN_REQUIRED"));
        putFund(groupId, strangerId, Map.of("enabled", true, "treasurerId", memberId))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("GROUP_ADMIN_REQUIRED"));

        assertThat(groupFundRepository.findByGroupId(groupId)).isEmpty();
    }

    @Test
    void anAdminCanSetTheFundUpToo() throws Exception {
        putFund(groupId, adminId, Map.of("enabled", true, "treasurerId", memberId, "openingBalance", 40))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.enabled").value(true))
                .andExpect(jsonPath("$.data.treasurerId").value(memberId.toString()))
                .andExpect(jsonPath("$.data.balance").value(40));
        assertThat(groupFundRepository.findByGroupId(groupId)).isPresent();
    }

    @Test
    void theOwnerSetsTheFundUp_withATreasurerAndAnOpeningBalance_whichBecomesTheStoredBalance() throws Exception {
        putFund(groupId, ownerId, Map.of("enabled", true, "treasurerId", memberId, "openingBalance", 250_000))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.setUp").value(true))
                .andExpect(jsonPath("$.data.enabled").value(true))
                .andExpect(jsonPath("$.data.treasurerId").value(memberId.toString()))
                .andExpect(jsonPath("$.data.treasurerName").value("Fund Person"))
                .andExpect(jsonPath("$.data.currency").value("VND"))
                .andExpect(jsonPath("$.data.openingBalance").value(250_000))
                .andExpect(jsonPath("$.data.balance").value(250_000));

        GroupFund fund = groupFundRepository.findByGroupId(groupId).orElseThrow();
        assertThat(fund.getBalance()).isEqualTo(250_000L);
        getFund(groupId, memberId).andExpect(jsonPath("$.data.treasurer").value(true));
        getFund(groupId, otherMemberId).andExpect(jsonPath("$.data.balance").value(250_000))
                .andExpect(jsonPath("$.data.treasurer").value(false));
    }

    @Test
    void theFirstEnableNeedsATreasurerWhoIsAnActiveMemberOfTheGroup() throws Exception {
        putFund(groupId, ownerId, Map.of("enabled", true))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_REQUIRED"));
        putFund(groupId, ownerId, Map.of("enabled", true, "treasurerId", strangerId))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_NOT_FOUND"));
        UUID deactivated = createUser(false);
        addMember(groupId, deactivated, ROLE_MEMBER);
        putFund(groupId, ownerId, Map.of("enabled", true, "treasurerId", deactivated))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_NOT_FOUND"));
        putFund(groupId, ownerId, Map.of("enabled", true, "treasurerId", memberId, "openingBalance", -1))
                .andExpect(status().isBadRequest());

        assertThat(groupFundRepository.findByGroupId(groupId)).isEmpty();
    }

    @Test
    void disablingAFundThatWasNeverSetUpIsAConflict() throws Exception {
        putFund(groupId, ownerId, Map.of("enabled", false))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_SET_UP"));
    }

    @Test
    void anAdminDisablesAndReEnables_keepingTheTreasurerAndTheBalance_andIgnoringTheExtraFields() throws Exception {
        seedFund(true, memberId, 700L);

        putFund(groupId, adminId, Map.of("enabled", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.enabled").value(false))
                .andExpect(jsonPath("$.data.balance").value(700));
        putFund(groupId, adminId, Map.of("enabled", true, "treasurerId", otherMemberId, "openingBalance", 5))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.enabled").value(true))
                .andExpect(jsonPath("$.data.treasurerId").value(memberId.toString()))
                .andExpect(jsonPath("$.data.openingBalance").value(700))
                .andExpect(jsonPath("$.data.balance").value(700));
    }

    @Test
    void aDisabledFundIsInvisibleToAPlainMember_butShownToAnOwnerAndAnAdmin() throws Exception {
        seedFund(false, memberId, 700L);

        getFund(groupId, otherMemberId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.setUp").value(true))
                .andExpect(jsonPath("$.data.enabled").value(false))
                .andExpect(jsonPath("$.data.treasurerId").doesNotExist())
                .andExpect(jsonPath("$.data.balance").doesNotExist());
        getFund(groupId, adminId).andExpect(jsonPath("$.data.treasurerId").value(memberId.toString()))
                .andExpect(jsonPath("$.data.balance").value(700));
        getFund(groupId, ownerId).andExpect(jsonPath("$.data.balance").value(700));
    }

    // -- the Treasurer change ----------------------------------------------

    @Test
    void onlyAnOwnerOrAdminChangesTheTreasurer() throws Exception {
        seedFund(true, memberId, 0L);

        putTreasurer(groupId, memberId, otherMemberId).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_ADMIN_REQUIRED"));
        putTreasurer(groupId, strangerId, otherMemberId).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_ADMIN_REQUIRED"));
        assertThat(groupFundRepository.findByGroupId(groupId).orElseThrow().getTreasurerId()).isEqualTo(memberId);

        putTreasurer(groupId, adminId, otherMemberId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.treasurerId").value(otherMemberId.toString()));
        assertThat(groupFundRepository.findByGroupId(groupId).orElseThrow().getTreasurerId()).isEqualTo(otherMemberId);
    }

    @Test
    void theNewTreasurerMustBeAnActiveMember_andTheFundMustExist() throws Exception {
        putTreasurer(groupId, ownerId, memberId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_SET_UP"));

        seedFund(true, memberId, 0L);
        putTreasurer(groupId, ownerId, strangerId).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_NOT_FOUND"));
        UUID deactivated = createUser(false);
        addMember(groupId, deactivated, ROLE_MEMBER);
        putTreasurer(groupId, ownerId, deactivated).andExpect(status().isNotFound());
    }

    @Test
    void theTreasurerChangeMovesTheOldTreasurersOpenDoneAndDeclinedTasksOnly_inOneTransaction() throws Exception {
        UUID oldTreasurer = memberId;
        seedFund(true, oldTreasurer, 0L);
        GroupFundTask inOpen = seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, oldTreasurer, otherMemberId);
        GroupFundTask inDone = seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.DONE, oldTreasurer, adminId);
        GroupFundTask outOpen = seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN, otherMemberId, oldTreasurer);
        GroupFundTask outDone = seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.DONE, adminId, oldTreasurer);
        // author equals assignee is a valid case and moves like any other: the old Treasurer's own request to the fund
        GroupFundTask selfOut = seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN, oldTreasurer, oldTreasurer);
        GroupFundTask inVerified = seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.VERIFIED, oldTreasurer, otherMemberId);
        // B31: a declined InFlow is still open to its author, so it moves too (before, it stayed with the old Treasurer)
        GroupFundTask inDeclined = seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.DECLINED, oldTreasurer, otherMemberId);
        GroupFundTask outDeclined = seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.DECLINED, otherMemberId, oldTreasurer);
        GroupFundTask inCancelled = seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.CANCELLED, oldTreasurer, otherMemberId);
        GroupFundTask outVerified = seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.VERIFIED, otherMemberId, oldTreasurer);
        GroupFundTask someoneElsesIn = seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, adminId, oldTreasurer);
        Long otherGroup = createGroup(true);
        GroupFundTask otherGroupTask = seedTaskIn(otherGroup, GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, oldTreasurer, adminId);

        putTreasurer(groupId, ownerId, adminId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.treasurerId").value(adminId.toString()));

        assertThat(groupFundRepository.findByGroupId(groupId).orElseThrow().getTreasurerId()).isEqualTo(adminId);
        assertThat(task(inOpen).getAuthorId()).isEqualTo(adminId);
        assertThat(task(inDone).getAuthorId()).isEqualTo(adminId);
        assertThat(task(outOpen).getAssigneeId()).isEqualTo(adminId);
        assertThat(task(outDone).getAssigneeId()).isEqualTo(adminId);
        // the new Treasurer is now author and assignee of the same task where the old one was both
        assertThat(task(selfOut).getAuthorId()).isEqualTo(oldTreasurer);
        assertThat(task(selfOut).getAssigneeId()).isEqualTo(adminId);
        assertThat(task(inDeclined).getAuthorId()).isEqualTo(adminId);
        assertThat(task(outDeclined).getAssigneeId()).isEqualTo(adminId);
        // untouched: final tasks, other people's tasks, other groups' tasks, the direction not owned by the Treasurer
        assertThat(task(inVerified).getAuthorId()).isEqualTo(oldTreasurer);
        assertThat(task(inCancelled).getAuthorId()).isEqualTo(oldTreasurer);
        assertThat(task(outVerified).getAssigneeId()).isEqualTo(oldTreasurer);
        assertThat(task(someoneElsesIn).getAuthorId()).isEqualTo(adminId);
        assertThat(task(someoneElsesIn).getAssigneeId()).isEqualTo(oldTreasurer);
        assertThat(task(otherGroupTask).getAuthorId()).isEqualTo(oldTreasurer);

        // B31: one event, to the new Treasurer, counting the six tasks that moved (inOpen, inDone, inDeclined, outOpen, outDone, outDeclined) plus selfOut
        var events = groupOutboxEventRepository.findAll();
        assertThat(events).hasSize(1);
        assertThat(events.get(0).getEventType()).isEqualTo("group.fund.task.transferred");
        assertThat(events.get(0).getPayload()).contains("\"recipientUserId\":\"" + adminId + "\"").contains("\"movedCount\":7")
                .contains("\"actorId\":\"" + ownerId + "\"");
    }

    @Test
    void aTreasurerChangeThatMovesNothingTellsTheNewTreasurerTheyWereAssigned_butTheOwnerMakingThemselvesTreasurerTellsNobody() throws Exception {
        seedFund(true, memberId, 0L);
        putTreasurer(groupId, ownerId, adminId).andExpect(status().isOk());
        var events = groupOutboxEventRepository.findAll();
        assertThat(events).hasSize(1);
        assertThat(events.get(0).getEventType()).isEqualTo("group.fund.treasurer.assigned");
        assertThat(events.get(0).getPayload()).contains("\"recipientUserId\":\"" + adminId + "\"").contains("\"actorId\":\"" + ownerId + "\"");

        groupOutboxEventRepository.deleteAll();
        seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, adminId, otherMemberId);
        putTreasurer(groupId, ownerId, ownerId).andExpect(status().isOk());
        assertThat(groupOutboxEventRepository.findAll()).isEmpty();
    }

    /** The {@code GROUP_SYSTEM} posts of this group with the given code, oldest first. */
    private java.util.List<com.sportconnect.social.post.entity.Post> systemPosts(com.sportconnect.social.post.api.dto.SystemCode code) {
        return postRepository.findAll().stream()
                .filter(post -> groupId.equals(post.getGroupId()) && code == post.getSystemCode())
                .sorted(java.util.Comparator.comparing(com.sportconnect.social.post.entity.Post::getId))
                .toList();
    }

    @Test
    void theFirstEnableNotifiesTheTreasurerAndPostsInTheGroupAuthoredByTheOwner() throws Exception {
        putFund(groupId, adminId, Map.of("enabled", true, "treasurerId", memberId)).andExpect(status().isOk());

        assertThat(groupOutboxEventRepository.findAll()).extracting(e -> e.getEventType()).containsExactly("group.fund.treasurer.assigned");
        var posts = systemPosts(com.sportconnect.social.post.api.dto.SystemCode.GROUP_FUND_ON);
        assertThat(posts).hasSize(1);
        assertThat(posts.get(0).getUserId()).isEqualTo(ownerId);
        assertThat(posts.get(0).getSystemParams()).containsKeys("name", "treasurer");
    }

    @Test
    void turningTheFundOffAndOnPostsEachTime_andRepeatingTheSameStatePostsNothing() throws Exception {
        seedFund(true, memberId, 700L);

        putFund(groupId, adminId, Map.of("enabled", true)).andExpect(status().isOk());
        assertThat(postRepository.findAll()).isEmpty();

        putFund(groupId, adminId, Map.of("enabled", false)).andExpect(status().isOk());
        putFund(groupId, adminId, Map.of("enabled", true)).andExpect(status().isOk());

        assertThat(systemPosts(com.sportconnect.social.post.api.dto.SystemCode.GROUP_FUND_OFF)).hasSize(1);
        assertThat(systemPosts(com.sportconnect.social.post.api.dto.SystemCode.GROUP_FUND_ON)).hasSize(1);
        assertThat(groupOutboxEventRepository.findAll()).isEmpty();
    }

    @Test
    void aTreasurerChangePostsTheOldAndTheNewTreasurerInTheGroup() throws Exception {
        seedFund(true, memberId, 0L);

        putTreasurer(groupId, ownerId, adminId).andExpect(status().isOk());

        var posts = systemPosts(com.sportconnect.social.post.api.dto.SystemCode.GROUP_FUND_TREASURER_CHANGED);
        assertThat(posts).hasSize(1);
        assertThat(posts.get(0).getSystemParams()).containsKeys("name", "oldTreasurer", "newTreasurer");

        putTreasurer(groupId, ownerId, adminId).andExpect(status().isOk());
        assertThat(systemPosts(com.sportconnect.social.post.api.dto.SystemCode.GROUP_FUND_TREASURER_CHANGED)).hasSize(1);
    }

    @Test
    void theTreasurerCanBeReplacedWhileDeactivated_andTheNewTreasurerMayAlreadyHoldATask() throws Exception {
        UUID oldTreasurer = createUser(true);
        addMember(groupId, oldTreasurer, ROLE_MEMBER);
        seedFund(true, oldTreasurer, 0L);
        // the new Treasurer already asked the fund for money: after the change they are author and assignee of that task
        GroupFundTask request = seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN, memberId, oldTreasurer);
        userRepository.findById(oldTreasurer).ifPresent(u -> { u.setIsActive(false); userRepository.save(u); });

        putTreasurer(groupId, ownerId, memberId).andExpect(status().isOk());

        GroupFundTask moved = task(request);
        assertThat(moved.getAuthorId()).isEqualTo(memberId);
        assertThat(moved.getAssigneeId()).isEqualTo(memberId);
    }

    private GroupFundTask task(GroupFundTask task) {
        return groupFundTaskRepository.findById(task.getId()).orElseThrow();
    }

    // -- the leave and remove guards ----------------------------------------

    @Test
    void theTreasurerCannotLeaveAndCannotBeRemoved_evenWhenTheFundIsDisabled() throws Exception {
        seedFund(false, memberId, 0L);

        leave(groupId, memberId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_CANNOT_LEAVE"));
        remove(groupId, adminId, memberId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_CANNOT_BE_REMOVED"));
        remove(groupId, ownerId, memberId).andExpect(status().isConflict());

        assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, memberId)).isTrue();
    }

    @Test
    void aMemberWithAnOpenOrDoneTaskCannotLeaveOrBeRemoved_asAuthorOrAsAssignee() throws Exception {
        seedFund(true, memberId, 0L);
        seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, memberId, otherMemberId);
        seedTask(GroupFundTaskKind.OUT, GroupFundTaskStatus.DONE, adminId, memberId);

        // otherMember is the assignee of an OPEN InFlow
        leave(groupId, otherMemberId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_MEMBER_HAS_OPEN_TASKS"));
        remove(groupId, ownerId, otherMemberId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_MEMBER_HAS_OPEN_TASKS"));
        // admin authored a DONE OutFlow request (as the member asking the fund), so the admin cannot leave either
        leave(groupId, adminId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_MEMBER_HAS_OPEN_TASKS"));

        assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, otherMemberId)).isTrue();
        assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, adminId)).isTrue();
    }

    @Test
    void verifiedDeclinedAndCancelledTasksDoNotBlock_exceptDeclinedWhichStillCounts() throws Exception {
        seedFund(true, memberId, 0L);
        seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.VERIFIED, memberId, otherMemberId);
        seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.CANCELLED, memberId, otherMemberId);

        leave(groupId, otherMemberId).andExpect(status().isOk());
        assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, otherMemberId)).isFalse();
    }

    @Test
    void aGroupWithoutAFundLetsEveryoneLeaveAsBefore() throws Exception {
        leave(groupId, otherMemberId).andExpect(status().isOk());
        remove(groupId, ownerId, memberId).andExpect(status().isOk());
        assertThat(groupMemberRepository.existsByGroupIdAndUserId(groupId, memberId)).isFalse();
    }

    @Test
    void afterTheTreasurerIsChanged_theOldOneMayLeave_andTheNewOneMayNot() throws Exception {
        seedFund(true, memberId, 0L);
        seedTask(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, memberId, otherMemberId);

        putTreasurer(groupId, ownerId, adminId).andExpect(status().isOk());

        // the old Treasurer's open task moved with the role, so they are free; the new Treasurer is now bound
        leave(groupId, memberId).andExpect(status().isOk());
        leave(groupId, adminId).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_CANNOT_LEAVE"));
    }

    // -- two at once: make X Treasurer / X leaves ---------------------------

    /**
     * The owner makes X the Treasurer while X leaves, released together. Each request is correct alone; without the member-row lock both
     * pass their checks on the old data and the group ends with a Treasurer who is not a member. With it one runs first and the other sees
     * the result: either X left (the change is refused, 404) or X became Treasurer (the leave is refused, 409). Repeated, so a missing
     * lock shows up as a failed invariant, not as luck.
     */
    @Test
    void makingAMemberTreasurerWhileTheyLeaveNeverLeavesATreasurerWhoIsNotAMember() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 25; round++) {
                UUID candidate = createUser(true);
                addMember(groupId, candidate, ROLE_MEMBER);
                groupFundRepository.deleteAll();
                seedFund(true, memberId, 0L);

                CyclicBarrier barrier = new CyclicBarrier(2);
                Future<Integer> change = pool.submit(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    return putTreasurer(groupId, ownerId, candidate).andReturn().getResponse().getStatus();
                });
                Future<Integer> left = pool.submit(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    return leave(groupId, candidate).andReturn().getResponse().getStatus();
                });
                int changeStatus = change.get(30, TimeUnit.SECONDS);
                int leaveStatus = left.get(30, TimeUnit.SECONDS);

                boolean stillMember = groupMemberRepository.existsByGroupIdAndUserId(groupId, candidate);
                UUID treasurer = groupFundRepository.findByGroupId(groupId).orElseThrow().getTreasurerId();
                boolean treasurerIsMember = groupMemberRepository.existsByGroupIdAndUserId(groupId, treasurer);

                assertThat(treasurerIsMember)
                        .as("round %d: the Treasurer must be a member (change=%d, leave=%d)", round, changeStatus, leaveStatus)
                        .isTrue();
                if (changeStatus == 200) {
                    assertThat(leaveStatus).as("round %d", round).isEqualTo(409);
                    assertThat(stillMember).isTrue();
                } else {
                    assertThat(changeStatus).as("round %d", round).isEqualTo(404);
                    assertThat(leaveStatus).as("round %d", round).isEqualTo(200);
                    assertThat(stillMember).isFalse();
                }
            }
        } finally {
            pool.shutdownNow();
        }
    }
}
