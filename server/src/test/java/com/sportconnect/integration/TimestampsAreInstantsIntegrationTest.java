package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.TimeZone;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;

/**
 * C13 slice 1: every time the API writes is an instant (it ends in {@code Z}), so a browser in any time zone reads it
 * as the moment it is. Before this, {@code LocalDateTime} fields were written as {@code "2026-11-13T07:15:49.68"}, which
 * a browser reads as <em>local</em> time: a post made just now showed as 7 hours old in UTC+7.
 *
 * <p>Goes through the real request pipeline (real Jackson configuration, real database round trip): a mocked mapper
 * could not show that the setting actually applies to the response of a real controller.
 */
class TimestampsAreInstantsIntegrationTest extends RedisBaseIT {

    /** Date, time, optional fraction, then {@code Z}: an instant, never a zone-less local time. */
    private static final Pattern INSTANT = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$");

    @Autowired
    private PostRepository postRepository;
    @Autowired
    private CommentRepository commentRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private StringRedisTemplate redis;

    private UUID userId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        User user = new User();
        user.setUsername("c13_" + System.currentTimeMillis());
        user.setEmail("c13_" + System.currentTimeMillis() + "@example.com");
        user.setFirstName("Instant");
        user.setLastName("Check");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        userId = userRepository.save(user).getId();
        authenticateAs(userId);
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
    }

    /**
     * Hibernate stamps {@code createdAt} in the JVM's zone, and the server runs in UTC. If the test JVM does not, every other
     * test in this class would be measuring the host, so say so first (server/build.gradle sets {@code user.timezone}).
     */
    @Test
    void theTestJvmRunsInUtcLikeTheServerDoes() {
        assertThat(TimeZone.getDefault().getID()).isEqualTo("UTC");
    }

    @Test
    void aMapperWritesALocalDateTimeAsAUtcInstant() throws Exception {
        String json = objectMapper.writeValueAsString(LocalDateTime.of(2026, 11, 13, 7, 15, 49, 680_000_000));

        assertThat(json).isEqualTo("\"2026-11-13T07:15:49.680Z\"");
    }

    @Test
    void aCreatedPostAndItsCommentCarryAnInstantThatIsNowNotSevenHoursOff() throws Exception {
        Instant before = Instant.now();
        CreatePostRequest request = CreatePostRequest.builder().content("c13 instant check").visibility("public").build();

        JsonNode post = body(mockMvc.perform(post("/api/posts")
                        .contentType(MediaType.APPLICATION_JSON).content(toJson(request)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("data");
        JsonNode comment = body(mockMvc.perform(post("/api/posts/{id}/comments", post.get("id").asLong())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(CreateCommentRequest.builder().content("c13 comment").build())))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("data");

        for (JsonNode createdAt : new JsonNode[]{post.get("createdAt"), comment.get("createdAt")}) {
            assertThat(createdAt.asText()).matches(INSTANT);
            assertThat(Duration.between(before, Instant.parse(createdAt.asText())).abs())
                    .as("the instant is the moment the row was written, in UTC").isLessThan(Duration.ofMinutes(2));
        }
    }

    /**
     * The comment preview cache stores a {@code CommentResponse} as JSON in Redis and reads it back with the same mapper. A
     * preview written by the previous version has no {@code Z}; one written now has it. Both must still be read: a failed
     * parse is only logged and the comment silently vanishes from the post's preview.
     */
    @Test
    void theCommentPreviewCacheReadsBackBothANewEntryAndOneWrittenBeforeThisChange() throws Exception {
        CreatePostRequest request = CreatePostRequest.builder().content("c13 preview cache").visibility("public").build();
        long postId = body(mockMvc.perform(post("/api/posts").contentType(MediaType.APPLICATION_JSON).content(toJson(request)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("data").get("id").asLong();
        mockMvc.perform(post("/api/posts/{id}/comments", postId).contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(CreateCommentRequest.builder().content("cached comment").build())))
                .andExpect(status().isCreated());
        String key = "post:" + postId + ":comments:preview";

        JsonNode fresh = previewOf(postId);
        assertThat(fresh.size()).as("a new cache entry (with Z) is read back").isEqualTo(1);
        assertThat(fresh.get(0).get("createdAt").asText()).matches(INSTANT);

        String written = redis.opsForZSet().range(key, 0, -1).iterator().next();
        String beforeThisChange = written.replaceAll("(\"(?:createdAt|updatedAt)\":\"[^\"]*?)Z\"", "$1\"");
        assertThat(beforeThisChange).as("the fixture really is the old, zone-less format").isNotEqualTo(written);
        redis.delete(key);
        redis.opsForZSet().add(key, beforeThisChange, 1.0);

        JsonNode old = previewOf(postId);
        assertThat(old.size()).as("an entry cached before this change is still read back").isEqualTo(1);
        assertThat(old.get(0).get("createdAt").asText()).matches(INSTANT);
    }

    @Test
    void theEnvelopeTimestampOfAnyResponseIsAnInstantToo() throws Exception {
        JsonNode envelope = body(mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

        assertThat(envelope.get("timestamp").asText()).matches(INSTANT);
    }

    private JsonNode previewOf(long postId) throws Exception {
        return body(mockMvc.perform(get("/api/posts/{id}", postId)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).get("data").get("previewComments");
    }

    private JsonNode body(String json) throws Exception {
        return objectMapper.readTree(json);
    }
}
