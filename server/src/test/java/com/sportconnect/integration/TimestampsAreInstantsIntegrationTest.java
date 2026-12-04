package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.notification.entity.Notification;
import com.sportconnect.notification.repository.NotificationRepository;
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
    @Autowired
    private NotificationRepository notificationRepository;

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
        notificationRepository.deleteAll();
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
     * The comment preview cache stores a {@code CommentResponse} as JSON in Redis and reads it back with the same mapper. Its
     * times are instants since C13 slice 2, so an entry written before that (no {@code Z}) cannot be parsed, and a failed parse is only
     * logged: the comment would vanish from the post's preview and never be rebuilt. The cache therefore lives under a new key
     * ({@code :v2}); an entry under the old key must never be read, and the preview is rebuilt from the database.
     */
    @Test
    void theCommentPreviewCacheIsReadBackAndAnEntryUnderTheOldKeyIsNeverRead() throws Exception {
        CreatePostRequest request = CreatePostRequest.builder().content("c13 preview cache").visibility("public").build();
        long postId = body(mockMvc.perform(post("/api/posts").contentType(MediaType.APPLICATION_JSON).content(toJson(request)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("data").get("id").asLong();
        mockMvc.perform(post("/api/posts/{id}/comments", postId).contentType(MediaType.APPLICATION_JSON)
                        .content(toJson(CreateCommentRequest.builder().content("cached comment").build())))
                .andExpect(status().isCreated());
        String key = "post:" + postId + ":comments:preview:v2";
        String oldKey = "post:" + postId + ":comments:preview";

        JsonNode fresh = previewOf(postId);
        assertThat(fresh.size()).as("the entry written under the new key is read back").isEqualTo(1);
        assertThat(fresh.get(0).get("createdAt").asText()).matches(INSTANT);

        String written = redis.opsForZSet().range(key, 0, -1).iterator().next();
        String beforeThisChange = written.replace("cached comment", "STALE ENTRY MUST NOT BE READ")
                .replaceAll("(\"(?:createdAt|updatedAt)\":\"[^\"]*?)Z\"", "$1\"");
        assertThat(beforeThisChange).as("the fixture really is the old, zone-less format").doesNotContain("Z\"");
        redis.delete(key);
        redis.opsForZSet().add(oldKey, beforeThisChange, 1.0);

        JsonNode rebuilt = previewOf(postId);
        assertThat(rebuilt.size()).isEqualTo(1);
        assertThat(rebuilt.get(0).get("content").asText()).as("the old entry is ignored; the preview comes from the database")
                .isEqualTo("cached comment");
        assertThat(rebuilt.get(0).get("createdAt").asText()).matches(INSTANT);
        assertThat(redis.opsForZSet().size(key)).as("the miss rebuilt the new key").isEqualTo(1L);
        redis.delete(oldKey);
    }

    /**
     * C13 slice 2: {@code broadcastEndTime} on a request is an {@code Instant}: it needs a {@code Z} or an offset. A time with no zone
     * used to be read as the server's local time, which is exactly the ambiguity C13 removes; the web client never sends this field.
     */
    @Test
    void aBroadcastEndTimeWithNoZoneIsRejected_andOneWithAZoneIsParsed() throws Exception {
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/posts/{id}/broadcast-end-time", 999_999L)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"broadcastEndTime\":\"2030-12-04T10:00:00\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/posts/{id}/broadcast-end-time", 999_999L)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"broadcastEndTime\":\"2030-12-04T10:00:00Z\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/posts/{id}/broadcast-end-time", 999_999L)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"broadcastEndTime\":\"2030-12-04T17:00:00+07:00\"}"))
                .andExpect(status().isNotFound());
    }

    /** C13 slice 3: a notification's {@code createdAt} and {@code updatedAt} come from {@code timestamptz} columns as instants. */
    @Test
    void aNotificationCarriesInstantsThatAreNowNotSevenHoursOff() throws Exception {
        Instant before = Instant.now();
        notificationRepository.save(Notification.builder().recipientUserId(userId).type("post.comment.created")
                .entityType("POST").entityId("42").isRead(false).build());

        JsonNode first = body(mockMvc.perform(get("/api/notifications")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).get("data").get("content").get(0);

        for (String field : new String[]{"createdAt", "updatedAt"}) {
            assertThat(first.get(field).asText()).as(field).matches(INSTANT);
            assertThat(Duration.between(before, Instant.parse(first.get(field).asText())).abs()).as(field).isLessThan(Duration.ofMinutes(2));
        }
    }

    /**
     * The 401 body is written by {@code JwtAuthenticationEntryPoint}, which has its own {@code ObjectMapper}: not the shared one, so
     * it needs its own setting to write the envelope's {@code Instant} as an ISO string and not as epoch seconds (before C13 its
     * {@code LocalDateTime} was written as a JSON array).
     */
    @Test
    void theEnvelopeOfA401IsAnInstantStringToo() throws Exception {
        // setUp signed this test in; MockMvc reads the test holder as well as the thread's context: clear both, this call is anonymous
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        org.springframework.security.test.context.TestSecurityContextHolder.clearContext();
        JsonNode envelope = body(mockMvc.perform(get("/api/users/me")).andExpect(status().isUnauthorized())
                .andReturn().getResponse().getContentAsString());

        assertThat(envelope.get("timestamp").isTextual()).as("an ISO string, not epoch seconds or an array").isTrue();
        assertThat(envelope.get("timestamp").asText()).matches(INSTANT);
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
