package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.storage.MediaStorage;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.entity.UserSportProfile;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.sport.repository.UserSportProfileRepository;
import com.sportconnect.user.entity.Friendship;
import com.sportconnect.user.repository.FriendshipRepository;
import com.sportconnect.user.repository.UserRepository;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/**
 * B13: pictures on posts, end to end through the real request pipeline: real controller, services and gate, a real H2 round trip,
 * and a real S3 server (the dev MinIO image, same API as R2) holding the objects.
 *
 * <p>Proven here: a sport post's pictures are public and everyone who can read the post sees them; a sportless user post's and a
 * group post's pictures are private (a signed URL works, the bare URL does not) and only the author, a friend or a member sees them,
 * while a stranger and an anonymous reader get the post without them; a picture uploaded for the other audience is moved at save; the
 * 10-picture limit, raw URLs and someone else's picture are refused; edit adds, removes, reorders and keeps; a sport change moves the
 * objects and the old ones go only after the grace; a failed move refuses the edit and changes nothing; deleting a post releases its
 * pictures. The two-thread races are on real PostgreSQL in {@code PostPicturesPostgresRaceTest}. Not proven: R2 itself.
 */
class PostPicturesIntegrationTest extends RedisBaseIT {

    private static final String PUBLIC_BUCKET = MinioTestContainer.PUBLIC_BUCKET;
    private static final String PRIVATE_BUCKET = MinioTestContainer.PRIVATE_BUCKET;
    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_MEMBER = 3;

    @DynamicPropertySource
    static void mediaProperties(DynamicPropertyRegistry registry) {
        String endpoint = MinioTestContainer.endpoint();
        registry.add("app.media.endpoint", () -> endpoint);
        registry.add("app.media.public-base-url", () -> endpoint + "/" + PUBLIC_BUCKET);
    }

    @Autowired private MediaRepository mediaRepository;
    @Autowired private MediaStorage storage;
    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private FriendshipRepository friendshipRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserSportProfileRepository profileRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private final HttpClient http = HttpClient.newHttpClient();

