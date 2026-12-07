package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.social.post.api.dto.PostType;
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

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B10: a group's posts ({@code GET /api/posts/group/{groupId}}) and the caller's own posts ({@code GET /api/posts/mine}) load by the
 * same newest/older id cursor as the home feed (B8). Real MockMvc requests, real services and an H2 round trip. Proves: paging with posts
 * created between two loads loses and repeats nothing; post ids and markers reach the client as strings; the member gate still refuses a
 * non-member (403, no body of posts) and an inactive group; a bad cursor is the coded 400; {@code /mine} shows only the caller's active
 * {@code USER_FEED} posts. What it cannot prove: index use and cost on PostgreSQL.
 */
class PostCursorFeedsIntegrationTest extends RedisBaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_MEMBER = 3;

    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private UserRepository userRepository;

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
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("B10 Cursor " + UUID.randomUUID()).createdBy(ownerId).isPrivate(true).isActive(true).build()).getId();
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

    private long seed(PostType type, Long gId, UUID author, boolean active) {
        return postRepository.save(Post.builder()
                .userId(author).groupId(gId).postType(type).content("post")
                .visibility("public").isActive(active).build()).getId();
    }

    private long groupPost() {
        return seed(PostType.GROUP_POST, groupId, ownerId, true);
    }

    private JsonNode page(String url) throws Exception {
        String body = mockMvc.perform(get(url)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("data");
    }

    private static List<Long> ids(JsonNode page) {
        List<Long> ids = new ArrayList<>();
        page.get("content").forEach(p -> ids.add(Long.parseLong(p.get("id").asText())));
        return ids;
    }

    private static String cursor(JsonNode page) {
        return "&topId=" + page.get("topId").asText() + "&bottomId=" + page.get("bottomId").asText();
    }

    @Test
    void groupPosts_pageByCursor_withPostsCreatedBetweenLoads_losesAndRepeatsNothing() throws Exception {
        List<Long> created = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            created.add(groupPost());
        }
        authenticateAs(memberId);

        JsonNode first = page("/api/posts/group/" + groupId + "?size=2");
        assertEquals(List.of(created.get(4), created.get(3)), ids(first));
        assertTrue(first.get("hasMore").asBoolean());

        long newer1 = groupPost();
        long newer2 = groupPost();

        JsonNode second = page("/api/posts/group/" + groupId + "?size=3" + cursor(first));
        // the new posts come first, the closest to the top first (newest first within the block), then the older ones
        assertEquals(List.of(newer2, newer1, created.get(2)), ids(second));
        assertTrue(second.get("hasMore").asBoolean());

        JsonNode third = page("/api/posts/group/" + groupId + "?size=3" + cursor(second));
        assertEquals(List.of(created.get(1), created.get(0)), ids(third));
        assertFalse(third.get("hasMore").asBoolean());
    }

    @Test
    void groupPosts_idsAndMarkersAreJsonStrings() throws Exception {
        long id = groupPost();
        authenticateAs(memberId);

        mockMvc.perform(get("/api/posts/group/{id}", groupId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].id").value(String.valueOf(id)))
                .andExpect(jsonPath("$.data.topId").value(String.valueOf(id)))
                .andExpect(jsonPath("$.data.bottomId").value(String.valueOf(id)))
                .andExpect(jsonPath("$.data.hasMore").value(false));
    }

    @Test
    void groupPosts_nonMember_is403_andInactiveGroupIsRefused() throws Exception {
        groupPost();
        authenticateAs(outsiderId);
        mockMvc.perform(get("/api/posts/group/{id}", groupId))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("POST_GROUP_MEMBER_REQUIRED"))
                .andExpect(jsonPath("$.data").doesNotExist());

        Group group = groupRepository.findById(groupId).orElseThrow();
        group.setIsActive(false);
        groupRepository.save(group);
        authenticateAs(memberId);
        mockMvc.perform(get("/api/posts/group/{id}", groupId)).andExpect(status().is4xxClientError());
    }

    @Test
    void groupPosts_badCursor_is400Coded() throws Exception {
        groupPost();
        authenticateAs(memberId);
        mockMvc.perform(get("/api/posts/group/{id}?topId=100", groupId))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_FEED_CURSOR_INVALID"));
        mockMvc.perform(get("/api/posts/group/{id}?topId=50&bottomId=80", groupId))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_FEED_CURSOR_INVALID"));
    }

    @Test
    void groupPosts_showOnlyThisGroupsActivePosts() throws Exception {
        long mine = groupPost();
        seed(PostType.GROUP_POST, groupId, ownerId, false);
        Group other = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("B10 Other " + UUID.randomUUID()).createdBy(ownerId).isPrivate(true).isActive(true).build());
        seed(PostType.GROUP_POST, other.getId(), ownerId, true);
        authenticateAs(memberId);

        assertEquals(List.of(mine), ids(page("/api/posts/group/" + groupId)));
    }

    @Test
    void myPosts_pageByCursor_showOnlyTheCallersActiveUserFeedPosts() throws Exception {
        List<Long> own = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            own.add(seed(PostType.USER_FEED, null, memberId, true));
        }
        seed(PostType.USER_FEED, null, memberId, false);          // soft-deleted
        seed(PostType.USER_FEED, null, ownerId, true);            // someone else's
        seed(PostType.GROUP_POST, groupId, memberId, true);       // the caller's, but a group post
        authenticateAs(memberId);

        JsonNode first = page("/api/posts/mine?size=3");
        assertEquals(List.of(own.get(3), own.get(2), own.get(1)), ids(first));
        assertTrue(first.get("hasMore").asBoolean());

        long fresh = seed(PostType.USER_FEED, null, memberId, true);
        JsonNode second = page("/api/posts/mine?size=3" + cursor(first));
        assertEquals(List.of(fresh, own.get(0)), ids(second));
        assertFalse(second.get("hasMore").asBoolean());
    }

    @Test
    void myPosts_badCursor_is400Coded() throws Exception {
        authenticateAs(memberId);
        mockMvc.perform(get("/api/posts/mine?bottomId=80"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_FEED_CURSOR_INVALID"));
    }
}
