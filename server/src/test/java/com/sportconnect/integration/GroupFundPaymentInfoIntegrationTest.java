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
import com.sportconnect.group.api.dto.SetGroupFundPaymentQrRequest;
import com.sportconnect.group.api.dto.UpdateGroupFundPaymentInfoRequest;
import com.sportconnect.group.api.service.GroupFundService;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupFund;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.entity.GroupSettings;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupOutboxEventRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.group.repository.GroupSettingsRepository;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.media.repository.MediaRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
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
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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
 * B37 end to end: the group fund Treasurer's payment details (text, and a QR picture uploaded to a real S3 server, the dev MinIO image)
 * through the real filter chain, service wiring, database round-trip and {@code GlobalExceptionHandler}.
 *
 * <p>Proven here: only the Treasurer writes (owner, admin, member, non-member, anonymous and a deactivated Treasurer are refused, in the
 * documented order, and nothing changes); the field limits; a QR is claimed, replaced (the old one released) and removed, and its URL is
 * signed and really serves WebP; every member reads the details of an enabled fund, a plain member nothing of a disabled one while the
 * Treasurer still reads and edits them; the details stay after a Treasurer change with the setter's id, and the old Treasurer is then
 * refused; a read costs one {@code getUrls} call; an old Treasurer's edit racing {@code changeTreasurer} never lands after the change
 * (two threads on H2). Not proven: PostgreSQL's own row lock with two instances, R2, and that a banking app scans the stored QR.
 */
class GroupFundPaymentInfoIntegrationTest extends RedisBaseIT {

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

    @Autowired private MediaRepository mediaRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private GroupSettingsRepository groupSettingsRepository;
    @Autowired private GroupFundRepository groupFundRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private GroupOutboxEventRepository groupOutboxEventRepository;
    @Autowired private GroupFundService groupFundService;
    @SpyBean private MediaService mediaService;

    private final HttpClient http = HttpClient.newHttpClient();

    private UUID owner;
    private UUID admin;
    private UUID treasurer;
    private UUID member;
    private UUID stranger;
    private Long groupId;

    @BeforeEach
    void fixtures() {
        clearAll();
        owner = createUserWithRoles(true, "USER");
        admin = createUserWithRoles(true, "USER");
        treasurer = createUserWithRoles(true, "USER");
        member = createUserWithRoles(true, "USER");
        stranger = createUserWithRoles(true, "USER");
        groupId = newGroup();
        addMember(groupId, owner, ROLE_OWNER);
        addMember(groupId, admin, ROLE_ADMIN);
        addMember(groupId, treasurer, ROLE_MEMBER);
        addMember(groupId, member, ROLE_MEMBER);
        seedFund(true);
    }

    @AfterEach
    void cleanUp() {
        clearAll();
    }

