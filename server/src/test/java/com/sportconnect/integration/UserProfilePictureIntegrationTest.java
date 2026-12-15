package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.user.api.dto.UpdateProfileRequest;
import com.sportconnect.user.api.service.UserService;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * U30 end to end: a user's avatar and cover are set from an uploaded {@code mediaId}. A real upload to a real S3 server (the dev MinIO
 * image), a real confirm, then {@code PUT /api/users/{id}/profile} through the real filter chain, real service wiring, the database
 * round-trip and {@code GlobalExceptionHandler}.
 *
 * <p>Proven here: the happy path (the CDN URL is stored, returned and really serves a WebP), replace and remove release the old
 * picture, another owner's id and a raw foreign URL are refused, a failure later in the same save undoes the claim (a real
 * transaction), and a deactivated caller never reaches the media module. The two-thread race of the row lock is
 * {@link UserProfilePicturePostgresRaceTest} (real PostgreSQL). Not proven: Cloudflare R2 itself.
 */
class UserProfilePictureIntegrationTest extends RedisBaseIT {

    private static final String PUBLIC_BUCKET = "sc-media-public";
    private static final String PRIVATE_BUCKET = "sc-media-private";

    private static final GenericContainer<?> MINIO =
            new GenericContainer<>(DockerImageName.parse("bitnamilegacy/minio:2025.7.23-debian-12-r5"))
                    .withEnv("MINIO_ROOT_USER", "minioadmin")
                    .withEnv("MINIO_ROOT_PASSWORD", "minioadmin")
                    .withExposedPorts(9000)
                    .waitingFor(Wait.forHttp("/minio/health/live").forPort(9000).forStatusCode(200)
                            .withStartupTimeout(Duration.ofSeconds(120)));

    static {
        MINIO.start();
        try {
            for (String bucket : List.of(PUBLIC_BUCKET, PRIVATE_BUCKET)) {
                MINIO.execInContainer("sh", "-c", "/opt/bitnami/minio-client/bin/mc alias set local http://localhost:9000 minioadmin "
                        + "minioadmin >/dev/null && /opt/bitnami/minio-client/bin/mc mb --ignore-existing local/" + bucket);
            }
            // the public bucket is read without a signature (in production: the cdn. domain; in dev: the compose minio-init does this)
            MINIO.execInContainer("sh", "-c", "/opt/bitnami/minio-client/bin/mc alias set local http://localhost:9000 minioadmin "
                    + "minioadmin >/dev/null && /opt/bitnami/minio-client/bin/mc anonymous set download local/" + PUBLIC_BUCKET);
        } catch (Exception e) {
            throw new IllegalStateException("Could not create the test buckets", e);
        }
    }

    @DynamicPropertySource
    static void mediaProperties(DynamicPropertyRegistry registry) {
        String endpoint = "http://" + MINIO.getHost() + ":" + MINIO.getMappedPort(9000);
        registry.add("app.media.endpoint", () -> endpoint);
        registry.add("app.media.public-base-url", () -> endpoint + "/" + PUBLIC_BUCKET);
    }

    @Autowired
    private MediaRepository mediaRepository;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private UserService userService;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void cleanRows() {
        mediaRepository.deleteAll();
    }

    // ---- set, replace, remove -----------------------------------------------------------------------------------------------------

    @Test
    void anUploadedAvatarAndCoverAreStoredWithTheirCdnUrlsAndReallyServeWebp() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID avatar = confirmed(user, "USER_AVATAR");
        UUID cover = confirmed(user, "USER_COVER");

