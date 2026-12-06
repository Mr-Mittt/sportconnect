package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.common.id.SnowflakeIds;
import com.sportconnect.group.api.dto.PinPostRequest;
import com.sportconnect.group.api.dto.PinnedPostResponse;
import com.sportconnect.session.api.dto.SeasonResponse;
import com.sportconnect.session.api.dto.SessionResponse;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostResponse;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.HashtagRepository;
import com.sportconnect.social.post.repository.PostHashtagRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * C11: a post's id is a Snowflake id, and every response that carries a post id writes it as a JSON string
 * (it is above JavaScript's safe integer range, so a number would lose its last digits in the browser).
 * Reads the raw JSON body, not the deserialized object, which would hide a missing serializer.
 */
class PostSnowflakeIdsIntegrationTest extends RedisBaseIT {

    private static final long LARGE_ID = 123_000_481_382_400_001L;
    private static final long JS_MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

    @Autowired
    private PostRepository postRepository;
    @Autowired
    private PostLikeRepository postLikeRepository;
    @Autowired
    private CommentRepository commentRepository;
    @Autowired
    private PostHashtagRepository postHashtagRepository;
    @Autowired
    private HashtagRepository hashtagRepository;
    @Autowired
    private UserRepository userRepository;

    private UUID userId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        User user = new User();
        user.setUsername("snowflake_" + System.nanoTime());
        user.setEmail("snowflake" + System.nanoTime() + "@example.com");
        user.setFirstName("Snow");
        user.setLastName("Flake");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        userId = userRepository.save(user).getId();
        authenticateAs(userId);
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postHashtagRepository.deleteAll();
        hashtagRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
    }

    private JsonNode createPost(String content) throws Exception {
        String body = mockMvc.perform(post("/api/posts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(CreatePostRequest.builder().content(content).visibility("public").build())))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("data");
    }

    @Test
    void aNewPostGetsASnowflakeIdAndTheResponseWritesItAsAString() throws Exception {
        JsonNode created = createPost("first");

        assertTrue(created.get("id").isTextual(), "the id must be a JSON string, was " + created.get("id"));
        long id = Long.parseLong(created.get("id").asText());
        assertTrue(id > JS_MAX_SAFE_INTEGER, "a Snowflake id is above JavaScript's safe integer range: " + id);
        assertEquals(0, SnowflakeIds.workerId(id));
        assertTrue(Math.abs(SnowflakeIds.timestampMillis(id) - System.currentTimeMillis()) < 60_000,
                "the time inside the id is now");
        assertTrue(postRepository.existsById(id), "the database row has the same id");
    }

    @Test
    void aLaterPostGetsABiggerId() throws Exception {
        long first = Long.parseLong(createPost("one").get("id").asText());
        long second = Long.parseLong(createPost("two").get("id").asText());

        assertTrue(second > first, second + " should be bigger than " + first);
    }

    @Test
    void thePostIsReadByItsStringIdAndTheListAlsoWritesStrings() throws Exception {
        String id = createPost("read me").get("id").asText();

        mockMvc.perform(get("/api/posts/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(id))
                .andExpect(jsonPath("$.data.content").value("read me"));

        String list = mockMvc.perform(get("/api/posts/feed"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode firstPost = objectMapper.readTree(list).get("data").get("content").get(0);
        assertTrue(firstPost.get("id").isTextual(), "a post in a list also has a string id");
        assertEquals(id, firstPost.get("id").asText());
    }

    @Test
    void everyDtoThatCarriesAPostIdWritesItAsAString() throws Exception {
        String expected = String.valueOf(LARGE_ID);

        assertEquals(expected, textOf(PostResponse.builder().id(LARGE_ID).build(), "id"));
        assertEquals(expected, textOf(CommentResponse.builder().id(5L).postId(LARGE_ID).build(), "postId"));
        assertEquals(expected, textOf(SessionResponse.builder().id(5L).postId(LARGE_ID).build(), "postId"));
        assertEquals(expected, textOf(SeasonResponse.builder().id(5L).postId(LARGE_ID).build(), "postId"));
        assertEquals(expected, textOf(PinnedPostResponse.builder().postId(LARGE_ID).build(), "postId"));
    }

    @Test
    void aPinRequestAcceptsTheIdAsAStringAndStillAsANumber() throws Exception {
        assertEquals(LARGE_ID, objectMapper.readValue("{\"postId\":\"" + LARGE_ID + "\"}", PinPostRequest.class).getPostId());
        assertEquals(42L, objectMapper.readValue("{\"postId\":42}", PinPostRequest.class).getPostId());
    }

    private String textOf(Object dto, String field) throws Exception {
        JsonNode node = objectMapper.readTree(toJson(dto)).get(field);
        assertTrue(node.isTextual(), field + " must be a JSON string, was " + node);
        return node.asText();
    }
}