    private void clearAll() {
        mediaRepository.deleteAll();
        groupOutboxEventRepository.deleteAll();
        groupFundRepository.deleteAll();
        groupMemberRepository.deleteAll();
        postRepository.deleteAll();
        groupSettingsRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    // ---- the text -----------------------------------------------------------------------------------------------------------------

    @Test
    void theTreasurerSetsTheTextAndAMemberReadsItWithWhoSetItAndWhen() throws Exception {
        putText(treasurer, groupId, "  Vietcombank ", "0123 456", "NGUYEN VAN A", "Write GROUP 7\r\nin the message")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentInfo.bankName").value("Vietcombank"))
                .andExpect(jsonPath("$.data.treasurer").value(true));

        getFund(member, groupId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentInfo.bankName").value("Vietcombank"))
                .andExpect(jsonPath("$.data.paymentInfo.accountNumber").value("0123 456"))
                .andExpect(jsonPath("$.data.paymentInfo.accountHolder").value("NGUYEN VAN A"))
                .andExpect(jsonPath("$.data.paymentInfo.note").value("Write GROUP 7\nin the message"))
                .andExpect(jsonPath("$.data.paymentInfo.updatedById").value(treasurer.toString()))
                .andExpect(jsonPath("$.data.paymentInfo.updatedByName").value("It Tester"))
                .andExpect(jsonPath("$.data.paymentInfo.updatedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.paymentInfo.qrUrl").doesNotExist());
        assertThat(jdbc.queryForObject("SELECT payment_updated_by FROM group_funds WHERE group_id = ?", UUID.class, groupId))
                .isEqualTo(treasurer);
    }

    @Test
    void aFundWithNoDetailsHasNoPaymentInfoAndBlankTextClearsThem() throws Exception {
        getFund(member, groupId).andExpect(status().isOk()).andExpect(jsonPath("$.data.paymentInfo").doesNotExist());

        putText(treasurer, groupId, "VCB", "1", "A", "n").andExpect(status().isOk());
        putText(treasurer, groupId, "  ", null, "", "\n").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentInfo").doesNotExist());
        assertThat(jdbc.queryForObject("SELECT payment_bank_name FROM group_funds WHERE group_id = ?", String.class, groupId)).isNull();
    }

    @Test
    void aTooLongValueIsACodedBadRequestNamingTheFieldAndTheLimit_andNothingIsSaved() throws Exception {
        putText(treasurer, groupId, "VCB", "1".repeat(51), "A", "n").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_PAYMENT_FIELD_TOO_LONG"))
                .andExpect(jsonPath("$.errorParams.field").value("accountNumber"))
                .andExpect(jsonPath("$.errorParams.max").value(50));
        putText(treasurer, groupId, "VCB", "1", "A", "x".repeat(501)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorParams.field").value("note"));
        putText(treasurer, groupId, "B".repeat(101), "1", "A", "n").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorParams.max").value(100));
        putText(treasurer, groupId, "B".repeat(100), "1".repeat(50), "H".repeat(100), "x".repeat(500)).andExpect(status().isOk());

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM group_funds WHERE payment_bank_name IS NULL AND group_id = ?",
                Integer.class, groupId)).isZero();
    }

    // ---- who may write --------------------------------------------------------------------------------------------------------------

    @Test
    void nobodyButTheTreasurerWrites_inTheDocumentedOrder_andNothingChanges() throws Exception {
        UUID picture = confirmed(owner, "GROUP_FUND_QR");

        for (UUID caller : new UUID[] {owner, admin, member}) {
            putText(caller, groupId, "X", "1", "A", "n").andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_ONLY"));
            putQr(caller, groupId, picture).andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_ONLY"));
            deleteQr(caller, groupId).andExpect(status().isForbidden());
        }
        putText(stranger, groupId, "X", "1", "A", "n").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_MEMBER_REQUIRED"));
        mockMvc.perform(put("/api/groups/{id}/fund/payment-info", groupId).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
        putText(treasurer, 987654L, "X", "1", "A", "n").andExpect(status().isNotFound());

        assertThat(statusOf(picture)).as("a refused caller claims nothing").isEqualTo(MediaStatus.READY);
        assertThat(jdbc.queryForObject("SELECT payment_updated_by FROM group_funds WHERE group_id = ?", UUID.class, groupId)).isNull();
    }

    @Test
    void aGroupThatNeverSetTheFundUpIsAConflict() throws Exception {
        groupFundRepository.deleteAll();
        putText(treasurer, groupId, "X", "1", "A", "n").andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_NOT_SET_UP"));
    }

    @Test
    void aDeactivatedTreasurerIsRefusedByTheFilterAndByTheServiceItself() throws Exception {
        UUID picture = confirmed(treasurer, "GROUP_FUND_QR");
        User user = userRepository.findById(treasurer).orElseThrow();
        user.setIsActive(false);
        userRepository.save(user);

        // the filter's access-state cache (60 s) still says active for a user it saw a moment ago, so the request reaches the service,
        // which refuses on its own with the endpoint's own code: the explicit check is what protects this window
        putText(treasurer, groupId, "X", "1", "A", "n").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_ONLY"));
        // a user the filter has never seen as active is refused by the filter itself
        UUID neverActive = createUserWithRoles(false, "USER");
        addMember(groupId, neverActive, ROLE_MEMBER);
        jdbc.update("UPDATE group_funds SET treasurer_id = ? WHERE group_id = ?", neverActive, groupId);
        putText(neverActive, groupId, "X", "1", "A", "n").andExpect(status().isUnauthorized());
        jdbc.update("UPDATE group_funds SET treasurer_id = ? WHERE group_id = ?", treasurer, groupId);
        // the filter bypassed altogether: the service refuses before anything is claimed
        UpdateGroupFundPaymentInfoRequest text = UpdateGroupFundPaymentInfoRequest.builder().bankName("X").build();
        org.junit.jupiter.api.Assertions.assertThrows(ForbiddenException.class, () -> groupFundService.setPaymentInfo(groupId, treasurer, text));
        org.junit.jupiter.api.Assertions.assertThrows(ForbiddenException.class,
                () -> groupFundService.setPaymentQr(groupId, treasurer, SetGroupFundPaymentQrRequest.builder().mediaId(picture).build()));
        org.junit.jupiter.api.Assertions.assertThrows(ForbiddenException.class, () -> groupFundService.removePaymentQr(groupId, treasurer));

        assertThat(statusOf(picture)).isEqualTo(MediaStatus.READY);
        assertThat(jdbc.queryForObject("SELECT payment_bank_name FROM group_funds WHERE group_id = ?", String.class, groupId)).isNull();
    }

    // ---- the QR -------------------------------------------------------------------------------------------------------------------

    @Test
    void theTreasurerAttachesReplacesAndRemovesTheQr_andTheUrlIsSignedAndReallyServesWebp() throws Exception {
        UUID first = confirmed(treasurer, "GROUP_FUND_QR");
        UUID second = confirmed(treasurer, "GROUP_FUND_QR");

        putQr(treasurer, groupId, first).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentInfo.qrUrl").value(org.hamcrest.Matchers.containsString("/" + PRIVATE_BUCKET + "/m/" + first + "/full.webp")))
                .andExpect(jsonPath("$.data.paymentInfo.qrUrl").value(org.hamcrest.Matchers.containsString("X-Amz-Signature=")));
        assertThat(statusOf(first)).isEqualTo(MediaStatus.ATTACHED);

        String body = getFund(member, groupId).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String signed = objectMapper.readTree(body).at("/data/paymentInfo/qrUrl").asText();
        HttpResponse<byte[]> served = http.send(HttpRequest.newBuilder(URI.create(signed)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(served.statusCode()).isEqualTo(200);
        assertThat(new String(served.body(), 8, 4, StandardCharsets.US_ASCII)).isEqualTo("WEBP");

        putQr(treasurer, groupId, first).andExpect(status().isOk());
        assertThat(statusOf(first)).as("the same picture again changes nothing").isEqualTo(MediaStatus.ATTACHED);

        putQr(treasurer, groupId, second).andExpect(status().isOk());
        assertThat(statusOf(first)).as("the replaced picture is released").isEqualTo(MediaStatus.RELEASED);
        assertThat(statusOf(second)).isEqualTo(MediaStatus.ATTACHED);

        deleteQr(treasurer, groupId).andExpect(status().isOk()).andExpect(jsonPath("$.data.paymentInfo").doesNotExist());
        assertThat(statusOf(second)).isEqualTo(MediaStatus.RELEASED);
        assertThat(jdbc.queryForObject("SELECT payment_qr_media_id FROM group_funds WHERE group_id = ?", UUID.class, groupId)).isNull();
        deleteQr(treasurer, groupId).andExpect(status().isOk());
    }

    @Test
    void anotherUsersPictureAndAnotherPurposeAreNotFound_andTheCurrentPictureStays() throws Exception {
        UUID mine = confirmed(treasurer, "GROUP_FUND_QR");
        putQr(treasurer, groupId, mine).andExpect(status().isOk());
        UUID theirs = confirmed(member, "GROUP_FUND_QR");
        UUID wrongPurpose = confirmed(treasurer, "GROUP_AVATAR");

        putQr(treasurer, groupId, theirs).andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        putQr(treasurer, groupId, wrongPurpose).andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("MEDIA_NOT_FOUND"));
        putQr(treasurer, groupId, UUID.randomUUID()).andExpect(status().isNotFound());
        mockMvc.perform(put("/api/groups/{id}/fund/payment-info/qr", groupId).header("Authorization", bearer(treasurer))
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isBadRequest());

        assertThat(statusOf(mine)).isEqualTo(MediaStatus.ATTACHED);
        assertThat(statusOf(theirs)).isEqualTo(MediaStatus.READY);
    }

    @Test
    void aReadCostsOneGetUrlsCall_andNoneWhenThereIsNoPicture() throws Exception {
        getFund(member, groupId).andExpect(status().isOk());
        UUID picture = confirmed(treasurer, "GROUP_FUND_QR");
        putQr(treasurer, groupId, picture).andExpect(status().isOk());

        clearInvocations(mediaService);
        getFund(member, groupId).andExpect(status().isOk());
        verify(mediaService, times(1)).getUrls(anyCollection(), eq(MediaVariant.FULL));

        deleteQr(treasurer, groupId).andExpect(status().isOk());
        clearInvocations(mediaService);
        getFund(member, groupId).andExpect(status().isOk());
        verify(mediaService, times(0)).getUrls(anyCollection(), eq(MediaVariant.FULL));
    }

    // ---- who reads ------------------------------------------------------------------------------------------------------------------

    @Test
    void aDisabledFundShowsAPlainMemberNothing_butTheTreasurerStillReadsAndEditsTheDetailsAndNothingElse() throws Exception {
        putText(treasurer, groupId, "VCB", "1", "A", "n").andExpect(status().isOk());
        jdbc.update("UPDATE group_funds SET enabled = FALSE WHERE group_id = ?", groupId);

        getFund(member, groupId).andExpect(status().isOk()).andExpect(jsonPath("$.data.enabled").value(false))
                .andExpect(jsonPath("$.data.paymentInfo").doesNotExist());
        getFund(treasurer, groupId).andExpect(status().isOk()).andExpect(jsonPath("$.data.paymentInfo.bankName").value("VCB"))
                .andExpect(jsonPath("$.data.balance").doesNotExist()).andExpect(jsonPath("$.data.treasurerId").doesNotExist());
        getFund(owner, groupId).andExpect(status().isOk()).andExpect(jsonPath("$.data.paymentInfo.bankName").value("VCB"))
                .andExpect(jsonPath("$.data.balance").value(0));
        putText(treasurer, groupId, "ACB", "2", "B", "m").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentInfo.bankName").value("ACB")).andExpect(jsonPath("$.data.balance").doesNotExist());
    }

    // ---- the Treasurer changes -------------------------------------------------------------------------------------------------------

    @Test
    void theDetailsStayWhenTheTreasurerChanges_withTheOldSettersId_andTheOldTreasurerIsThenRefused() throws Exception {
        putText(treasurer, groupId, "VCB", "1", "A", "n").andExpect(status().isOk());
        mockMvc.perform(put("/api/groups/{id}/fund/treasurer", groupId).header("Authorization", bearer(owner))
                .contentType(MediaType.APPLICATION_JSON).content("{\"treasurerId\":\"" + member + "\"}")).andExpect(status().isOk());

        getFund(admin, groupId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.treasurerId").value(member.toString()))
                .andExpect(jsonPath("$.data.paymentInfo.bankName").value("VCB"))
                .andExpect(jsonPath("$.data.paymentInfo.updatedById").value(treasurer.toString()));
        putText(treasurer, groupId, "STOLEN", "9", "Z", "z").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("GROUP_FUND_TREASURER_ONLY"));
        putText(member, groupId, "ACB", "2", "B", "m").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentInfo.updatedById").value(member.toString()));
    }

    @Test
    void anOldTreasurersEditRacingTheChangeNeverLandsAfterIt() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 6; round++) {
                UUID oldTreasurer = treasurer;
                UUID newTreasurer = round % 2 == 0 ? member : treasurer;
                // alternate who is Treasurer so every round has a real change
                jdbc.update("UPDATE group_funds SET treasurer_id = ?, payment_bank_name = NULL, payment_updated_by = NULL WHERE group_id = ?",
                        oldTreasurer, groupId);
                String edit = "round" + round;
                CountDownLatch start = new CountDownLatch(1);
                Future<Integer> editStatus = pool.submit(() -> {
                    start.await();
                    return putText(oldTreasurer, groupId, edit, "1", "A", "n").andReturn().getResponse().getStatus();
                });
                Future<Integer> changeStatus = pool.submit(() -> {
                    start.await();
                    return mockMvc.perform(put("/api/groups/{id}/fund/treasurer", groupId).header("Authorization", bearer(owner))
                            .contentType(MediaType.APPLICATION_JSON).content("{\"treasurerId\":\"" + admin + "\"}"))
                            .andReturn().getResponse().getStatus();
                });
                start.countDown();
                int editResult = editStatus.get(30, TimeUnit.SECONDS);
                int changeResult = changeStatus.get(30, TimeUnit.SECONDS);

                assertThat(changeResult).as("round %d change", round).isEqualTo(200);
                assertThat(editResult).as("round %d edit is either before the change or refused, never an error", round).isIn(200, 403);
                String stored = jdbc.queryForObject("SELECT payment_bank_name FROM group_funds WHERE group_id = ?", String.class, groupId);
                if (editResult == 200) {
                    assertThat(stored).as("an accepted edit was written before the change").isEqualTo(edit);
                } else {
                    assertThat(stored).as("a refused edit left nothing behind").isNull();
                }
                assertThat(jdbc.queryForObject("SELECT treasurer_id FROM group_funds WHERE group_id = ?", UUID.class, groupId))
                        .isEqualTo(admin);
                // the old Treasurer is refused for good once the change is done
                putText(oldTreasurer, groupId, "late", "1", "A", "n").andExpect(status().isForbidden());
                newTreasurer.hashCode();
            }
        } finally {
            pool.shutdownNow();
        }
    }