    private UUID author;
    private UUID friend;
    private UUID stranger;
    private Long sportId;
    private Long otherSportId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        author = createUserWithRoles(true, "USER");
        friend = createUserWithRoles(true, "USER");
        stranger = createUserWithRoles(true, "USER");
        sportId = sportRepository.save(Sport.builder().name("B13 Badminton " + UUID.randomUUID()).isActive(true).build()).getId();
        otherSportId = sportRepository.save(Sport.builder().name("B13 Tennis " + UUID.randomUUID()).isActive(true).build()).getId();
        cacheManager.getCache("sports").clear();
        for (Long sport : List.of(sportId, otherSportId)) {
            profileRepository.save(UserSportProfile.builder().userId(author).sportId(sport).skillLevel("Intermediate").isActive(true).build());
        }
        friendshipRepository.save(Friendship.builder().userId(author).friendId(friend).build());
        friendshipRepository.save(Friendship.builder().userId(friend).friendId(author).build());
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postRepository.deleteAll();
        mediaRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupRepository.deleteAll();
        friendshipRepository.deleteAll();
        profileRepository.deleteAll();
        sportRepository.deleteAll();
        userRepository.deleteAll();
    }

    // ---- who sees what ------------------------------------------------------------------------------------------------------------

    @Test
    void aSportPostsPicturesArePublicAndEveryoneWhoCanReadThePostSeesThem() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        UUID b = confirmedPicture(author, "POST_PUBLIC");

        long postId = createPost(author, body("hello", sportId, a, b));

        for (UUID viewer : new UUID[] {author, friend, stranger, null}) {
            JsonNode media = readPost(viewer, postId).at("/data/media");
            assertThat(media).as("viewer " + viewer).hasSize(2);
            assertThat(media.get(0).at("/displayOrder").asInt()).isZero();
            assertThat(media.get(0).at("/mediaUrl").asText()).contains("/" + PUBLIC_BUCKET + "/m/" + a + "/full.webp");
            assertThat(media.get(0).at("/thumbnailUrl").asText()).contains("/m/" + a + "/thumb.webp");
            assertThat(media.get(1).at("/mediaUrl").asText()).contains("/m/" + b + "/full.webp");
            assertThat(http.send(HttpRequest.newBuilder(URI.create(media.get(0).at("/mediaUrl").asText())).GET().build(),
                    HttpResponse.BodyHandlers.discarding()).statusCode()).as("a public picture needs no signature").isEqualTo(200);
        }
        assertThat(mediaRepository.findById(a).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
    }

    @Test
    void aSportlessPostsPicturesArePrivateAndOnlyTheAuthorAndFriendsSeeThem() throws Exception {
        UUID a = confirmedPicture(author, "POST_PRIVATE");

        long postId = createPost(author, body("just for friends", null, a));

        assertThat(mediaRepository.findById(a).orElseThrow().getBucket()).isEqualTo(MediaBucket.PRIVATE);
        for (UUID viewer : new UUID[] {author, friend}) {
            JsonNode media = readPost(viewer, postId).at("/data/media");
            assertThat(media).as("viewer " + viewer).hasSize(1);
            String signed = media.get(0).at("/mediaUrl").asText();
            assertThat(signed).contains("/" + PRIVATE_BUCKET + "/m/" + a + "/full.webp").contains("X-Amz-Signature");
            assertThat(http.send(HttpRequest.newBuilder(URI.create(signed)).GET().build(), HttpResponse.BodyHandlers.discarding())
                    .statusCode()).isEqualTo(200);
            String bare = signed.substring(0, signed.indexOf('?'));
            assertThat(http.send(HttpRequest.newBuilder(URI.create(bare)).GET().build(), HttpResponse.BodyHandlers.discarding())
                    .statusCode()).as("the bare URL of a private picture is refused").isNotEqualTo(200);
        }
        // A21: a post with no sport is for its author and friends, so a stranger and an anonymous reader cannot read it at all
        for (UUID viewer : new UUID[] {stranger, null}) {
            var builder = get("/api/posts/{id}", postId);
            if (viewer != null) {
                builder = builder.header("Authorization", bearer(viewer));
            }
            mockMvc.perform(builder).andExpect(status().isForbidden());
        }
    }

    @Test
    void aGroupPostsPicturesArePrivateAndOnlyMembersSeeThem() throws Exception {
        Long groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L).sportId(sportId)
                .groupName("B13 " + UUID.randomUUID()).createdBy(author).isPrivate(false).isActive(true).build()).getId();
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(author).roleId(ROLE_OWNER).build());
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(friend).roleId(ROLE_MEMBER).build());
        // uploaded for a public audience, but a group post is always private: the server moves it
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        Map<String, Object> request = body("team photo", null, a);
        request.put("postType", "GROUP_POST");
        request.put("groupId", groupId);

        long postId = createPost(author, request);

        assertThat(mediaRepository.findById(a).orElseThrow().getBucket()).isEqualTo(MediaBucket.PRIVATE);
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + a + "/full.webp")).isNotNull();
        mockMvc.perform(get("/api/posts/group/{id}", groupId).header("Authorization", bearer(friend)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].media.length()").value(1));
        mockMvc.perform(get("/api/posts/group/{id}", groupId).header("Authorization", bearer(stranger)))
                .andExpect(status().isForbidden());
        assertThat(readPost(friend, postId).at("/data/media")).hasSize(1);
    }

    @Test
    void thePagesOfTheFeedsCarryThePicturesToo() throws Exception {
        UUID a = confirmedPicture(author, "POST_PRIVATE");
        createPost(author, body("in my feed", null, a));

        mockMvc.perform(get("/api/posts/mine").header("Authorization", bearer(author)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].media.length()").value(1));
        mockMvc.perform(get("/api/posts/feed").header("Authorization", bearer(friend)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[0].media.length()").value(1));
    }

    // ---- what a request may say ---------------------------------------------------------------------------------------------------

    @Test
    void moreThanTenPicturesAreRefusedAndNothingIsCreated() throws Exception {
        List<UUID> eleven = new ArrayList<>();
        for (int i = 0; i < 11; i++) {
            eleven.add(UUID.randomUUID());
        }
        Map<String, Object> request = body("too many", sportId);
        request.put("mediaIds", eleven);

        send(post("/api/posts"), author, request).andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("POST_MEDIA_LIMIT"));
        assertThat(postRepository.count()).isZero();
    }

    @Test
    void rawUrlsADuplicateAndABroadcastPictureAreRefused() throws Exception {
        Map<String, Object> urls = body("by url", sportId);
        urls.put("mediaUrls", List.of("https://example.com/x.jpg"));
        send(post("/api/posts"), author, urls).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_MEDIA_NOT_ALLOWED"));

        UUID same = UUID.randomUUID();
        Map<String, Object> duplicate = body("twice", sportId);
        duplicate.put("mediaIds", List.of(same, same));
        send(post("/api/posts"), author, duplicate).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_MEDIA_NOT_ALLOWED"));
        assertThat(postRepository.count()).isZero();
    }

    @Test
    void anotherUsersPictureAnUnconfirmedOneAndAnAlreadyUsedOneAreRefusedByTheMediaModule() throws Exception {
        UUID theirs = confirmedPicture(stranger, "POST_PUBLIC");
        send(post("/api/posts"), author, body("stolen", sportId, theirs)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));

        UUID mine = confirmedPicture(author, "POST_PUBLIC");
        createPost(author, body("first", sportId, mine));
        send(post("/api/posts"), author, body("second", sportId, mine)).andExpect(status().isConflict());
        assertThat(postRepository.count()).as("only the first post exists").isEqualTo(1);
    }

    // ---- the bucket follows the post ------------------------------------------------------------------------------------------------

    @Test
    void aPictureUploadedForTheOtherAudienceIsMovedAtSave() throws Exception {
        UUID privatelyUploaded = confirmedPicture(author, "POST_PRIVATE");
        assertThat(mediaRepository.findById(privatelyUploaded).orElseThrow().getBucket()).isEqualTo(MediaBucket.PRIVATE);

        long postId = createPost(author, body("sport post", sportId, privatelyUploaded));

        Media row = mediaRepository.findById(privatelyUploaded).orElseThrow();
        assertThat(row.getBucket()).isEqualTo(MediaBucket.PUBLIC);
        assertThat(row.getCleanupBucket()).isEqualTo(MediaBucket.PRIVATE);
        assertThat(row.getStatus()).isEqualTo(MediaStatus.ATTACHED);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + privatelyUploaded + "/full.webp")).isNotNull();
        assertThat(readPost(stranger, postId).at("/data/media")).hasSize(1);
    }

    @Test
    void aSportChangeThatFlipsTheAudienceMovesThePicturesBothWays() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        long postId = createPost(author, body("public first", sportId, a));
        assertThat(mediaRepository.findById(a).orElseThrow().getBucket()).isEqualTo(MediaBucket.PUBLIC);

        // the sport is removed: the audience becomes author and friends
        send(put("/api/posts/{id}", postId), author, body("now private", null)).andExpect(status().isOk());

        Media priv = mediaRepository.findById(a).orElseThrow();
        assertThat(priv.getBucket()).isEqualTo(MediaBucket.PRIVATE);
        assertThat(priv.getCleanupBucket()).as("the public copies wait for the sweep").isEqualTo(MediaBucket.PUBLIC);
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + a + "/full.webp")).isNotNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + a + "/full.webp")).as("still there inside the grace").isNotNull();
        // A21: the post has no sport now, so a stranger cannot read it; a friend reads it with its picture
        mockMvc.perform(get("/api/posts/{id}", postId).header("Authorization", bearer(stranger))).andExpect(status().isForbidden());
        assertThat(readPost(friend, postId).at("/data/media")).hasSize(1);

        // the sport comes back: public again
        send(put("/api/posts/{id}", postId), author, body("public again", otherSportId)).andExpect(status().isOk());

        Media back = mediaRepository.findById(a).orElseThrow();
        assertThat(back.getBucket()).isEqualTo(MediaBucket.PUBLIC);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + a + "/full.webp")).isNotNull();
        assertThat(readPost(stranger, postId).at("/data/media")).hasSize(1);
    }

    @Test
    void aMoveThatFailsRefusesTheEditAndChangesNothing() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        long postId = createPost(author, body("public", sportId, a));
        storage.delete(PUBLIC_BUCKET, "m/" + a + "/full.webp"); // the store lost an object, so the copy cannot be read

        send(put("/api/posts/{id}", postId), author, body("try to go private", null))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_STORAGE_UNAVAILABLE"));

        assertThat(postRepository.findById(postId).orElseThrow().getSportId()).as("the post is as it was").isEqualTo(sportId);
        assertThat(mediaRepository.findById(a).orElseThrow().getBucket()).isEqualTo(MediaBucket.PUBLIC);
    }

    // ---- edit and delete ----------------------------------------------------------------------------------------------------------

    @Test
    void anEditAddsRemovesAndReordersAndALeftOutListLeavesThemAlone() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        UUID b = confirmedPicture(author, "POST_PUBLIC");
        UUID c = confirmedPicture(author, "POST_PUBLIC");
        long postId = createPost(author, body("three", sportId, a, b));

        send(put("/api/posts/{id}", postId), author, body("swap", sportId, c, a)).andExpect(status().isOk());

        JsonNode media = readPost(author, postId).at("/data/media");
        assertThat(media).hasSize(2);
        assertThat(media.get(0).at("/mediaUrl").asText()).contains("/m/" + c + "/");
        assertThat(media.get(1).at("/mediaUrl").asText()).contains("/m/" + a + "/");
        assertThat(mediaRepository.findById(b).orElseThrow().getStatus()).as("the removed picture is released").isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(c).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);

        Map<String, Object> textOnly = new LinkedHashMap<>();
        textOnly.put("content", "text only edit");
        textOnly.put("sportId", sportId);
        send(put("/api/posts/{id}", postId), author, textOnly).andExpect(status().isOk());
        assertThat(readPost(author, postId).at("/data/media")).as("no mediaIds in the request: pictures untouched").hasSize(2);

        Map<String, Object> none = body("no pictures", sportId);
        none.put("mediaIds", List.of());
        send(put("/api/posts/{id}", postId), author, none).andExpect(status().isOk());
        assertThat(readPost(author, postId).at("/data/media")).isEmpty();
        assertThat(mediaRepository.findById(a).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(c).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
    }

    @Test
    void anEditByAnotherUserIsRefusedAsBeforeAndTouchesNoPicture() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        long postId = createPost(author, body("mine", sportId, a));

        send(put("/api/posts/{id}", postId), stranger, body("hijack", null)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("POST_EDIT_FORBIDDEN"));

        assertThat(mediaRepository.findById(a).orElseThrow().getBucket()).isEqualTo(MediaBucket.PUBLIC);
        assertThat(mediaRepository.findById(a).orElseThrow().getCleanupBucket()).isNull();
    }

    @Test
    void deletingAPostReleasesItsPictures() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        UUID b = confirmedPicture(author, "POST_PUBLIC");
        long postId = createPost(author, body("to delete", sportId, a, b));

        mockMvc.perform(delete("/api/posts/{id}", postId).header("Authorization", bearer(author))).andExpect(status().isOk());

        assertThat(mediaRepository.findById(a).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(b).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
    }

    // ---- helpers ------------------------------------------------------------------------------------------------------------------

    // ---- a post with pictures and no text -------------------------------------------------------------------------------------------

    @Test
    void aPostWithPicturesAndNoTextIsCreatedAndShownButOneWithNeitherIsRefused() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        Map<String, Object> pictureOnly = body("", sportId, a);
        long postId = createPost(author, pictureOnly);

        JsonNode read = readPost(author, postId);
        assertThat(read.at("/data/content").asText()).isEmpty();
        assertThat(read.at("/data/media")).hasSize(1);

        Map<String, Object> noText = body(null, sportId, confirmedPicture(author, "POST_PUBLIC"));
        noText.remove("content");
        createPost(author, noText);

        long before = postRepository.count();
        Map<String, Object> neither = body("   ", sportId);
        send(post("/api/posts"), author, neither).andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("POST_CONTENT_REQUIRED"));
        Map<String, Object> emptyList = body("", sportId);
        emptyList.put("mediaIds", List.of());
        send(post("/api/posts"), author, emptyList).andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("POST_CONTENT_REQUIRED"));
        assertThat(postRepository.count()).isEqualTo(before);
    }

    @Test
    void anEditMayClearTheTextOnlyWhileThePostKeepsAPicture() throws Exception {
        UUID a = confirmedPicture(author, "POST_PUBLIC");
        long postId = createPost(author, body("with text", sportId, a));

        Map<String, Object> clearText = new LinkedHashMap<>();
        clearText.put("content", "");
        clearText.put("sportId", sportId);
        send(put("/api/posts/{id}", postId), author, clearText).andExpect(status().isOk());
        assertThat(readPost(author, postId).at("/data/content").asText()).isEmpty();

        Map<String, Object> clearBoth = body("", sportId);
        clearBoth.put("mediaIds", List.of());
        send(put("/api/posts/{id}", postId), author, clearBoth).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_CONTENT_REQUIRED"));
        assertThat(readPost(author, postId).at("/data/media")).as("a refused edit changes nothing").hasSize(1);
    }

    private Map<String, Object> body(String content, Long sport, UUID... mediaIds) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("content", content);
        map.put("visibility", "public");
        if (sport != null) {
            map.put("sportId", sport);
        }
        if (mediaIds.length > 0) {
            map.put("mediaIds", List.of(mediaIds));
        }
        return map;
    }

    private ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder builder, UUID user,
                               Map<String, Object> request) throws Exception {
        return mockMvc.perform(builder.header("Authorization", bearer(user)).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)));
    }

    private long createPost(UUID user, Map<String, Object> request) throws Exception {
        var result = send(post("/api/posts"), user, request).andReturn().getResponse();
        assertThat(result.getStatus()).as(result.getContentAsString()).isEqualTo(201);
        String response = result.getContentAsString();
        return Long.parseLong(objectMapper.readTree(response).at("/data/id").asText());
    }

    private JsonNode readPost(UUID viewer, long postId) throws Exception {
        var builder = get("/api/posts/{id}", postId);
        if (viewer != null) {
            builder = builder.header("Authorization", bearer(viewer));
        }
        String response = mockMvc.perform(builder).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(response);
    }

    /** Upload URL, a real PUT and confirm for a picture of the given purpose; returns its id (status READY). */
    private UUID confirmedPicture(UUID user, String purpose) throws Exception {
        byte[] bytes = encode(picture(1600, 1000));
        JsonNode upload = objectMapper.readTree(mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"" + purpose + "\",\"contentType\":\"image/jpeg\",\"sizeBytes\":" + bytes.length + "}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(upload.at("/data/uploadUrl").asText()))
                .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes));
        upload.at("/data/headers").fields().forEachRemaining(header -> request.header(header.getKey(), header.getValue().asText()));
        if (!upload.at("/data/headers").has("content-type") && !upload.at("/data/headers").has("Content-Type")) {
            request.header("Content-Type", "image/jpeg");
        }
        assertThat(http.send(request.build(), HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        return id;
    }

    private static BufferedImage picture(int width, int height) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        graphics.setPaint(new GradientPaint(0, 0, Color.RED, width, height, Color.BLUE));
        graphics.fillRect(0, 0, width, height);
        graphics.dispose();
        return image;
    }

    private static byte[] encode(BufferedImage image) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (!ImageIO.write(image, "jpeg", out)) {
            throw new IllegalStateException("no jpeg writer");
        }
        return out.toByteArray();
    }
}
