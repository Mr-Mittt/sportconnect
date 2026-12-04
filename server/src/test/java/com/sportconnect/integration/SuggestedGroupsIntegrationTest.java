package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupInvitation;
import com.sportconnect.group.entity.GroupJoinRequest;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupSettings;
import com.sportconnect.group.repository.GroupInvitationRepository;
import com.sportconnect.group.repository.GroupJoinRequestRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.repository.GroupSettingsRepository;
import com.sportconnect.social.post.api.dto.GroupBroadcastSummary;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.repository.UserRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * B26: {@code GET /api/groups/suggested}, "Groups you may want to join", through the real request pipeline and a real database round
 * trip (the two domains, groups and posts, are wired for real).
 *
 * <p>Covers the order (a group with an active broadcast first, newest broadcast first, then the rest, newest group first), every
 * exclusion (private, inactive, already a member, a pending join request, a {@code pending_user} invitation, a full group), what
 * does <em>not</em> exclude (a {@code pending_owner} invitation, an expired broadcast), the sport filter, paging by page number,
 * and the one rule that is new: a non-member reads a public group's broadcast through this read and through nothing else.
 */
class SuggestedGroupsIntegrationTest extends RedisBaseIT {

    private static final Pattern INSTANT = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$");
    private static final Integer OWNER_ROLE_ID = 1;
    private static final Long DEFAULT_GROUP_TYPE_ID = 1L;

    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupSettingsRepository groupSettingsRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private GroupJoinRequestRepository joinRequestRepository;
    @Autowired private GroupInvitationRepository invitationRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PostRepository postRepository;
    @Autowired private PostService postService;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private UUID viewerId;
    private UUID ownerId;
    private Long sportA;
    private Long sportB;
    /** A group type that holds one member only: a group of this type with its owner in it is full. Explicit id: the H2 schema seeds ids 1 to 3 without advancing the identity counter. */
    private static final Long TINY_GROUP_TYPE_ID = 9001L;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        viewerId = createUserWithRoles(true, "USER");
        ownerId = createUserWithRoles(true, "USER");
        sportA = sportRepository.save(Sport.builder().name("B26 A " + UUID.randomUUID()).isActive(true).build()).getId();
        sportB = sportRepository.save(Sport.builder().name("B26 B " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
        jdbc.update("INSERT INTO group_types (id, type_name, max_members) VALUES (?, 'B26 TINY', 1)", TINY_GROUP_TYPE_ID);
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        invitationRepository.deleteAll();
        joinRequestRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupSettingsRepository.deleteAll();
        postRepository.deleteAll();
        groupRepository.deleteAll();
        jdbc.update("DELETE FROM group_types WHERE id = ?", TINY_GROUP_TYPE_ID);
        sportRepository.deleteAll();
        userRepository.deleteAll();
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    // ---- fixtures ---------------------------------------------------------------------------------------------------

    private Long saveGroup(String name, boolean isPrivate, boolean isActive, Long sportId, Long typeId) throws InterruptedException {
        return saveGroup(name, isPrivate, isActive, sportId, typeId, 1L, 1L);
    }

    private Long saveGroup(String name, boolean isPrivate, boolean isActive, Long sportId, Long typeId, Long countryId, Long regionId)
            throws InterruptedException {
        Thread.sleep(4); // creation times are the order key of the groups without a broadcast: keep them apart
        Group group = groupRepository.save(Group.builder().countryId(countryId).regionId(regionId).groupName(name + " " + UUID.randomUUID())
                .createdBy(ownerId).isPrivate(isPrivate).isActive(isActive).sportId(sportId).build());
        groupSettingsRepository.save(GroupSettings.builder().groupId(group.getId()).groupTypeId(typeId).build());
        groupMemberRepository.save(GroupMember.builder().groupId(group.getId()).userId(ownerId).roleId(OWNER_ROLE_ID).build());
        return group.getId();
    }

    private Long publicGroup(String name) throws InterruptedException {
        return saveGroup(name, false, true, sportA, DEFAULT_GROUP_TYPE_ID);
    }

    private Long publicGroupIn(String name, Long countryId, Long regionId) throws InterruptedException {
        return saveGroup(name, false, true, sportA, DEFAULT_GROUP_TYPE_ID, countryId, regionId);
    }

    private Long broadcast(Long groupId, String text, Instant endsAt, UUID author) throws InterruptedException {
        Thread.sleep(4);
        return postRepository.save(Post.builder().userId(author).groupId(groupId).postType(PostType.GROUP_BROADCAST).content(text)
                .visibility("public").isActive(true).broadcastEndTime(endsAt).build()).getId();
    }

    private Long broadcast(Long groupId, String text) throws InterruptedException {
        return broadcast(groupId, text, Instant.now().plus(1, ChronoUnit.HOURS), ownerId);
    }

    private JsonNode suggested(UUID caller, String query) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/groups/suggested" + query).header("Authorization", bearer(caller)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
    }

    private List<Long> ids(JsonNode page) {
        List<Long> ids = new ArrayList<>();
        page.get("content").forEach(card -> ids.add(card.get("id").asLong()));
        return ids;
    }

    // ---- tests ------------------------------------------------------------------------------------------------------

    @Test
    void groupsWithABroadcastComeFirstNewestFirst_thenTheRestNewestGroupFirst_eachCardWithItsBroadcast() throws Exception {
        Long g1 = publicGroup("no broadcast, oldest");
        Long g2 = publicGroup("older broadcast");
        broadcast(g2, "the older broadcast");
        Long g3 = publicGroup("no broadcast, newer");
        Long g4 = publicGroup("newer broadcast");
        broadcast(g4, "the newer broadcast");

        JsonNode page = suggested(viewerId, "");

        assertThat(ids(page)).as("broadcast groups newest broadcast first, then the others newest group first").containsExactly(g4, g2, g3, g1);
        assertThat(page.get("totalElements").asLong()).isEqualTo(4);
        JsonNode first = page.get("content").get(0);
        assertThat(first.get("broadcast").get("content").asText()).isEqualTo("the newer broadcast");
        assertThat(first.get("broadcast").get("createdAt").asText()).matches(INSTANT);
        assertThat(first.get("broadcast").get("broadcastEndTime").asText()).matches(INSTANT);
        assertThat(first.get("broadcast").get("authorFullName").asText()).isNotBlank().isNotEqualTo("Unknown User");
        assertThat(first.get("memberCount").asInt()).as("the owner").isEqualTo(1);
        assertThat(first.get("createdByFullName").asText()).isNotBlank();
        assertThat(page.get("content").get(2).get("broadcast").isNull()).as("a group without a broadcast").isTrue();
        assertThat(page.get("content").get(3).get("broadcast").isNull()).isTrue();
    }

    @Test
    void theCallersRegionIsAFilter_notARanking_evenAgainstTheNewestBroadcastElsewhere() throws Exception {
        jdbc.update("UPDATE users SET country_id = 1, region_id = 10 WHERE id = ?", viewerId);
        Long elsewhereNewestBroadcast = publicGroupIn("other country, the newest broadcast", 2L, 20L);
        Long sameCountry = publicGroupIn("same country, other region", 1L, 11L);
        Long sameRegionOlder = publicGroupIn("same region, older", 1L, 10L);
        Long sameRegionNewer = publicGroupIn("same region, newer", 1L, 10L);
        broadcast(elsewhereNewestBroadcast, "the newest broadcast of all, in another country");
        broadcast(sameCountry, "a broadcast in the country");

        JsonNode page = suggested(viewerId, "");

        assertThat(ids(page)).as("only the caller's region is listed, newest group first (no broadcast in it)")
                .containsExactly(sameRegionNewer, sameRegionOlder);
        assertThat(page.get("totalElements").asInt()).as("the total counts the region only").isEqualTo(2);
    }

    @Test
    void whenTheRegionHasNothingEligible_theCallersCountryIsListed_andOnlyThat() throws Exception {
        jdbc.update("UPDATE users SET country_id = 1, region_id = 10 WHERE id = ?", viewerId);
        Long foreign = publicGroupIn("other country", 2L, 20L);
        Long sameCountryOlder = publicGroupIn("same country, other region, older", 1L, 11L);
        Long sameCountryWithBroadcast = publicGroupIn("same country, other region, broadcast", 1L, 12L);
        broadcast(sameCountryWithBroadcast, "country broadcast");
        // the caller's own region has a group, but the caller is already in it: not eligible, so it must not hide the country
        Long regionGroupIAmIn = publicGroupIn("my region, I am a member", 1L, 10L);
        groupMemberRepository.save(GroupMember.builder().groupId(regionGroupIAmIn).userId(viewerId).roleId(3).build());

        JsonNode page = suggested(viewerId, "");

        assertThat(ids(page)).as("the country's groups, the broadcast one first; the foreign one is filtered out")
                .containsExactly(sameCountryWithBroadcast, sameCountryOlder).doesNotContain(foreign, regionGroupIAmIn);
    }

    @Test
    void whenTheCountryHasNothingEither_everyEligibleGroupIsListed() throws Exception {
        jdbc.update("UPDATE users SET country_id = 1, region_id = 10 WHERE id = ?", viewerId);
        Long foreignA = publicGroupIn("other country A", 2L, 20L);
        Long foreignB = publicGroupIn("other country B", 3L, 30L);

        assertThat(ids(suggested(viewerId, ""))).containsExactly(foreignB, foreignA);
    }

    @Test
    void aCallerWithoutARegionAndCountry_getsEveryEligibleGroup_withTheBroadcastOrder() throws Exception {
        jdbc.update("UPDATE users SET country_id = NULL, region_id = NULL WHERE id = ?", viewerId);
        Long foreignOldest = publicGroupIn("foreign, the newest broadcast", 2L, 20L);
        Long home = publicGroupIn("home, no broadcast", 1L, 10L);
        broadcast(foreignOldest, "wins on the broadcast order");

        assertThat(ids(suggested(viewerId, ""))).containsExactly(foreignOldest, home);
    }

    @Test
    void thePlaceFilterAndTheSportFilterCombine() throws Exception {
        jdbc.update("UPDATE users SET country_id = 1, region_id = 10 WHERE id = ?", viewerId);
        Long regionSportA = publicGroupIn("region, sport A", 1L, 10L);
        Long regionSportB = saveGroup("region, sport B", false, true, sportB, DEFAULT_GROUP_TYPE_ID, 1L, 10L);
        Long countrySportB = saveGroup("country, sport B", false, true, sportB, DEFAULT_GROUP_TYPE_ID, 1L, 11L);

        assertThat(ids(suggested(viewerId, "?sportId=" + sportA))).containsExactly(regionSportA);
        assertThat(ids(suggested(viewerId, "?sportId=" + sportB))).as("the region has a sport B group").containsExactly(regionSportB)
                .doesNotContain(countrySportB);
        jdbc.update("UPDATE groups SET region_id = 12 WHERE id = ?", regionSportB);
        assertThat(ids(suggested(viewerId, "?sportId=" + sportB))).as("no sport B group left in the region: the country's, regionSportB too")
                .containsExactlyInAnyOrder(regionSportB, countrySportB);
    }

    @Test
    void theNewestBroadcastIsOnTopWhateverTheAgeOfItsGroup() throws Exception {
        Long oldest = publicGroup("the oldest group");
        Long middle = publicGroup("a middle group");
        Long newest = publicGroup("the newest group");
        broadcast(newest, "published first");
        broadcast(middle, "published second");
        broadcast(oldest, "published last, so the newest broadcast of all");

        JsonNode page = suggested(viewerId, "");

        assertThat(ids(page)).as("the broadcasts decide the order, not the age of the groups").containsExactly(oldest, middle, newest);
        assertThat(page.get("content").get(0).get("broadcast").get("content").asText()).isEqualTo("published last, so the newest broadcast of all");
    }

    @Test
    void whoIsNeverSuggested_andWhatDoesNotExcludeAGroup() throws Exception {
        Long plain = publicGroup("plain");
        Long privateGroup = saveGroup("private", true, true, sportA, DEFAULT_GROUP_TYPE_ID);
        Long inactive = saveGroup("inactive", false, false, sportA, DEFAULT_GROUP_TYPE_ID);
        Long full = saveGroup("full", false, true, sportA, TINY_GROUP_TYPE_ID);
        Long alreadyMember = publicGroup("already a member");
        groupMemberRepository.save(GroupMember.builder().groupId(alreadyMember).userId(viewerId).roleId(3).build());
        Long pendingRequest = publicGroup("pending request");
        joinRequestRepository.save(GroupJoinRequest.builder().groupId(pendingRequest).userId(viewerId).status("pending").build());
        Long pendingUserInvitation = publicGroup("invited");
        invitationRepository.save(GroupInvitation.builder().groupId(pendingUserInvitation).inviterId(ownerId).inviteeId(viewerId).status("pending_user").build());
        Long pendingOwnerInvitation = publicGroup("awaiting the owner's approval of an invitation");
        invitationRepository.save(GroupInvitation.builder().groupId(pendingOwnerInvitation).inviterId(ownerId).inviteeId(viewerId).status("pending_owner").build());
        Long declinedRequest = publicGroup("an old declined request");
        joinRequestRepository.save(GroupJoinRequest.builder().groupId(declinedRequest).userId(viewerId).status("declined").build());
        Long expired = publicGroup("expired broadcast");
        broadcast(expired, "ended an hour ago", Instant.now().minus(1, ChronoUnit.HOURS), ownerId);

        List<Long> listed = ids(suggested(viewerId, ""));

        assertThat(listed).as("private, inactive, full, joined, pending request and pending_user invitation are left out")
                .containsExactlyInAnyOrder(plain, pendingOwnerInvitation, declinedRequest, expired);
        assertThat(listed).doesNotContain(privateGroup, inactive, full, alreadyMember, pendingRequest, pendingUserInvitation);
        JsonNode expiredCard = null;
        for (JsonNode card : suggested(viewerId, "").get("content")) {
            if (card.get("id").asLong() == expired) {
                expiredCard = card;
            }
        }
        assertThat(expiredCard).isNotNull();
        assertThat(expiredCard.get("broadcast").isNull()).as("an ended broadcast is not shown, the group still is").isTrue();
    }

    @Test
    void theSportFilterIsOneSportOrEverySport() throws Exception {
        Long a = saveGroup("in A", false, true, sportA, DEFAULT_GROUP_TYPE_ID);
        Long b = saveGroup("in B", false, true, sportB, DEFAULT_GROUP_TYPE_ID);

        assertThat(ids(suggested(viewerId, "?sportId=" + sportA))).containsExactly(a);
        assertThat(ids(suggested(viewerId, "?sportId=" + sportB))).containsExactly(b);
        assertThat(ids(suggested(viewerId, ""))).as("no sport (a user with no sport profile yet): every public group").containsExactlyInAnyOrder(a, b);
        assertThat(ids(suggested(viewerId, "?sportId=999999"))).as("an unknown sport is an empty page, not an error").isEmpty();
    }

    @Test
    void pagesByPageNumberOverTheSameOrder() throws Exception {
        Long g1 = publicGroup("1");
        Long g2 = publicGroup("2");
        broadcast(g2, "b2");
        Long g3 = publicGroup("3");
        Long g4 = publicGroup("4");
        broadcast(g4, "b4");
        List<Long> all = ids(suggested(viewerId, ""));
        assertThat(all).containsExactly(g4, g2, g3, g1);

        JsonNode page0 = suggested(viewerId, "?size=2&page=0");
        JsonNode page1 = suggested(viewerId, "?size=2&page=1");
        JsonNode page2 = suggested(viewerId, "?size=2&page=2");

        assertThat(ids(page0)).containsExactly(g4, g2);
        assertThat(ids(page1)).containsExactly(g3, g1);
        assertThat(page0.get("totalElements").asLong()).isEqualTo(4);
        assertThat(page1.get("totalElements").asLong()).isEqualTo(4);
        assertThat(ids(page2)).as("a page past the end").isEmpty();
        assertThat(page2.get("totalElements").asLong()).isEqualTo(4);
        assertThat(suggested(viewerId, "").get("size").asInt()).as("default size 10").isEqualTo(10);
    }

    @Test
    void aNonMemberReadsAPublicGroupsBroadcastHereAndNowhereElse() throws Exception {
        Long group = publicGroup("public with a broadcast");
        Long postId = broadcast(group, "Come and play on Sunday");

        JsonNode card = suggested(viewerId, "").get("content").get(0);
        assertThat(card.get("broadcast").get("content").asText()).isEqualTo("Come and play on Sunday");

        // the membership gate is untouched: the same non-member cannot read the post, the group's feed or its comments
        mockMvc.perform(get("/api/posts/{id}", postId).header("Authorization", bearer(viewerId))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/posts/group/{groupId}", group).header("Authorization", bearer(viewerId))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/posts/{id}/comments", postId).header("Authorization", bearer(viewerId))).andExpect(status().isForbidden());
    }

