package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.media.service.MediaSweepRunner;
import com.sportconnect.media.storage.MediaStorage;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * MEDIA-1 end to end: upload URL, a real PUT to a real S3 server (the dev MinIO image: the same API as R2), confirm (real WebP re-encode),
 * claim, release and the sweep, all through the real request pipeline, real Spring wiring and the database round-trip. The authorization
 * boundaries (another owner's id, a deactivated caller, no token) go through the real filter and {@code GlobalExceptionHandler}.
 *
 * <p>Proven here: the whole flow, the wire contract, that the custom SigV4 signer's private URLs are accepted by an S3 server, that raw
 * originals are never left in the public bucket, eviction at the limit, and every sweep rule. The sweep's row locking and the
 * two-thread races are on real PostgreSQL in {@link MediaPostgresRaceTest}. Not proven: Cloudflare R2 itself (the owner's live check,
 * {@code infra/scripts/verify-media-storage.mjs}).
 */
@TestPropertySource(properties = "app.media.max-unused-per-owner=3")
class MediaIntegrationTest extends RedisBaseIT {

    private static final String PUBLIC_BUCKET = MinioTestContainer.PUBLIC_BUCKET;
    private static final String PRIVATE_BUCKET = MinioTestContainer.PRIVATE_BUCKET;
    private static final String GPS_MARKER = "GPS-LATITUDE-10.77-LONGITUDE-106.70";

    @DynamicPropertySource
    static void mediaProperties(DynamicPropertyRegistry registry) {
        String endpoint = MinioTestContainer.endpoint();
        registry.add("app.media.endpoint", () -> endpoint);
        registry.add("app.media.public-base-url", () -> endpoint + "/" + PUBLIC_BUCKET);
    }

    @Autowired
    private MediaRepository mediaRepository;
    @Autowired
    private MediaService mediaService;
    @Autowired
    private MediaSweepRunner sweep;
    @Autowired
    private MediaStorage storage;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void cleanRows() {
        mediaRepository.deleteAll();
    }

    // ---- the whole flow ---------------------------------------------------------------------------------------------------------

    @Test
    void uploadThenConfirmWritesWebpVariantsDropsExifAndLeavesNoRawOriginal() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        byte[] jpeg = jpegWithGpsMarker(1200, 900);

        JsonNode upload = uploadUrl(user, "USER_AVATAR", "image/jpeg", jpeg.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        // the raw original goes to the PRIVATE bucket even though an avatar is public
        assertThat(upload.at("/data/uploadUrl").asText()).contains("/" + PRIVATE_BUCKET + "/incoming/" + id);
        assertThat(put(upload, jpeg, "image/jpeg").statusCode()).isEqualTo(200);
        assertThat(storage.head(PRIVATE_BUCKET, "incoming/" + id)).isNotNull();

        MvcResult confirmed = mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("READY"))
                .andExpect(jsonPath("$.data.width").value(256))
                .andExpect(jsonPath("$.data.height").value(192))
                .andReturn();
        assertThat(confirmed.getResponse().getContentAsString()).contains("READY");

        byte[] full = storage.get(PUBLIC_BUCKET, "m/" + id + "/full.webp");
        byte[] thumb = storage.get(PUBLIC_BUCKET, "m/" + id + "/thumb.webp");
        assertThat(new String(full, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("RIFF");
        assertThat(new String(full, 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");
        assertThat(thumb.length).isLessThan(full.length);
        assertThat(new String(full, StandardCharsets.ISO_8859_1)).doesNotContain("GPS-LATITUDE");
        assertThat(storage.head(PRIVATE_BUCKET, "incoming/" + id)).as("the raw upload is deleted").isNull();
        assertThat(mediaRepository.findById(id).orElseThrow().getStatus()).isEqualTo(MediaStatus.READY);

        // a second confirm is the same success
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("READY"));
    }

    @Test
    void aGroupPictureIsPrivateAndItsSignedUrlIsAcceptedByTheStoreWhileTheBareUrlIsNot() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        byte[] png = png(900, 300);
        JsonNode upload = uploadUrl(user, "GROUP_COVER", "image/png", png.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        put(upload, png, "image/png");
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());

        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/full.webp")).isNotNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).as("never in the public bucket").isNull();

        String signed = mediaService.getUrls(List.of(id)).get(id);
        HttpResponse<byte[]> withSignature = http.send(HttpRequest.newBuilder(URI.create(signed)).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(withSignature.statusCode()).isEqualTo(200);
        assertThat(new String(withSignature.body(), 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");
        assertThat(mediaService.getUrls(List.of(id)).get(id)).as("the same text within the hour, so it caches").isEqualTo(signed);

        String bare = signed.substring(0, signed.indexOf('?'));
        assertThat(http.send(HttpRequest.newBuilder(URI.create(bare)).GET().build(), HttpResponse.BodyHandlers.discarding())
                .statusCode()).isEqualTo(403);
        String tampered = signed.replace("full.webp", "thumb.webp");
        assertThat(http.send(HttpRequest.newBuilder(URI.create(tampered)).GET().build(), HttpResponse.BodyHandlers.discarding())
                .statusCode()).as("a signature does not carry over to another object").isEqualTo(403);
    }

    @Test
    void aFundQrKeepsTheWholePictureAt800InThePrivateBucketAndCanBeClaimed() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        byte[] png = png(1600, 800);
        JsonNode upload = uploadUrl(user, "GROUP_FUND_QR", "image/png", png.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        put(upload, png, "image/png");

        // MEDIA-4: the whole picture, longest side 800, ratio kept (a cover would be cropped by the client, an avatar 256)
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("READY"))
                .andExpect(jsonPath("$.data.width").value(800))
                .andExpect(jsonPath("$.data.height").value(400));

        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/full.webp")).isNotNull();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/thumb.webp")).isNotNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).as("never in the public bucket").isNull();

        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.NotFoundException.class,
                () -> mediaService.claim(id, user, MediaPurpose.GROUP_AVATAR)).getErrorCode())
                .as("another purpose looks like no such picture").isEqualTo("MEDIA_NOT_FOUND");
        mediaService.claim(id, user, MediaPurpose.GROUP_FUND_QR);
        assertThat(mediaRepository.findById(id).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
        assertThat(mediaService.getUrls(List.of(id))).containsKey(id);
    }

    @Test
    void claimAttachesOnceAndNameTheReasonWhenItCannot() throws Exception {
        UUID owner = createUserWithRoles(true, "USER");
        UUID stranger = createUserWithRoles(true, "USER");
        UUID id = confirmedAvatar(owner);

        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.NotFoundException.class,
                () -> mediaService.claim(id, stranger, MediaPurpose.USER_AVATAR)).getErrorCode()).isEqualTo("MEDIA_NOT_FOUND");
        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.NotFoundException.class,
                () -> mediaService.claim(id, owner, MediaPurpose.GROUP_AVATAR)).getErrorCode())
                .as("another purpose looks like no such picture").isEqualTo("MEDIA_NOT_FOUND");

        mediaService.claim(id, owner, MediaPurpose.USER_AVATAR);
        assertThat(mediaRepository.findById(id).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.ConflictException.class,
                () -> mediaService.claim(id, owner, MediaPurpose.USER_AVATAR)).getErrorCode()).isEqualTo("MEDIA_ALREADY_USED");

        mediaService.release(id);
        assertThat(mediaRepository.findById(id).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.ConflictException.class,
                () -> mediaService.claim(id, owner, MediaPurpose.USER_AVATAR)).getErrorCode()).isEqualTo("MEDIA_EXPIRED");
        assertThat(mediaService.getUrls(List.of(id))).as("a released picture has no URL").isEmpty();
    }

    @Test
    void aPictureThatWasNeverConfirmedCannotBeClaimed() throws Exception {
        UUID owner = createUserWithRoles(true, "USER");
        UUID id = UUID.fromString(uploadUrl(owner, "USER_AVATAR", "image/png", 100).at("/data/mediaId").asText());

        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.BadRequestException.class,
                () -> mediaService.claim(id, owner, MediaPurpose.USER_AVATAR)).getErrorCode()).isEqualTo("MEDIA_NOT_READY");
    }

    // ---- refusals through the real pipeline -------------------------------------------------------------------------------------

    @Test
    void notAPictureIsRefusedAtConfirmWithTheReasonAndStaysPending() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        byte[] notAnImage = "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8);
        JsonNode upload = uploadUrl(user, "USER_AVATAR", "image/png", notAnImage.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        put(upload, notAnImage, "image/png");

        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_INVALID_IMAGE"));

        assertThat(mediaRepository.findById(id).orElseThrow().getStatus()).isEqualTo(MediaStatus.PENDING);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).isNull();
    }

    @Test
    void aTypeThatIsNotAllowedAndAFileThatIsTooLargeAreRefusedBeforeAnyRowExists() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"USER_AVATAR\",\"contentType\":\"image/gif\",\"sizeBytes\":1000}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("MEDIA_TYPE_NOT_ALLOWED"));
        mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"USER_AVATAR\",\"contentType\":\"image/png\",\"sizeBytes\":9999999}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("MEDIA_TOO_LARGE"));

        assertThat(mediaRepository.count()).isZero();
    }

    @Test
    void confirmBeforeTheFileArrivedIsMediaNotUploaded() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID id = UUID.fromString(uploadUrl(user, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText());

        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_UPLOADED"));
    }

    @Test
    void anotherUsersMediaIdAndAnUnknownIdAreBothNotFound() throws Exception {
        UUID owner = createUserWithRoles(true, "USER");
        UUID stranger = createUserWithRoles(true, "USER");
        UUID id = UUID.fromString(uploadUrl(owner, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText());

        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(stranger)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        mockMvc.perform(post("/api/media/{id}/confirm", UUID.randomUUID()).header("Authorization", bearer(stranger)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
    }

    @Test
    void noTokenIsRefused() throws Exception {
        mockMvc.perform(post("/api/media/upload-url").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"USER_AVATAR\",\"contentType\":\"image/png\",\"sizeBytes\":1000}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/media/{id}/confirm", UUID.randomUUID())).andExpect(status().isUnauthorized());
    }

    @Test
    void aDeactivatedCallerIsRefusedByTheRequestFilter() throws Exception {
        UUID gone = createUserWithRoles(false, "USER");

        mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(gone)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"USER_AVATAR\",\"contentType\":\"image/png\",\"sizeBytes\":1000}"))
                .andExpect(status().isUnauthorized());
        assertThat(mediaRepository.count()).isZero();
    }

    @Test
    void theControllersOwnGuardRefusesADeactivatedCallerEvenWhenTheFilterLetItThrough() throws Exception {
        UUID gone = createUserWithRoles(false, "USER");
        authenticateAs(gone);

        mockMvc.perform(post("/api/media/upload-url").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"USER_AVATAR\",\"contentType\":\"image/png\",\"sizeBytes\":1000}"))
                .andExpect(status().isUnauthorized());
        assertThat(mediaRepository.count()).isZero();
    }

    // ---- eviction -------------------------------------------------------------------------------------------------------------------

    @Test
    void theOldestUnusedUploadIsEvictedAtTheLimitAndItsOwnerIsToldToChooseAgain() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID first = UUID.fromString(uploadUrl(user, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText());
        UUID second = UUID.fromString(uploadUrl(user, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText());
        UUID third = UUID.fromString(uploadUrl(user, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText());
        setCreatedAt(first, OffsetDateTime.now().minusMinutes(30));
        setCreatedAt(second, OffsetDateTime.now().minusMinutes(20));
        setCreatedAt(third, OffsetDateTime.now().minusMinutes(10));

        UUID fourth = UUID.fromString(uploadUrl(user, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText());

        Media evicted = mediaRepository.findById(first).orElseThrow();
        assertThat(evicted.getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(evicted.getFailureReason()).isEqualTo("EVICTED");
        assertThat(mediaRepository.findById(second).orElseThrow().getStatus()).isEqualTo(MediaStatus.PENDING);
        assertThat(mediaRepository.findById(fourth).orElseThrow().getStatus()).isEqualTo(MediaStatus.PENDING);
        mockMvc.perform(post("/api/media/{id}/confirm", first).header("Authorization", bearer(user)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("MEDIA_EXPIRED"));
    }

    @Test
    void anAttachedPictureIsNeverEvictedAndAnotherUsersUploadsDoNotCount() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID other = createUserWithRoles(true, "USER");
        UUID attached = confirmedAvatar(user);
        mediaService.claim(attached, user, MediaPurpose.USER_AVATAR);
        for (int i = 0; i < 3; i++) {
            uploadUrl(other, "USER_COVER", "image/png", 1000);
        }
        for (int i = 0; i < 3; i++) {
            uploadUrl(user, "USER_COVER", "image/png", 1000);
        }

        assertThat(mediaRepository.findById(attached).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
        assertThat(mediaRepository.countByOwnerUserIdAndPurposeAndStatusIn(other, MediaPurpose.USER_COVER, List.of(MediaStatus.PENDING)))
                .isEqualTo(3);
    }

    // ---- MEDIA-6: release one upload, and clean up when a composer starts empty --------------------------------------------------

    @Test
    void anOwnerReleasesAnUnusedUploadByIdAndARepeatChangesNothing() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID pending = UUID.fromString(uploadUrl(user, "POST_PUBLIC", "image/png", 1000).at("/data/mediaId").asText());
        UUID ready = confirmedPicture(user, "POST_PUBLIC", png(300, 300), "image/png");

        for (UUID id : List.of(pending, ready, pending)) {
            mockMvc.perform(delete("/api/media/{id}", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        }
        assertThat(mediaRepository.findById(pending).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(ready).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        mockMvc.perform(post("/api/media/{id}/confirm", ready).header("Authorization", bearer(user)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("MEDIA_EXPIRED"));
    }

    @Test
    void releasingAnAttachedPictureLeavesItAttachedAndAnotherUsersOrUnknownIdIsNotFound() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID stranger = createUserWithRoles(true, "USER");
        UUID attached = confirmedAvatar(user);
        mediaService.claim(attached, user, MediaPurpose.USER_AVATAR);
        UUID other = UUID.fromString(uploadUrl(user, "POST_PUBLIC", "image/png", 1000).at("/data/mediaId").asText());

        mockMvc.perform(delete("/api/media/{id}", attached).header("Authorization", bearer(user))).andExpect(status().isOk());
        assertThat(mediaRepository.findById(attached).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);

        mockMvc.perform(delete("/api/media/{id}", other).header("Authorization", bearer(stranger)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        mockMvc.perform(delete("/api/media/{id}", UUID.randomUUID()).header("Authorization", bearer(stranger)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        assertThat(mediaRepository.findById(other).orElseThrow().getStatus()).as("a stranger's call touches nothing").isEqualTo(MediaStatus.PENDING);
        mockMvc.perform(delete("/api/media/{id}", other)).andExpect(status().isUnauthorized());
    }

    @Test
    void releaseUnusedDropsTheCallersUnusedUploadsOfThatPurposeOnlyAndNeverAnAttachedOne() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID other = createUserWithRoles(true, "USER");
        UUID attached = confirmedAvatar(user);
        mediaService.claim(attached, user, MediaPurpose.USER_AVATAR);
        UUID oldPending = UUID.fromString(uploadUrl(user, "POST_PUBLIC", "image/png", 1000).at("/data/mediaId").asText());
        UUID oldReady = confirmedPicture(user, "POST_PUBLIC", png(300, 300), "image/png");
        UUID otherPurpose = UUID.fromString(uploadUrl(user, "POST_PRIVATE", "image/png", 1000).at("/data/mediaId").asText());
        UUID othersUpload = UUID.fromString(uploadUrl(other, "POST_PUBLIC", "image/png", 1000).at("/data/mediaId").asText());

        mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"POST_PUBLIC\",\"contentType\":\"image/png\",\"sizeBytes\":1000,\"releaseUnused\":true}"))
                .andExpect(status().isOk());

        assertThat(mediaRepository.findById(oldPending).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(oldReady).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(otherPurpose).orElseThrow().getStatus()).as("another purpose").isEqualTo(MediaStatus.PENDING);
        assertThat(mediaRepository.findById(othersUpload).orElseThrow().getStatus()).as("another user").isEqualTo(MediaStatus.PENDING);
        assertThat(mediaRepository.findById(attached).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
        assertThat(mediaRepository.countByOwnerUserIdAndPurposeAndStatusIn(user, MediaPurpose.POST_PUBLIC, List.of(MediaStatus.PENDING)))
                .as("only the new upload is left").isEqualTo(1);

        // without the flag nothing is released
        uploadUrl(user, "POST_PUBLIC", "image/png", 1000);
        assertThat(mediaRepository.countByOwnerUserIdAndPurposeAndStatusIn(user, MediaPurpose.POST_PUBLIC, List.of(MediaStatus.PENDING)))
                .isEqualTo(2);
    }

    // ---- MEDIA-5: post pictures ---------------------------------------------------------------------------------------------------

    @Test
    void aPostPictureIsHdAndGoesToTheBucketItsPurposeNames() throws Exception {
        UUID user = createUserWithRoles(true, "USER");

        UUID wide = confirmedPicture(user, "POST_PUBLIC", encode(picture(3000, 2000), "jpeg"), "image/jpeg");
        UUID tall = confirmedPicture(user, "POST_PRIVATE", encode(picture(1500, 3000), "jpeg"), "image/jpeg");

        // HD: the longest side is 1280 (full) and 480 (thumb), the whole picture, ratio kept
        Media wideRow = mediaRepository.findById(wide).orElseThrow();
        assertThat(wideRow.getWidth()).isEqualTo(1280);
        assertThat(wideRow.getHeight()).isEqualTo(853);
        Media tallRow = mediaRepository.findById(tall).orElseThrow();
        assertThat(tallRow.getWidth()).isEqualTo(640);
        assertThat(tallRow.getHeight()).isEqualTo(1280);
        assertThat(wideRow.getBucket()).isEqualTo(MediaBucket.PUBLIC);
        assertThat(tallRow.getBucket()).isEqualTo(MediaBucket.PRIVATE);

        assertThat(storage.head(PUBLIC_BUCKET, "m/" + wide + "/full.webp")).isNotNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + wide + "/thumb.webp")).isNotNull();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + wide + "/full.webp")).isNull();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + tall + "/full.webp")).isNotNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + tall + "/full.webp")).as("a private post picture is never public").isNull();
        assertThat(mediaService.getUrls(List.of(wide)).get(wide)).startsWith(MinioTestContainer.endpoint() + "/" + PUBLIC_BUCKET + "/");
        assertThat(mediaService.getUrls(List.of(tall)).get(tall)).contains("X-Amz-Signature");
    }

    @Test
    void theUploadCapIsCountedPerPurposeSoAnAvatarNeverEvictsAPostPicture() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        List<UUID> posts = new java.util.ArrayList<>();
        for (int i = 0; i < 3; i++) {
            posts.add(UUID.fromString(uploadUrl(user, "POST_PRIVATE", "image/jpeg", 1000).at("/data/mediaId").asText()));
        }
        List<UUID> avatars = new java.util.ArrayList<>();
        for (int i = 0; i < 3; i++) {
            avatars.add(UUID.fromString(uploadUrl(user, "USER_AVATAR", "image/png", 1000).at("/data/mediaId").asText()));
        }
        for (UUID id : posts) {
            assertThat(mediaRepository.findById(id).orElseThrow().getStatus())
                    .as("three avatar uploads must not evict a post picture").isEqualTo(MediaStatus.PENDING);
        }
        // the avatars are the OLDEST uploads of all, so an eviction that ignored the purpose would take one of them
        for (UUID avatar : avatars) {
            setCreatedAt(avatar, OffsetDateTime.now().minusMinutes(90));
        }
        setCreatedAt(posts.get(0), OffsetDateTime.now().minusMinutes(30));
        setCreatedAt(posts.get(1), OffsetDateTime.now().minusMinutes(20));
        setCreatedAt(posts.get(2), OffsetDateTime.now().minusMinutes(10));

        UUID fourth = UUID.fromString(uploadUrl(user, "POST_PRIVATE", "image/jpeg", 1000).at("/data/mediaId").asText());

        assertThat(mediaRepository.findById(posts.get(0)).orElseThrow().getStatus()).isEqualTo(MediaStatus.RELEASED);
        assertThat(mediaRepository.findById(posts.get(1)).orElseThrow().getStatus()).isEqualTo(MediaStatus.PENDING);
        assertThat(mediaRepository.findById(fourth).orElseThrow().getStatus()).isEqualTo(MediaStatus.PENDING);
        assertThat(mediaRepository.countByOwnerUserIdAndPurposeAndStatusIn(user, MediaPurpose.USER_AVATAR, List.of(MediaStatus.PENDING)))
                .as("and a post picture evicts only its own purpose").isEqualTo(3);
    }

    // ---- MEDIA-5: moving a picture between buckets ---------------------------------------------------------------------------------

    @Test
    void aPictureMovesToThePublicBucketAndTheSweepDeletesTheOldObjectsOnlyAfterTheGrace() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID id = confirmedPicture(user, "POST_PRIVATE", encode(picture(1600, 900), "jpeg"), "image/jpeg");
        mediaService.claim(id, user, MediaPurpose.POST_PRIVATE);
        byte[] fullBefore = storage.get(PRIVATE_BUCKET, "m/" + id + "/full.webp");
        byte[] thumbBefore = storage.get(PRIVATE_BUCKET, "m/" + id + "/thumb.webp");

        mediaService.changeBucket(id, user, true);

        Media moved = mediaRepository.findById(id).orElseThrow();
        assertThat(moved.getBucket()).isEqualTo(MediaBucket.PUBLIC);
        assertThat(moved.getCleanupBucket()).isEqualTo(MediaBucket.PRIVATE);
        assertThat(moved.getStatus()).as("the picture stays attached").isEqualTo(MediaStatus.ATTACHED);
        assertThat(moved.getPurpose()).as("the purpose is what it was uploaded for").isEqualTo(MediaPurpose.POST_PRIVATE);
        assertThat(storage.get(PUBLIC_BUCKET, "m/" + id + "/full.webp")).isEqualTo(fullBefore);
        assertThat(storage.get(PUBLIC_BUCKET, "m/" + id + "/thumb.webp")).isEqualTo(thumbBefore);
        String url = mediaService.getUrls(List.of(id)).get(id);
        assertThat(url).startsWith(MinioTestContainer.endpoint() + "/" + PUBLIC_BUCKET + "/");
        assertThat(http.send(HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode())
                .as("the CDN url works without a signature").isEqualTo(200);

        sweep.runOnce();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/full.webp")).as("inside the grace period nothing is deleted").isNotNull();
        assertThat(mediaRepository.findById(id).orElseThrow().getCleanupBucket()).isEqualTo(MediaBucket.PRIVATE);

        setStatusChangedAt(id, OffsetDateTime.now().minusMinutes(20));
        sweep.runOnce();

        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/full.webp")).isNull();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/thumb.webp")).isNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).as("the live objects stay").isNotNull();
        Media cleaned = mediaRepository.findById(id).orElseThrow();
        assertThat(cleaned.getCleanupBucket()).isNull();
        assertThat(cleaned.getStatus()).isEqualTo(MediaStatus.ATTACHED);
    }

    @Test
    void aPictureMovesToThePrivateBucketAndItsSignedUrlWorksWhileTheBareUrlDoesNot() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID id = confirmedPicture(user, "POST_PUBLIC", encode(picture(1000, 700), "jpeg"), "image/jpeg");
        mediaService.claim(id, user, MediaPurpose.POST_PUBLIC);

        mediaService.changeBucket(id, user, false);

        assertThat(mediaRepository.findById(id).orElseThrow().getBucket()).isEqualTo(MediaBucket.PRIVATE);
        String signed = mediaService.getUrls(List.of(id)).get(id);
        HttpResponse<byte[]> withSignature = http.send(HttpRequest.newBuilder(URI.create(signed)).GET().build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(withSignature.statusCode()).isEqualTo(200);
        assertThat(new String(withSignature.body(), 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");
        String bare = signed.substring(0, signed.indexOf('?'));
        assertThat(http.send(HttpRequest.newBuilder(URI.create(bare)).GET().build(), HttpResponse.BodyHandlers.discarding())
                .statusCode()).isEqualTo(403);

        setStatusChangedAt(id, OffsetDateTime.now().minusMinutes(20));
        sweep.runOnce();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).as("the public copy is gone after the grace").isNull();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/full.webp")).isNotNull();
    }

    @Test
    void aPictureMovedAwayAndStraightBackKeepsItsObjectsAndTheSweepDeletesTheRightBucket() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID id = confirmedPicture(user, "POST_PRIVATE", encode(picture(1200, 800), "jpeg"), "image/jpeg");
        mediaService.claim(id, user, MediaPurpose.POST_PRIVATE);

        mediaService.changeBucket(id, user, true);
        mediaService.changeBucket(id, user, false);

        Media row = mediaRepository.findById(id).orElseThrow();
        assertThat(row.getBucket()).isEqualTo(MediaBucket.PRIVATE);
        assertThat(row.getCleanupBucket()).as("the cleanup always names the bucket just left").isEqualTo(MediaBucket.PUBLIC);

        setStatusChangedAt(id, OffsetDateTime.now().minusMinutes(20));
        sweep.runOnce();

        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/full.webp")).as("the live bucket is never swept").isNotNull();
        assertThat(storage.head(PRIVATE_BUCKET, "m/" + id + "/thumb.webp")).isNotNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).isNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/thumb.webp")).isNull();
    }

    @Test
    void aMoveSuspendsTheCallersTransactionSoItIsCommittedEvenWhenTheCallerRollsBack() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID id = confirmedPicture(user, "POST_PRIVATE", encode(picture(900, 600), "jpeg"), "image/jpeg");

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            mediaService.changeBucket(id, user, true);
            status.setRollbackOnly();
        });

        assertThat(mediaRepository.findById(id).orElseThrow().getBucket())
                .as("the move ran in its own transaction: the caller's rollback does not undo it").isEqualTo(MediaBucket.PUBLIC);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).isNotNull();
    }

    @Test
    void changeBucketRefusesAnotherOwnersPictureAndOneThatIsNotConfirmed() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID other = createUserWithRoles(true, "USER");
        UUID confirmed = confirmedPicture(user, "POST_PRIVATE", encode(picture(500, 500), "jpeg"), "image/jpeg");
        UUID pending = UUID.fromString(uploadUrl(user, "POST_PRIVATE", "image/jpeg", 1000).at("/data/mediaId").asText());

        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.NotFoundException.class,
                () -> mediaService.changeBucket(confirmed, other, true)).getErrorCode()).isEqualTo("MEDIA_NOT_FOUND");
        assertThat(org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.BadRequestException.class,
                () -> mediaService.changeBucket(pending, user, true)).getErrorCode()).isEqualTo("MEDIA_NOT_READY");
        assertThat(mediaRepository.findById(confirmed).orElseThrow().getBucket()).isEqualTo(MediaBucket.PRIVATE);
    }

    // ---- the sweep ------------------------------------------------------------------------------------------------------------------

    @Test
    void theSweepDeletesAnEvictedUploadsObjectsAndMarksItDeleted() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        byte[] png = png(100, 100);
        JsonNode upload = uploadUrl(user, "USER_AVATAR", "image/png", png.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        put(upload, png, "image/png");
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        mediaService.claim(id, user, MediaPurpose.USER_AVATAR);
        mediaService.release(id);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).isNotNull();

        sweep.runOnce();

        Media swept = mediaRepository.findById(id).orElseThrow();
        assertThat(swept.getStatus()).isEqualTo(MediaStatus.DELETED);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/full.webp")).isNull();
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + id + "/thumb.webp")).isNull();
    }

    @Test
    void theSweepExpiresStaleUploadsAndUnattachedPicturesButNeverTouchesAnAttachedOneOrAYoungOne() throws Exception {
        // one user per picture: the per-owner limit of this test class is 3 and must not evict anything here
        byte[] png = png(100, 100);

        UUID stalePending = uploadedNotConfirmed(createUserWithRoles(true, "USER"), png);
        UUID freshPending = uploadedNotConfirmed(createUserWithRoles(true, "USER"), png);
        UUID staleReady = confirmedAvatar(createUserWithRoles(true, "USER"));
        UUID freshReady = confirmedAvatar(createUserWithRoles(true, "USER"));
        UUID attachedOwner = createUserWithRoles(true, "USER");
        UUID attached = confirmedAvatar(attachedOwner);
        mediaService.claim(attached, attachedOwner, MediaPurpose.USER_AVATAR);
        setStatusChangedAt(stalePending, OffsetDateTime.now().minusMinutes(61));
        setStatusChangedAt(staleReady, OffsetDateTime.now().minusHours(25));
        setStatusChangedAt(attached, OffsetDateTime.now().minusDays(400));

        sweep.runOnce();

        assertThat(mediaRepository.findById(stalePending).orElseThrow().getStatus()).isEqualTo(MediaStatus.DELETED);
        assertThat(mediaRepository.findById(stalePending).orElseThrow().getFailureReason()).isEqualTo("EXPIRED");
        assertThat(storage.head(PRIVATE_BUCKET, "incoming/" + stalePending)).isNull();
        assertThat(mediaRepository.findById(staleReady).orElseThrow().getStatus()).isEqualTo(MediaStatus.DELETED);
        assertThat(mediaRepository.findById(staleReady).orElseThrow().getFailureReason()).isEqualTo("NEVER_ATTACHED");
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + staleReady + "/full.webp")).isNull();
        assertThat(mediaRepository.findById(freshPending).orElseThrow().getStatus()).isEqualTo(MediaStatus.PENDING);
        assertThat(storage.head(PRIVATE_BUCKET, "incoming/" + freshPending)).isNotNull();
        assertThat(mediaRepository.findById(freshReady).orElseThrow().getStatus()).isEqualTo(MediaStatus.READY);
        assertThat(mediaRepository.findById(attached).orElseThrow().getStatus()).isEqualTo(MediaStatus.ATTACHED);
        assertThat(storage.head(PUBLIC_BUCKET, "m/" + attached + "/full.webp")).isNotNull();
    }

    @Test
    void theSweepPurgesFinishedRowsOnlyAfterNinetyDays() throws Exception {
        UUID user = createUserWithRoles(true, "USER");
        UUID old = uploadedNotConfirmed(user, png(50, 50));
        UUID recent = uploadedNotConfirmed(user, png(50, 50));
        setStatusChangedAt(old, OffsetDateTime.now().minusMinutes(61));
        sweep.runOnce();
        assertThat(mediaRepository.findById(old).orElseThrow().getStatus()).isEqualTo(MediaStatus.DELETED);
        setStatusChangedAt(old, OffsetDateTime.now().minusDays(91));
        jdbc.update("UPDATE media SET status = 'DELETED', status_changed_at = ? WHERE id = ?", OffsetDateTime.now().minusDays(10), recent);

        sweep.runOnce();

        assertThat(mediaRepository.findById(old)).as("a DELETED row past 90 days is purged").isEmpty();
        assertThat(mediaRepository.findById(recent)).as("a DELETED row of 10 days stays").isPresent();
    }

    // ---- helpers --------------------------------------------------------------------------------------------------------------------

    private JsonNode uploadUrl(UUID user, String purpose, String contentType, long size) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"" + purpose + "\",\"contentType\":\"" + contentType + "\",\"sizeBytes\":" + size + "}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    /** PUTs the bytes to the presigned URL with the headers the response says the signature covers. */
    private HttpResponse<String> put(JsonNode upload, byte[] body, String contentType) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(upload.at("/data/uploadUrl").asText()))
                .PUT(HttpRequest.BodyPublishers.ofByteArray(body));
        JsonNode headers = upload.at("/data/headers");
        headers.fields().forEachRemaining(header -> request.header(header.getKey(), header.getValue().asText()));
        if (!headers.has("content-type") && !headers.has("Content-Type")) {
            request.header("Content-Type", contentType);
        }
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private UUID uploadedNotConfirmed(UUID user, byte[] png) throws Exception {
        JsonNode upload = uploadUrl(user, "USER_AVATAR", "image/png", png.length);
        put(upload, png, "image/png");
        return UUID.fromString(upload.at("/data/mediaId").asText());
    }

    /** Upload URL, a real PUT and confirm for a picture of the given purpose; returns its id (status READY). */
    private UUID confirmedPicture(UUID user, String purpose, byte[] bytes, String contentType) throws Exception {
        JsonNode upload = uploadUrl(user, purpose, contentType, bytes.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        assertThat(put(upload, bytes, contentType).statusCode()).isEqualTo(200);
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        return id;
    }

    private UUID confirmedAvatar(UUID user) throws Exception {
        byte[] png = png(300, 300);
        JsonNode upload = uploadUrl(user, "USER_AVATAR", "image/png", png.length);
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        put(upload, png, "image/png");
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        return id;
    }

    private void setStatusChangedAt(UUID id, OffsetDateTime at) {
        jdbc.update("UPDATE media SET status_changed_at = ? WHERE id = ?", at, id);
    }

    private void setCreatedAt(UUID id, OffsetDateTime at) {
        jdbc.update("UPDATE media SET created_at = ? WHERE id = ?", at, id);
    }

    private static byte[] png(int width, int height) throws Exception {
        return encode(picture(width, height), "png");
    }

    private static BufferedImage picture(int width, int height) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        graphics.setPaint(new GradientPaint(0, 0, Color.RED, width, height, Color.BLUE));
        graphics.fillRect(0, 0, width, height);
        graphics.dispose();
        return image;
    }

    private static byte[] encode(BufferedImage image, String format) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (!ImageIO.write(image, format, out)) {
            throw new IllegalStateException("no writer for " + format);
        }
        return out.toByteArray();
    }

    /** A real JPEG with an APP1 "Exif" segment holding a GPS-like marker string, inserted right after the SOI. */
    private static byte[] jpegWithGpsMarker(int width, int height) throws Exception {
        byte[] jpeg = encode(picture(width, height), "jpeg");
        byte[] payload = ("Exif\u0000\u0000" + GPS_MARKER).getBytes(StandardCharsets.ISO_8859_1);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, 2);
        out.write(0xFF);
        out.write(0xE1);
        out.write((payload.length + 2) >> 8);
        out.write((payload.length + 2) & 0xFF);
        out.write(payload);
        out.write(jpeg, 2, jpeg.length - 2);
        assertThat(new String(out.toByteArray(), StandardCharsets.ISO_8859_1)).contains("GPS-LATITUDE");
        return out.toByteArray();
    }

    @SuppressWarnings("unused")
    private static Map<String, Object> unused() {
        return Map.of();
    }
}
