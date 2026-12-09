package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B28: a group post's sport is the group's, stamped by the server through the real wiring (real {@code PostController},
 * {@code PostServiceImpl}, {@code GroupServiceImpl}, a real H2 round trip), never what the request carries.
 * <ul>
 *   <li>a member's {@code GROUP_POST} and an owner's {@code GROUP_BROADCAST} sent with a different sport are stored with the group's;</li>
 *   <li>editing a group post cannot change its sport (a request without one does not clear it);</li>
 *   <li>the server-written {@code GROUP_SYSTEM} post ({@code PostService.createSystemPost}, the call behind the welcome post)
 *       carries the group's sport, a member's group feed returns it, a non-member gets the coded 403, and the home feed
 *       does not list it (it shows in the group's Posts tab only).</li>
 * </ul>
 * What it cannot prove: the V126 backfill (PostgreSQL-only {@code UPDATE ... FROM}; run it on the dev database).
 */
class GroupPostSportIntegrationTest extends RedisBaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_MEMBER = 3;
    private static final long GROUP_SPORT = 3L;
    private static final long OTHER_SPORT = 99L;

    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PostService postService;

    private UUID ownerId;
    private UUID memberId;
    private UUID outsiderId;
    private Long groupId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        ownerId = createUser("owner");
        memberId = createUser("member");
        outsiderId = createUser("outsider");
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L).sportId(GROUP_SPORT)
                .groupName("B28 Sport " + UUID.randomUUID()).createdBy(ownerId).isPrivate(false).isActive(true).build()).getId();
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(ownerId).roleId(ROLE_OWNER).build());
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(memberId).roleId(ROLE_MEMBER).build());
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupRepository.deleteAll();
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

    private long createPostThroughApi(String postType) throws Exception {
        String body = objectMapper.writeValueAsString(Map.of(
                "content", "hello group", "postType", postType, "groupId", groupId, "sportId", OTHER_SPORT));
        String response = mockMvc.perform(post("/api/posts").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return Long.parseLong(objectMapper.readTree(response).get("data").get("id").asText());
    }

    private Long storedSport(long postId) {
        return postRepository.findById(postId).orElseThrow().getSportId();
    }

    @Test
    void groupPost_createdWithAnotherSport_isStoredWithTheGroupsSport() throws Exception {
        authenticateAs(memberId);

        long id = createPostThroughApi("GROUP_POST");

        assertEquals(GROUP_SPORT, storedSport(id));
    }

    @Test
    void groupBroadcast_createdWithAnotherSport_isStoredWithTheGroupsSport() throws Exception {
        authenticateAs(ownerId);

        long id = createPostThroughApi("GROUP_BROADCAST");

        assertEquals(GROUP_SPORT, storedSport(id));
    }

    @Test
    void groupPost_edited_keepsTheGroupsSport_whateverTheRequestCarries() throws Exception {
        authenticateAs(memberId);
        long id = createPostThroughApi("GROUP_POST");

        String withoutSport = objectMapper.writeValueAsString(Map.of("content", "edited once"));
        mockMvc.perform(put("/api/posts/" + id).contentType(MediaType.APPLICATION_JSON).content(withoutSport))
                .andExpect(status().isOk());
        assertEquals(GROUP_SPORT, storedSport(id));

        String withOtherSport = objectMapper.writeValueAsString(Map.of("content", "edited twice", "sportId", OTHER_SPORT));
        mockMvc.perform(put("/api/posts/" + id).contentType(MediaType.APPLICATION_JSON).content(withOtherSport))
                .andExpect(status().isOk());
        assertEquals(GROUP_SPORT, storedSport(id));
        assertEquals("edited twice", postRepository.findById(id).orElseThrow().getContent());
    }

    @Test
    void systemPost_carriesTheGroupsSport_andIsInTheGroupFeedOnly() throws Exception {
        postService.createSystemPost(groupId, ownerId, "Member joined the group", SystemCode.GROUP_MEMBER_JOINED, Map.of("name", "Member"));
        Post system = postRepository.findAll().stream()
                .filter(p -> p.getPostType() == PostType.GROUP_SYSTEM).findFirst().orElseThrow();
        assertEquals(GROUP_SPORT, system.getSportId());

        // a member's group feed returns it, with the group's sport (so the Posts tab's sport pill keeps it)
        authenticateAs(memberId);
        JsonNode groupFeed = body(get("/api/posts/group/" + groupId));
        JsonNode found = null;
        for (JsonNode p : groupFeed.get("content")) {
            if (Long.parseLong(p.get("id").asText()) == system.getId()) {
                found = p;
            }
        }
        assertNotNull(found, "the group's Posts feed lists the system post");
        assertEquals("GROUP_SYSTEM", found.get("postType").asText());
        assertEquals(GROUP_SPORT, found.get("sportId").asLong());

        // the home feed never lists it
        List<Long> homeIds = new ArrayList<>();
        body(get("/api/posts/feed")).get("content").forEach(p -> homeIds.add(Long.parseLong(p.get("id").asText())));
        assertFalse(homeIds.contains(system.getId()), "a group system post is not a home feed post");
    }

    @Test
    void systemPost_isHiddenFromANonMember_withTheCodedForbidden() throws Exception {
        postService.createSystemPost(groupId, ownerId, "Member joined the group", SystemCode.GROUP_MEMBER_JOINED, Map.of("name", "Member"));
        authenticateAs(outsiderId);

        String response = mockMvc.perform(get("/api/posts/group/" + groupId))
                .andExpect(status().isForbidden()).andReturn().getResponse().getContentAsString();

        assertTrue(response.contains("POST_GROUP_MEMBER_REQUIRED"));
    }

    private JsonNode body(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request) throws Exception {
        String response = mockMvc.perform(request).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(response).get("data");
    }
}