    @Test
    void theBroadcastOfAPrivateOrInactiveGroupNeverLeavesTheGate_whoeverPassesItsId() throws Exception {
        Long publicGroup = publicGroup("public");
        broadcast(publicGroup, "public broadcast");
        Long privateGroup = saveGroup("private", true, true, sportA, DEFAULT_GROUP_TYPE_ID);
        broadcast(privateGroup, "SECRET private broadcast");
        Long inactiveGroup = saveGroup("inactive", false, false, sportA, DEFAULT_GROUP_TYPE_ID);
        broadcast(inactiveGroup, "SECRET inactive broadcast");

        Map<Long, GroupBroadcastSummary> summaries = postService.getActiveBroadcastSummaries(List.of(publicGroup, privateGroup, inactiveGroup));

        assertThat(summaries.keySet()).as("the guard in post-impl keeps only public, active groups").containsExactly(publicGroup);
        assertThat(summaries.get(publicGroup).getContent()).isEqualTo("public broadcast");
    }

    @Test
    void aBroadcastWrittenByADeactivatedAccountIsStillShownByName() throws Exception {
        UUID deactivatedAuthor = createUserWithRoles(false, "USER");
        Long group = publicGroup("broadcast by someone who left the app");
        broadcast(group, "an old announcement", Instant.now().plus(1, ChronoUnit.HOURS), deactivatedAuthor);

        JsonNode card = suggested(viewerId, "").get("content").get(0);

        assertThat(card.get("broadcast").get("authorFullName").asText()).as("a display lookup includes deactivated accounts")
                .isNotBlank().isNotEqualTo("Unknown User");
    }

    @Test
    void aDeactivatedCallerAndAnAnonymousCallerAreRefused() throws Exception {
        publicGroup("any");
        UUID deactivated = createUserWithRoles(false, "USER");

        int deactivatedStatus = mockMvc.perform(get("/api/groups/suggested").header("Authorization", bearer(deactivated))).andReturn().getResponse().getStatus();
        assertThat(deactivatedStatus).as("the per-request gate refuses a deactivated account before the controller runs").isIn(401, 403);

        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        org.springframework.security.test.context.TestSecurityContextHolder.clearContext();
        mockMvc.perform(get("/api/groups/suggested")).andExpect(status().isUnauthorized());
    }
}
