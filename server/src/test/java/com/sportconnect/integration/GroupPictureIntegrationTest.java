package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.group.api.dto.GroupPicture;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupSettings;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.repository.GroupSettingsRepository;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.user.repository.UserRepository;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/**
 * B35 end to end: a group's avatar and cover are set from an uploaded {@code mediaId} through the dedicated
 * {@code PUT/DELETE /api/groups/{id}/avatar|cover}. A real upload to a real S3 server (the dev MinIO image), a real confirm, then the
 * group calls through the real filter chain, real service wiring, the database round-trip and {@code GlobalExceptionHandler}.
 *
 * <p>Proven here: the owner and an admin set, replace and remove a picture (the old one is released), a plain member and a
 * deactivated caller are refused before anything is claimed, another owner's id and a user picture are not found, every group
 * picture is a signed URL that really serves, a non-member of a private group gets no picture and no URL, flipping the group private or
 * public moves no object, a page of groups costs one {@code getUrls} call, and a raw URL is refused on create and update. The two-thread
 * race of the row lock is {@code GroupPicturePostgresRaceTest} (real PostgreSQL). Not proven: Cloudflare R2 and the real signing host.
 */
class GroupPictureIntegrationTest extends RedisBaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;
    private static final String PRIVATE_BUCKET = MinioTestContainer.PRIVATE_BUCKET;

    @DynamicPropertySource
    static void mediaProperties(DynamicPropertyRegistry registry) {
        String endpoint = MinioTestContainer.endpoint();
        registry.add("app.media.endpoint", () -> endpoint);
        registry.add("app.media.public-base-url", () -> endpoint + "/" + MinioTestContainer.PUBLIC_BUCKET);
    }

    @Autowired
    private MediaRepository mediaRepository;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private GroupMemberRepository groupMemberRepository;
    @Autowired
    private GroupSettingsRepository groupSettingsRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private GroupService groupService;
    @SpyBean
    private MediaService mediaService;

    private final HttpClient http = HttpClient.newHttpClient();

    private UUID owner;
    private UUID admin;
    private UUID member;
    private Long groupId;

    @BeforeEach
    void fixtures() {
        clearAll();
        owner = createUserWithRoles(true, "USER");
        admin = createUserWithRoles(true, "USER");
        member = createUserWithRoles(true, "USER");
        groupId = newGroup(false);
        addMember(groupId, owner, ROLE_OWNER);
        addMember(groupId, admin, ROLE_ADMIN);
        addMember(groupId, member, ROLE_MEMBER);
    }

    @AfterEach
    void cleanUp() {
        clearAll();
    }

    private void clearAll() {
        mediaRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupSettingsRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    // ---- set, replace, remove -----------------------------------------------------------------------------------------------------

    @Test
    void theOwnerSetsAnAvatarAndCoverAndTheStoredPicturesAreSignedUrlsThatReallyServeWebp() throws Exception {
        UUID avatar = confirmed(owner, "GROUP_AVATAR");
        UUID cover = confirmed(owner, "GROUP_COVER");

        setPicture(owner, groupId, "avatar", avatar)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/" + PRIVATE_BUCKET + "/m/" + avatar + "/full.webp")))
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("X-Amz-Signature=")));
        setPicture(owner, groupId, "cover", cover).andExpect(status().isOk());

        assertThat(statusOf(avatar)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(statusOf(cover)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(groupId, "avatar_media_id")).isEqualTo(avatar);
        assertThat(column(groupId, "cover_media_id")).isEqualTo(cover);
        assertThat(jdbc.queryForObject("SELECT avatar_url FROM groups WHERE id = ?", String.class, groupId)).isNull();

        // the group read returns a URL that works without any login: it is signed
        String url = generalData(owner, groupId).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String signed = objectMapper.readTree(url).at("/data/avatarUrl").asText();
        HttpResponse<byte[]> served = http.send(HttpRequest.newBuilder(URI.create(signed)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(served.statusCode()).isEqualTo(200);
        assertThat(new String(served.body(), 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");
        // and the same object without the signature is refused: the bucket is private
        String unsigned = signed.substring(0, signed.indexOf('?'));
        assertThat(http.send(HttpRequest.newBuilder(URI.create(unsigned)).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode())
                .isIn(401, 403);
    }

    @Test
    void anAdminMaySetAPictureAndReplacingReleasesTheOldOneAndRemovingReleasesTheCurrentOne() throws Exception {
        UUID first = confirmed(admin, "GROUP_AVATAR");
        setPicture(admin, groupId, "avatar", first).andExpect(status().isOk());

        UUID second = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, groupId, "avatar", second)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/m/" + second + "/")));
        assertThat(statusOf(first)).as("the picture another admin uploaded is released too").isEqualTo(MediaStatus.RELEASED);
        assertThat(statusOf(second)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(groupId, "avatar_media_id")).isEqualTo(second);

        removePicture(admin, groupId, "avatar")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").doesNotExist());
        assertThat(statusOf(second)).isEqualTo(MediaStatus.RELEASED);
        assertThat(column(groupId, "avatar_media_id")).isNull();

        // removing again is nothing to do, not an error
        removePicture(admin, groupId, "avatar").andExpect(status().isOk());
    }

    @Test
    void settingThePictureAgainWithTheSameIdKeepsItAttached() throws Exception {
        UUID avatar = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, groupId, "avatar", avatar).andExpect(status().isOk());
        setPicture(owner, groupId, "avatar", avatar).andExpect(status().isOk());

        assertThat(statusOf(avatar)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(column(groupId, "avatar_media_id")).isEqualTo(avatar);
    }

    // ---- refusals -----------------------------------------------------------------------------------------------------------------

    @Test
    void aPlainMemberIsRefusedAndNothingIsClaimed() throws Exception {
        UUID picture = confirmed(member, "GROUP_AVATAR");

        setPicture(member, groupId, "avatar", picture)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_ADMIN_REQUIRED"));
        removePicture(member, groupId, "avatar")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_ADMIN_REQUIRED"));

        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
        assertThat(column(groupId, "avatar_media_id")).isNull();
    }

    @Test
    void aNonMemberAndAMissingGroupAreRefused() throws Exception {
        UUID stranger = createUserWithRoles(true, "USER");
        UUID picture = confirmed(stranger, "GROUP_AVATAR");

        setPicture(stranger, groupId, "avatar", picture).andExpect(status().isForbidden());
        setPicture(owner, 987654L, "avatar", picture)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("GROUP_NOT_FOUND"));
        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
    }

    @Test
    void anotherOwnersMediaIdAndAUserPictureAreNotFoundAndTheirPictureStaysUntouched() throws Exception {
        UUID theirs = confirmed(admin, "GROUP_AVATAR");
        UUID userPicture = confirmed(owner, "USER_AVATAR");

        setPicture(owner, groupId, "avatar", theirs)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        setPicture(owner, groupId, "avatar", userPicture)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        // an avatar picture cannot be the cover
        UUID anAvatar = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, groupId, "cover", anAvatar)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));

        assertThat(statusOf(theirs)).isEqualTo(MediaStatus.READY);
        assertThat(statusOf(userPicture)).isEqualTo(MediaStatus.READY);
        assertThat(column(groupId, "avatar_media_id")).isNull();
    }

    @Test
    void anUnconfirmedUploadIsNotReadyAndAGoneOneIsExpired() throws Exception {
        JsonNode pending = uploadUrl(owner, "GROUP_AVATAR", png(100, 100).length);
        UUID pendingId = UUID.fromString(pending.at("/data/mediaId").asText());

        setPicture(owner, groupId, "avatar", pendingId)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_READY"));

        UUID gone = confirmed(owner, "GROUP_AVATAR");
        jdbc.update("UPDATE media SET status = 'RELEASED' WHERE id = ?", gone);
        setPicture(owner, groupId, "avatar", gone)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_EXPIRED"));
        assertThat(column(groupId, "avatar_media_id")).isNull();
    }

    @Test
    void aPictureAlreadyAttachedToAnotherGroupIsAlreadyUsed() throws Exception {
        Long other = newGroup(false);
        addMember(other, owner, ROLE_OWNER);
        UUID picture = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, other, "avatar", picture).andExpect(status().isOk());

        setPicture(owner, groupId, "avatar", picture)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_ALREADY_USED"));
        assertThat(column(groupId, "avatar_media_id")).isNull();
        assertThat(column(other, "avatar_media_id")).isEqualTo(picture);
    }

    @Test
    void aMissingMediaIdIsABadRequest() throws Exception {
        mockMvc.perform(put("/api/groups/{id}/avatar", groupId).header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
    }

    // ---- raw URLs ------------------------------------------------------------------------------------------------------------------

    @Test
    void aRawUrlIsRefusedOnCreateAndOnBothUpdatesAndTheStoredLegacyStringStillEchoes() throws Exception {
        mockMvc.perform(post("/api/groups").header("Authorization", bearer(owner)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sportId\":1,\"groupName\":\"Raw url group\",\"avatarUrl\":\"https://evil.example/a.png\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_RAW_URL_NOT_ALLOWED"));

        mockMvc.perform(put("/api/groups/{id}/generalData", groupId).header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"description\":\"changed\",\"coverUrl\":\"https://evil.example/c.png\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_RAW_URL_NOT_ALLOWED"));
        mockMvc.perform(put("/api/groups/{id}", groupId).header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"avatarUrl\":\"https://evil.example/a.png\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("MEDIA_RAW_URL_NOT_ALLOWED"));
        assertThat(jdbc.queryForObject("SELECT description FROM groups WHERE id = ?", String.class, groupId)).isNull();

        // an old group whose picture is a legacy string: echoing that exact string keeps working and is not changed
        jdbc.update("UPDATE groups SET avatar_url = 'https://legacy.example/old.png' WHERE id = ?", groupId);
        mockMvc.perform(put("/api/groups/{id}/generalData", groupId).header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"description\":\"kept\",\"avatarUrl\":\"https://legacy.example/old.png\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value("https://legacy.example/old.png"));
        assertThat(jdbc.queryForObject("SELECT description FROM groups WHERE id = ?", String.class, groupId)).isEqualTo("kept");

        // uploading a picture replaces the legacy string: it is cleared and the signed URL is returned
        UUID avatar = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, groupId, "avatar", avatar)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/m/" + avatar + "/")));
        assertThat(jdbc.queryForObject("SELECT avatar_url FROM groups WHERE id = ?", String.class, groupId)).isNull();
    }

    // ---- account lifecycle ----------------------------------------------------------------------------------------------------------

    @Test
    void aDeactivatedOwnerNeverReachesTheMediaModule() throws Exception {
        UUID picture = confirmed(owner, "GROUP_AVATAR");
        UUID deactivatedOwner = createUserWithRoles(false, "USER");
        addMember(groupId, deactivatedOwner, ROLE_ADMIN);

        // the request filter refuses the token ...
        setPicture(deactivatedOwner, groupId, "avatar", picture).andExpect(status().isUnauthorized());
        // ... and the service refuses on its own when the filter is bypassed (explicit active check, before claim)
        org.junit.jupiter.api.Assertions.assertThrows(ForbiddenException.class,
                () -> groupService.setGroupPicture(groupId, deactivatedOwner, GroupPicture.AVATAR, picture));
        org.junit.jupiter.api.Assertions.assertThrows(ForbiddenException.class,
                () -> groupService.removeGroupPicture(groupId, deactivatedOwner, GroupPicture.AVATAR));

        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
        assertThat(column(groupId, "avatar_media_id")).isNull();
    }

    // ---- who sees a group's picture -------------------------------------------------------------------------------------------------

    @Test
    void aPrivateGroupsPictureIsSeenByAMemberAndNeverByANonMember() throws Exception {
        Long privateGroup = newGroup(true);
        addMember(privateGroup, owner, ROLE_OWNER);
        addMember(privateGroup, member, ROLE_MEMBER);
        UUID avatar = confirmed(owner, "GROUP_AVATAR");
        UUID cover = confirmed(owner, "GROUP_COVER");
        setPicture(owner, privateGroup, "avatar", avatar).andExpect(status().isOk());
        setPicture(owner, privateGroup, "cover", cover).andExpect(status().isOk());
        UUID stranger = createUserWithRoles(true, "USER");

        // a member gets a signed URL
        generalData(member, privateGroup).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/m/" + avatar + "/")))
                .andExpect(jsonPath("$.data.coverUrl").value(org.hamcrest.Matchers.containsString("/m/" + cover + "/")));
        mockMvc.perform(get("/api/groups/{id}", privateGroup).header("Authorization", bearer(member)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/m/" + avatar + "/")));

        // a non-member gets the stub (no picture, no URL) from the general data and info reads, and 403 from the group read
        generalData(stranger, privateGroup).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.isPrivate").value(true))
                .andExpect(jsonPath("$.data.avatarUrl").doesNotExist())
                .andExpect(jsonPath("$.data.coverUrl").doesNotExist());
        mockMvc.perform(get("/api/groups/{id}/info", privateGroup).header("Authorization", bearer(stranger)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").doesNotExist())
                .andExpect(jsonPath("$.data.coverUrl").doesNotExist());
        mockMvc.perform(get("/api/groups/{id}", privateGroup).header("Authorization", bearer(stranger)))
                .andExpect(status().isForbidden());
        // the stranger's search and suggested lists never contain a private group
        mockMvc.perform(get("/api/groups/suggested").header("Authorization", bearer(stranger)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[?(@.id==" + privateGroup + ")]").isEmpty());
    }

    @Test
    void aPublicGroupsPictureIsSeenByAStrangerThroughTheSuggestedListAndTheGroupRead() throws Exception {
        UUID avatar = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, groupId, "avatar", avatar).andExpect(status().isOk());
        UUID stranger = createUserWithRoles(true, "USER");

        mockMvc.perform(get("/api/groups/{id}", groupId).header("Authorization", bearer(stranger)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.avatarUrl").value(org.hamcrest.Matchers.containsString("/m/" + avatar + "/")));
        mockMvc.perform(get("/api/groups/suggested").header("Authorization", bearer(stranger)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content[?(@.id==" + groupId + ")].avatarUrl")
                        .value(org.hamcrest.Matchers.hasItem(org.hamcrest.Matchers.containsString("/m/" + avatar + "/"))));
    }

    @Test
    void flippingTheGroupPrivateAndPublicMovesNoObjectAndKeepsThePictureServing() throws Exception {
        UUID avatar = confirmed(owner, "GROUP_AVATAR");
        setPicture(owner, groupId, "avatar", avatar).andExpect(status().isOk());
        String bucketBefore = jdbc.queryForObject("SELECT bucket FROM media WHERE id = ?", String.class, avatar);
        long rowsBefore = mediaRepository.count();

        for (boolean isPrivate : new boolean[] {true, false, true}) {
            mockMvc.perform(put("/api/groups/{id}", groupId).header("Authorization", bearer(owner))
                            .contentType(MediaType.APPLICATION_JSON).content("{\"isPrivate\":" + isPrivate + "}"))
                    .andExpect(status().isOk());
            assertThat(jdbc.queryForObject("SELECT bucket FROM media WHERE id = ?", String.class, avatar)).isEqualTo(bucketBefore);
            assertThat(statusOf(avatar)).isEqualTo(MediaStatus.ATTACHED);
            assertThat(column(groupId, "avatar_media_id")).isEqualTo(avatar);
            String body = generalData(owner, groupId).andReturn().getResponse().getContentAsString();
            String signed = objectMapper.readTree(body).at("/data/avatarUrl").asText();
            assertThat(http.send(HttpRequest.newBuilder(URI.create(signed)).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode())
                    .isEqualTo(200);
        }
        assertThat(bucketBefore).isEqualTo("PRIVATE");
        assertThat(mediaRepository.count()).isEqualTo(rowsBefore);
    }

    @Test
    void aPageOfGroupsResolvesAllItsPicturesWithOneGetUrlsCall() throws Exception {
        for (int i = 0; i < 3; i++) {
            Long group = newGroup(false);
            addMember(group, owner, ROLE_OWNER);
            UUID avatar = confirmed(owner, "GROUP_AVATAR");
            setPicture(owner, group, "avatar", avatar).andExpect(status().isOk());
        }
        clearInvocations(mediaService);

        mockMvc.perform(get("/api/groups/user/{id}", owner).header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content.length()").value(4));

        verify(mediaService, times(1)).getUrls(anyCollection(), eq(MediaVariant.FULL));
    }

    // ---- helpers ------------------------------------------------------------------------------------------------------------------

    private ResultActions setPicture(UUID caller, Long group, String kind, UUID mediaId) throws Exception {
        return mockMvc.perform(put("/api/groups/{id}/" + kind, group).header("Authorization", bearer(caller))
                .contentType(MediaType.APPLICATION_JSON).content("{\"mediaId\":\"" + mediaId + "\"}"));
    }

    private ResultActions removePicture(UUID caller, Long group, String kind) throws Exception {
        return mockMvc.perform(delete("/api/groups/{id}/" + kind, group).header("Authorization", bearer(caller)));
    }

    private ResultActions generalData(UUID caller, Long group) throws Exception {
        return mockMvc.perform(get("/api/groups/{id}/generalData", group).header("Authorization", bearer(caller)));
    }

    /** A group with its settings row on the seeded DEFAULT type (id 1): the suggested-groups query joins settings and type. */
    private Long newGroup(boolean isPrivate) {
        Long id = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("Picture group " + UUID.randomUUID())
                .createdBy(owner)
                .isPrivate(isPrivate)
                .isActive(true)
                .build()).getId();
        groupSettingsRepository.save(GroupSettings.builder().groupId(id).groupTypeId(1L).build());
        return id;
    }

    private void addMember(Long group, UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(group).userId(userId).roleId(roleId).build());
    }

    private MediaStatus statusOf(UUID mediaId) {
        return mediaRepository.findById(mediaId).orElseThrow().getStatus();
    }

    private UUID column(Long group, String column) {
        return jdbc.queryForObject("SELECT " + column + " FROM groups WHERE id = ?", UUID.class, group);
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
        try {
            assertThat(http.send(request.build(), HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
        } catch (java.io.IOException e) {
            System.err.println(MinioTestContainer.diagnostics());
            throw e;
        }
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