        saveProfile(user, user, "{\"avatarMediaId\":\"" + avatar + "\",\"coverMediaId\":\"" + cover + "\"}", true)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.endsWith("/" + PUBLIC_BUCKET + "/m/" + avatar + "/full.webp")))
                .andExpect(jsonPath("$.data.coverUrl").value(org.hamcrest.Matchers.endsWith("/" + PUBLIC_BUCKET + "/m/" + cover + "/full.webp")));

        assertThat(statusOf(avatar)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(statusOf(cover)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(user, "avatar_media_id")).isEqualTo(avatar);
        assertThat(column(user, "cover_media_id")).isEqualTo(cover);

        String url = jdbc.queryForObject("SELECT avatar_url FROM users WHERE id = ?", String.class, user);
        HttpResponse<byte[]> served = http.send(HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(served.statusCode()).as("the stored URL needs no signature").isEqualTo(200);
        assertThat(new String(served.body(), 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");
    }

    @Test
    void replacingThePictureReleasesTheOldOneAndRemovingReleasesTheCurrentOne() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID first = confirmed(user, "USER_AVATAR");
        saveProfile(user, user, "{\"avatarMediaId\":\"" + first + "\"}", true).andExpect(status().isOk());

        UUID second = confirmed(user, "USER_AVATAR");
        saveProfile(user, user, "{\"avatarMediaId\":\"" + second + "\"}", true)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/m/" + second + "/")));
        assertThat(statusOf(first)).isEqualTo(MediaStatus.RELEASED);
        assertThat(statusOf(second)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(user, "avatar_media_id")).isEqualTo(second);

        saveProfile(user, user, "{\"removeAvatar\":true}", true)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").doesNotExist());
        assertThat(statusOf(second)).isEqualTo(MediaStatus.RELEASED);
        assertThat(column(user, "avatar_media_id")).isNull();
        assertThat(jdbc.queryForObject("SELECT avatar_url FROM users WHERE id = ?", String.class, user)).isNull();
    }

    @Test
    void anEditThatEchoesTheStoredUrlAndSendsNoPictureKeepsTheAttachedPicture() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID avatar = confirmed(user, "USER_AVATAR");
        saveProfile(user, user, "{\"avatarMediaId\":\"" + avatar + "\"}", true).andExpect(status().isOk());
        String stored = jdbc.queryForObject("SELECT avatar_url FROM users WHERE id = ?", String.class, user);

        saveProfile(user, user, "{\"bio\":\"hello\",\"avatarUrl\":\"" + stored + "\"}", true).andExpect(status().isOk());
        saveProfile(user, user, "{\"avatarMediaId\":\"" + avatar + "\"}", true).andExpect(status().isOk());

        assertThat(statusOf(avatar)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(user, "avatar_media_id")).isEqualTo(avatar);
    }

    // ---- refusals -----------------------------------------------------------------------------------------------------------------

    @Test
    void anotherOwnersMediaIdIsNotFoundAndTheirPictureStaysUntouched() throws Exception {
        UUID owner = createUserWithRoles(true, "USER");
        UUID thief = createUserWithRoles(true, "USER");
        UUID picture = confirmed(owner, "USER_AVATAR");

        saveProfile(thief, thief, "{\"avatarMediaId\":\"" + picture + "\"}", true)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));

        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
        assertThat(column(thief, "avatar_media_id")).isNull();
    }

    @Test
    void aCoverPictureCannotBeUsedAsAnAvatar() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID cover = confirmed(user, "USER_COVER");

        saveProfile(user, user, "{\"avatarMediaId\":\"" + cover + "\"}", true)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        assertThat(statusOf(cover)).isEqualTo(MediaStatus.READY);
    }

    @Test
    void anUnconfirmedUploadIsNotReadyAndAGoneOneIsExpired() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        JsonNode pending = uploadUrl(user, "USER_AVATAR", png(100, 100).length);
        UUID pendingId = UUID.fromString(pending.at("/data/mediaId").asText());

        saveProfile(user, user, "{\"avatarMediaId\":\"" + pendingId + "\"}", true)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_READY"));

        UUID gone = confirmed(user, "USER_AVATAR");
        jdbc.update("UPDATE media SET status = 'RELEASED' WHERE id = ?", gone);
        saveProfile(user, user, "{\"avatarMediaId\":\"" + gone + "\"}", true)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_EXPIRED"));
        assertThat(column(user, "avatar_media_id")).isNull();
    }

    @Test
    void aRawUrlThatIsNotTheStoredOneIsRefusedAndNothingIsSaved() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        saveProfile(user, user, "{\"bio\":\"changed\",\"avatarUrl\":\"https://evil.example/x.png\"}", true)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_RAW_URL_NOT_ALLOWED"));
        saveProfile(user, user, "{\"coverUrl\":\"https://evil.example/c.png\"}", true)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_RAW_URL_NOT_ALLOWED"));

        assertThat(jdbc.queryForObject("SELECT bio FROM users WHERE id = ?", String.class, user)).isNull();
    }

    @Test
    void aMediaIdTogetherWithTheRemoveFlagIsAConflictAndClaimsNothing() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID picture = confirmed(user, "USER_AVATAR");

        saveProfile(user, user, "{\"avatarMediaId\":\"" + picture + "\",\"removeAvatar\":true}", true)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_CHANGE_CONFLICT"));
        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
    }

    @Test
    void aFailureLaterInTheSameSaveUndoesTheClaimAndTheRelease() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID first = confirmed(user, "USER_AVATAR");
        saveProfile(user, user, "{\"avatarMediaId\":\"" + first + "\"}", true).andExpect(status().isOk());
        UUID second = confirmed(user, "USER_AVATAR");

        // the picture is applied first, then the height is refused: the whole save must roll back, claim and release included
        saveProfile(user, user, "{\"avatarMediaId\":\"" + second + "\",\"heightCm\":10}", true)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("HEIGHT_OUT_OF_RANGE"));

        assertThat(statusOf(second)).as("claim undone").isEqualTo(MediaStatus.READY);
        assertThat(statusOf(first)).as("release undone").isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(user, "avatar_media_id")).isEqualTo(first);
    }

    // ---- account lifecycle ---------------------------------------------------------------------------------------------------------

    @Test
    void aDeactivatedCallerNeverReachesTheMediaModule() throws Exception {
        UUID active = createUserWithRoles(true, "USER");
        UUID picture = confirmed(active, "USER_AVATAR");
        UUID gone = createUserWithRoles(false, "USER");

        // the request filter refuses the token ...
        saveProfile(gone, gone, "{\"avatarMediaId\":\"" + picture + "\"}", true).andExpect(status().isUnauthorized());
        // ... and the service refuses on its own when the filter is bypassed (the lock path checks the active flag too)
        UpdateProfileRequest request = UpdateProfileRequest.builder().avatarMediaId(picture).build();
        org.junit.jupiter.api.Assertions.assertThrows(ResourceNotFoundException.class,
                () -> userService.updateProfile(gone, gone, request));

        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
        assertThat(column(gone, "avatar_media_id")).isNull();
    }

    // ---- helpers ------------------------------------------------------------------------------------------------------------------

    private ResultActions saveProfile(UUID caller, UUID target, String json, boolean withToken) throws Exception {
        var request = put("/api/users/{id}/profile", target).contentType(MediaType.APPLICATION_JSON).content(json);
        if (withToken) {
            request.header("Authorization", bearer(caller));
        } else {
            authenticateAs(caller);
        }
        return mockMvc.perform(request);
    }

    private MediaStatus statusOf(UUID mediaId) {
        return mediaRepository.findById(mediaId).orElseThrow().getStatus();
    }

    private UUID column(UUID userId, String column) {
        return jdbc.queryForObject("SELECT " + column + " FROM users WHERE id = ?", UUID.class, userId);
    }

    private UUID confirmed(UUID user, String purpose) throws Exception {
        byte[] png = png(300, 300);
        JsonNode upload = uploadUrl(user, purpose, png.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        uploadBytes(upload, png);
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        return id;
    }

    private JsonNode uploadUrl(UUID user, String purpose, long size) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"" + purpose + "\",\"contentType\":\"image/png\",\"sizeBytes\":" + size + "}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private void uploadBytes(JsonNode upload, byte[] body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(upload.at("/data/uploadUrl").asText()))
                .PUT(HttpRequest.BodyPublishers.ofByteArray(body));
        upload.at("/data/headers").fields().forEachRemaining(header -> request.header(header.getKey(), header.getValue().asText()));
        assertThat(http.send(request.build(), HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
    }

    private static byte[] png(int width, int height) throws Exception {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        graphics.setPaint(new GradientPaint(0, 0, Color.RED, width, height, Color.BLUE));
        graphics.fillRect(0, 0, width, height);
        graphics.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }
}