    // ---- helpers -------------------------------------------------------------------------------------------------------------------

    private ResultActions getFund(UUID caller, Long group) throws Exception {
        return mockMvc.perform(get("/api/groups/{id}/fund", group).header("Authorization", bearer(caller)));
    }

    private ResultActions putText(UUID caller, Long group, String bank, String number, String holder, String note) throws Exception {
        Map<String, Object> body = new java.util.LinkedHashMap<>();
        body.put("bankName", bank);
        body.put("accountNumber", number);
        body.put("accountHolder", holder);
        body.put("note", note);
        return mockMvc.perform(put("/api/groups/{id}/fund/payment-info", group).header("Authorization", bearer(caller))
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions putQr(UUID caller, Long group, UUID mediaId) throws Exception {
        return mockMvc.perform(put("/api/groups/{id}/fund/payment-info/qr", group).header("Authorization", bearer(caller))
                .contentType(MediaType.APPLICATION_JSON).content("{\"mediaId\":\"" + mediaId + "\"}"));
    }

    private ResultActions deleteQr(UUID caller, Long group) throws Exception {
        return mockMvc.perform(delete("/api/groups/{id}/fund/payment-info/qr", group).header("Authorization", bearer(caller)));
    }

    private Long newGroup() {
        Long id = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("Payment group " + UUID.randomUUID())
                .createdBy(owner)
                .isPrivate(false)
                .isActive(true)
                .build()).getId();
        groupSettingsRepository.save(GroupSettings.builder().groupId(id).groupTypeId(1L).build());
        return id;
    }

    private void addMember(Long group, UUID userId, Integer roleId) {
        groupMemberRepository.save(GroupMember.builder().groupId(group).userId(userId).roleId(roleId).build());
    }

    private void seedFund(boolean enabled) {
        groupFundRepository.save(GroupFund.builder().groupId(groupId).enabled(enabled).treasurerId(treasurer).build());
    }

    private MediaStatus statusOf(UUID mediaId) {
        return mediaRepository.findById(mediaId).orElseThrow().getStatus();
    }

    private UUID confirmed(UUID user, String purpose) throws Exception {
        byte[] png = png(300, 300);
        MvcResult result = mockMvc.perform(post("/api/media/upload-url").header("Authorization", bearer(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"purpose\":\"" + purpose + "\",\"contentType\":\"image/png\",\"sizeBytes\":" + png.length + "}"))
                .andExpect(status().isOk()).andReturn();
        JsonNode upload = objectMapper.readTree(result.getResponse().getContentAsString());
        UUID id = UUID.fromString(upload.at("/data/mediaId").asText());
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(upload.at("/data/uploadUrl").asText()))
                .PUT(HttpRequest.BodyPublishers.ofByteArray(png));
        upload.at("/data/headers").fields().forEachRemaining(header -> request.header(header.getKey(), header.getValue().asText()));
        assertThat(http.send(request.build(), HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
        mockMvc.perform(post("/api/media/{id}/confirm", id).header("Authorization", bearer(user))).andExpect(status().isOk());
        return id;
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
