package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.Friendship;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.FriendshipRepository;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B8: the home feed is read by id cursor, newest created first. Real MockMvc requests, real services
 * and an H2 round trip. Proves the paging promises (nothing repeated or skipped when posts arrive between
 * two loads, the newer ones come first), the sport filter that keeps sportless posts, and the friends'
 * visibility fix. What it cannot prove: index use and cost on PostgreSQL, and a commit that lands after
 * a larger id was served (accepted in the ticket).
 */
class PostFeedCursorIntegrationTest extends RedisBaseIT {

    @Autowired
    private PostRepository postRepository;
    @Autowired
    private PostLikeRepository postLikeRepository;
    @Autowired
    private CommentRepository commentRepository;
    @Autowired
    private FriendshipRepository friendshipRepository;
    @Autowired
    private UserRepository userRepository;

    private UUID readerId;
    private UUID friendId;
    private UUID strangerId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        readerId = createUser("reader");
        friendId = createUser("friend");
        strangerId = createUser("stranger");
        authenticateAs(readerId);
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postRepository.deleteAll();
        friendshipRepository.deleteAll();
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

    private long post(UUID author, String visibility, Long sportId) {
        return postRepository.save(Post.builder()
                .userId(author)
                .postType(PostType.USER_FEED)
                .content("post")
                .visibility(visibility)
                .sportId(sportId)
                .build()).getId();
    }

    private List<Long> ownPosts(int count) {
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            ids.add(post(readerId, "public", null));
        }
        return ids;
    }

    private JsonNode feed(String query) throws Exception {
        String body = mockMvc.perform(get("/api/posts/feed" + query))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("data");
    }

    private static List<Long> ids(JsonNode data) {
        List<Long> ids = new ArrayList<>();
        data.get("content").forEach(post -> {
            assertTrue(post.get("id").isTextual(), "post ids are JSON strings");
            ids.add(Long.parseLong(post.get("id").asText()));
        });
        return ids;
    }

    @Test
    void firstLoadIsTheNewestPostsAndCarriesTheMarkers() throws Exception {
        List<Long> created = ownPosts(5);

        JsonNode data = feed("?size=3");

        assertEquals(List.of(created.get(4), created.get(3), created.get(2)), ids(data));
        assertTrue(data.get("hasMore").asBoolean());
        assertTrue(data.get("topId").isTextual(), "the markers are JSON strings too");
        assertEquals(String.valueOf(created.get(4)), data.get("topId").asText());
        assertEquals(String.valueOf(created.get(2)), data.get("bottomId").asText());
    }

    @Test
    void postsCreatedBetweenTwoLoadsComeFirstAndNothingIsRepeatedOrSkipped() throws Exception {
        List<Long> all = ownPosts(25);
        JsonNode first = feed("?size=10");
        List<Long> loaded = new ArrayList<>(ids(first));
        long top = Long.parseLong(first.get("topId").asText());
        long bottom = Long.parseLong(first.get("bottomId").asText());

        List<Long> arrivedWhileReading = ownPosts(4);
        all.addAll(arrivedWhileReading);

        JsonNode second = feed("?size=10&topId=" + top + "&bottomId=" + bottom);
        List<Long> secondIds = ids(second);
        assertEquals(List.of(arrivedWhileReading.get(3), arrivedWhileReading.get(2), arrivedWhileReading.get(1),
                arrivedWhileReading.get(0)), secondIds.subList(0, 4), "the 4 new posts come first, newest first");
        assertEquals(10, secondIds.size());
        loaded.addAll(secondIds);

        // keep loading with the markers the server sent back, until nothing is left
        JsonNode page = second;
        int guard = 0;
        while (page.get("hasMore").asBoolean() && guard++ < 10) {
            page = feed("?size=10&topId=" + page.get("topId").asText() + "&bottomId=" + page.get("bottomId").asText());
            loaded.addAll(ids(page));
        }

        assertEquals(all.size(), loaded.size(), "every post loaded once");
        assertEquals(new HashSet<>(all), new HashSet<>(loaded), "none skipped");
    }

    @Test
    void thirtyNewPostsAreTakenTwentyAtATimeClosestToTheTopFirst() throws Exception {
        ownPosts(5);
        JsonNode first = feed("?size=5");
        String top = first.get("topId").asText();
        String bottom = first.get("bottomId").asText();
        List<Long> arrived = ownPosts(30);

        JsonNode second = feed("?size=20&topId=" + top + "&bottomId=" + bottom);
        List<Long> secondIds = ids(second);
        assertEquals(20, secondIds.size());
        assertEquals(arrived.get(19), secondIds.get(0), "the 20 posts closest to the top, newest of them first");
        assertEquals(arrived.get(0), secondIds.get(19));
        assertTrue(second.get("hasMore").asBoolean());
        assertEquals(String.valueOf(arrived.get(19)), second.get("topId").asText());
        assertEquals(bottom, second.get("bottomId").asText());

        JsonNode third = feed("?size=20&topId=" + second.get("topId").asText() + "&bottomId=" + second.get("bottomId").asText());
        List<Long> thirdIds = ids(third);
        assertEquals(arrived.get(29), thirdIds.get(0), "then the remaining 10 new ones");
        assertEquals(arrived.get(20), thirdIds.get(9));
        assertEquals(10, thirdIds.size(), "the first load held every older post, so only the 10 new ones are left");
        assertFalse(third.get("hasMore").asBoolean());
    }

    @Test
    void theSportFilterKeepsPostsOfThatSportAndPostsWithNoSport() throws Exception {
        long football = post(readerId, "public", 1L);
        long tennis = post(readerId, "public", 2L);
        long sportless = post(readerId, "public", null);

        List<Long> forFootball = ids(feed("?sportId=1"));
        assertTrue(forFootball.contains(football));
        assertTrue(forFootball.contains(sportless), "a post with no sport stays under every sport");
        assertFalse(forFootball.contains(tennis));

        assertEquals(3, ids(feed("")).size(), "no filter: everything");
    }

    @Test
    void aFriendsPrivatePostNeverAppearsButPublicAndFriendsPostsDo() throws Exception {
        friendshipRepository.save(Friendship.builder().userId(readerId).friendId(friendId).build());
        long publicPost = post(friendId, "public", null);
        long friendsPost = post(friendId, "friends", null);
        long privatePost = post(friendId, "private", null);
        long strangerPost = post(strangerId, "public", null);
        long ownPrivate = post(readerId, "private", null);

        List<Long> loaded = ids(feed(""));

        assertTrue(loaded.contains(publicPost));
        assertTrue(loaded.contains(friendsPost));
        assertFalse(loaded.contains(privatePost), "a friend's private post must not leak into the feed");
        assertFalse(loaded.contains(strangerPost), "a stranger's post is not a source");
        assertTrue(loaded.contains(ownPrivate), "the caller's own posts show whatever their visibility");
    }

    @Test
    void aBadCursorIsACodedBadRequest() throws Exception {
        mockMvc.perform(get("/api/posts/feed?topId=100"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_FEED_CURSOR_INVALID"));
        mockMvc.perform(get("/api/posts/feed?bottomId=100"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_FEED_CURSOR_INVALID"));
        mockMvc.perform(get("/api/posts/feed?topId=50&bottomId=100"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_FEED_CURSOR_INVALID"));
    }

    @Test
    void anEmptyFeedHasNoMarkers() throws Exception {
        JsonNode data = feed("");

        assertEquals(0, data.get("content").size());
        assertFalse(data.get("hasMore").asBoolean());
        assertTrue(data.get("topId").isNull());
        assertTrue(data.get("bottomId").isNull());
    }
}
