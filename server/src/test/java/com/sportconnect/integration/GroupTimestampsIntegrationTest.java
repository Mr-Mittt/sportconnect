package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;

/**
 * C13 slice 5: the group times ({@code createdAt}, {@code updatedAt} of the group, {@code joinedAt} of a member) come from
 * {@code timestamptz} columns and are instants: the JSON ends in {@code Z} and is the real moment (no hours of offset), through the real
 * request pipeline and a real database round trip. {@code joinedAt} is stamped by the entity's own {@code @PrePersist}.
 */
class GroupTimestampsIntegrationTest extends RedisBaseIT {

    private static final Pattern INSTANT = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?Z$");
    private static final Integer OWNER_ROLE_ID = 1;

    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private UUID ownerId;
    private Long groupId;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ownerId = createUserWithRoles(true, "USER");
        Long sportId = sportRepository.save(Sport.builder().name("C13 slice 5 " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L).groupName("C13 slice 5 " + UUID.randomUUID())
                .createdBy(ownerId).isPrivate(false).isActive(true).sportId(sportId).build()).getId();
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(ownerId).roleId(OWNER_ROLE_ID).build());
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        groupMemberRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
        sportRepository.deleteAll();
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private void assertNow(JsonNode node, String field, Instant before) {
        assertThat(node.get(field).asText()).as(field).matches(INSTANT);
        assertThat(Duration.between(before, Instant.parse(node.get(field).asText())).abs()).as(field).isLessThan(Duration.ofMinutes(2));
    }

    @Test
    void aGroupAndItsMemberCarryInstantsThatAreNowNotSevenHoursOff() throws Exception {
        Instant before = Instant.now().minusSeconds(5);

        JsonNode group = objectMapper.readTree(mockMvc.perform(get("/api/groups/{id}", groupId).header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        assertNow(group, "createdAt", before);
        assertNow(group, "updatedAt", before);

        JsonNode members = objectMapper.readTree(mockMvc.perform(get("/api/groups/{id}/members", groupId).header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("data");
        JsonNode first = members.isArray() ? members.get(0) : members.get("content").get(0);
        assertNow(first, "joinedAt", before);
    }
}
