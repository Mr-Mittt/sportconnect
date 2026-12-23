package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.media.entity.Media;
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
        assertThat(mediaRepository.countByOwnerUserIdAndStatusIn(other, List.of(MediaStatus.PENDING))).isEqualTo(3);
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
