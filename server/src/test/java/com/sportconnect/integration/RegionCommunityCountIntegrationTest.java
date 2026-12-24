package com.sportconnect.integration;

import com.sportconnect.reference.repository.CountryRepository;
import com.sportconnect.reference.repository.LanguageRepository;
import com.sportconnect.reference.repository.RegionRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.entity.UserSportProfile;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.sport.repository.UserSportProfileRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.web.servlet.ResultActions;

import javax.sql.DataSource;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A26: the per-region sport community count, through the real pipeline (real filter chain, real wiring, H2 round-trip, the real
 * {@code V073} reference seed). What the Spock specs (every collaborator mocked) cannot prove:
 *
 * <ul>
 *   <li><strong>What counts:</strong> every profile row of the sport in the region, including a deactivated profile and a profile
 *       of a deactivated account (owner decision); never another sport or another region.</li>
 *   <li><strong>The sync, end to end:</strong> a real {@code PUT /api/users/{id}/profile} that changes the region (or clears the
 *       country) moves every profile row of that user, inactive ones included, between regions; a new
 *       {@code POST /api/sports/profiles} row takes the owner's region.</li>
 *   <li><strong>Boundary:</strong> 401 anonymous, 401 for a deactivated caller (the A25 gate in the filter, not assumed), 400 for a
 *       missing or non-numeric parameter, {@code count: 0} for an unknown region.</li>
 *   <li><strong>Wiring:</strong> {@code UserSportProfileServiceImpl} now asks {@code UserService} for a region and
 *       {@code UserServiceImpl} already injects the profile service. The context starting at all proves the {@code @Lazy} that
 *       breaks the cycle works.</li>
 * </ul>
 *
 * <p>Not proven here (H2, one thread): the row-lock ordering between a profile insert and a region change, the V139 SQL itself and
 * the index use. See {@code RegionCommunityPostgresTest}.
 */
class RegionCommunityCountIntegrationTest extends RedisBaseIT {

    private static final String SEED = "db/changelog/changes/V073__seed_reference_data.sql";
    private static final String DEFAULT_LANGUAGE = "db/changelog/changes/V074__add_default_language_to_countries.sql";

    @Autowired private DataSource dataSource;
    @Autowired private UserRepository userRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserSportProfileRepository profileRepository;
    @Autowired private CountryRepository countryRepository;
    @Autowired private RegionRepository regionRepository;
    @Autowired private LanguageRepository languageRepository;
    @Autowired private CacheManager cacheManager;

    private Long vnCountryId;
    private Long regionA;
    private Long regionB;
    private Long sportOne;
    private Long sportTwo;

    @BeforeEach
    void setUp() {
        clearAll();
        ResourceDatabasePopulator populator = new ResourceDatabasePopulator(
                new ClassPathResource(SEED), new ClassPathResource(DEFAULT_LANGUAGE));
        populator.setSqlScriptEncoding("UTF-8");
        populator.execute(dataSource);
        vnCountryId = countryRepository.findAll().stream().filter(c -> "VN".equals(c.getIso2())).findFirst().orElseThrow().getId();
        List<Long> regions = regionRepository.findByCountryIdAndIsActiveTrueOrderByNameAsc(vnCountryId).stream()
                .map(r -> r.getId()).toList();
        regionA = regions.get(0);
        regionB = regions.get(1);
        sportOne = sportRepository.save(Sport.builder().name("A26 Badminton " + UUID.randomUUID()).isActive(true).build()).getId();
        sportTwo = sportRepository.save(Sport.builder().name("A26 Pickleball " + UUID.randomUUID()).isActive(true).build()).getId();
        evictSportCache();
    }

    @AfterEach
    void tearDown() {
        clearAll();
        evictSportCache();
    }

    private void clearAll() {
        profileRepository.deleteAll();
        sportRepository.deleteAll();
        userRepository.deleteAll();
        regionRepository.deleteAllInBatch();
        countryRepository.deleteAllInBatch();
        languageRepository.deleteAllInBatch();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    private UUID user(String name, boolean active, Long regionId) {
        return userRepository.save(User.builder()
                .email("a26-" + name + "-" + UUID.randomUUID() + "@example.com").firstName("A26").lastName(name)
                .username("a26" + name + System.nanoTime()).isActive(active)
                .countryId(regionId == null ? null : vnCountryId).regionId(regionId).build()).getId();
    }

    /** A stored profile row, region copied the way the service copies it (the owner's region at the time). */
    private void profile(UUID userId, Long sportId, boolean active, Long regionId) {
        profileRepository.save(UserSportProfile.builder().userId(userId).sportId(sportId).skillLevel("Beginner")
                .isActive(active).regionId(regionId).build());
    }

    private ResultActions count(UUID caller, Long sportId, Long regionId) throws Exception {
        return mockMvc.perform(get("/api/sports/profiles/region-count")
                .param("sportId", String.valueOf(sportId)).param("regionId", String.valueOf(regionId))
                .header("Authorization", bearerFor(caller, "USER")));
    }

    private long countOf(UUID caller, Long sportId, Long regionId) throws Exception {
        String body = count(caller, sportId, regionId).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).path("data").path("count").asLong(-1);
    }

    private void updateProfile(UUID userId, String json) throws Exception {
        mockMvc.perform(put("/api/users/" + userId + "/profile").header("Authorization", bearerFor(userId, "USER"))
                .contentType(MediaType.APPLICATION_JSON).content(json)).andExpect(status().isOk());
    }

    @Test
    void theCountIncludesDeactivatedProfilesAndDeactivatedAccountsButOnlyThisSportInThisRegion() throws Exception {
        UUID caller = user("caller", true, regionA);
        profile(caller, sportOne, true, regionA);
        profile(user("inactiveProfile", true, regionA), sportOne, false, regionA);   // a deactivated profile counts
        profile(user("inactiveAccount", false, regionA), sportOne, true, regionA);   // a deactivated account counts
        profile(user("otherRegion", true, regionB), sportOne, true, regionB);        // another region does not
        profile(user("otherSport", true, regionA), sportTwo, true, regionA);         // another sport does not
        profile(user("noRegion", true, null), sportOne, true, null);                 // no region is in no region

        assertThat(countOf(caller, sportOne, regionA)).isEqualTo(3);
        assertThat(countOf(caller, sportTwo, regionA)).isEqualTo(1);
        assertThat(countOf(caller, sportOne, regionB)).isEqualTo(1);
    }

    @Test
    void anUnknownRegionOrSportIsZeroNotAnError() throws Exception {
        UUID caller = user("caller", true, regionA);
        assertThat(countOf(caller, sportOne, 987654321L)).isZero();
        assertThat(countOf(caller, 987654321L, regionA)).isZero();
        count(caller, sportOne, regionA).andExpect(jsonPath("$.data.sportId").value(sportOne))
                .andExpect(jsonPath("$.data.regionId").value(regionA));
    }

    @Test
    void changingTheRegionThroughTheRealProfileUpdateMovesEveryProfileRowOfTheUserIncludingInactiveOnes() throws Exception {
        UUID mover = user("mover", true, regionA);
        profile(mover, sportOne, true, regionA);
        profile(mover, sportTwo, false, regionA);
        UUID stayer = user("stayer", true, regionA);
        profile(stayer, sportOne, true, regionA);
        assertThat(countOf(stayer, sportOne, regionA)).isEqualTo(2);

        updateProfile(mover, "{\"countryId\":" + vnCountryId + ",\"regionId\":" + regionB + "}");

        assertThat(countOf(stayer, sportOne, regionA)).isEqualTo(1);
        assertThat(countOf(stayer, sportOne, regionB)).isEqualTo(1);
        assertThat(countOf(stayer, sportTwo, regionB)).as("the inactive row moved too").isEqualTo(1);
        assertThat(countOf(stayer, sportTwo, regionA)).isZero();
        assertThat(userRepository.findById(mover).orElseThrow().getRegionId()).isEqualTo(regionB);
    }

    @Test
    void clearingTheCountryTakesTheUsersProfilesOutOfTheirRegion() throws Exception {
        UUID leaver = user("leaver", true, regionA);
        profile(leaver, sportOne, true, regionA);
        UUID stayer = user("stayer", true, regionA);
        profile(stayer, sportOne, true, regionA);

        updateProfile(leaver, "{\"clearCountry\":true}");

        assertThat(countOf(stayer, sportOne, regionA)).isEqualTo(1);
        assertThat(profileRepository.findByUserId(leaver)).singleElement().satisfies(p -> assertThat(p.getRegionId()).isNull());
    }

    @Test
    void anUpdateThatDoesNotTouchTheRegionLeavesTheProfilesAlone() throws Exception {
        UUID owner = user("owner", true, regionA);
        profile(owner, sportOne, true, regionA);

        updateProfile(owner, "{\"bio\":\"just the bio\"}");

        assertThat(countOf(owner, sportOne, regionA)).isEqualTo(1);
    }

    @Test
    void aNewProfileRowTakesTheOwnersRegionAndAnOwnerWithoutOneGetsNull() throws Exception {
        UUID withRegion = user("withRegion", true, regionA);
        UUID withoutRegion = user("withoutRegion", true, null);

        for (UUID owner : List.of(withRegion, withoutRegion)) {
            mockMvc.perform(post("/api/sports/profiles").header("Authorization", bearerFor(owner, "USER"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"sportId\":" + sportTwo + ",\"skillLevel\":\"Beginner\"}")).andExpect(status().isCreated());
        }

        assertThat(profileRepository.findByUserId(withRegion)).singleElement().satisfies(p -> assertThat(p.getRegionId()).isEqualTo(regionA));
        assertThat(profileRepository.findByUserId(withoutRegion)).singleElement().satisfies(p -> assertThat(p.getRegionId()).isNull());
        assertThat(countOf(withRegion, sportTwo, regionA)).isEqualTo(1);
    }

    @Test
    void aProfileCreatedAfterARegionChangeCountsInTheNewRegion() throws Exception {
        UUID owner = user("owner", true, regionA);
        updateProfile(owner, "{\"countryId\":" + vnCountryId + ",\"regionId\":" + regionB + "}");

        mockMvc.perform(post("/api/sports/profiles").header("Authorization", bearerFor(owner, "USER"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sportId\":" + sportOne + ",\"skillLevel\":\"Beginner\"}")).andExpect(status().isCreated());

        assertThat(countOf(owner, sportOne, regionB)).isEqualTo(1);
        assertThat(countOf(owner, sportOne, regionA)).isZero();
    }

    @Test
    void anonymousIs401AndADeactivatedCallerIs401() throws Exception {
        mockMvc.perform(get("/api/sports/profiles/region-count").param("sportId", "1").param("regionId", "1"))
                .andExpect(status().isUnauthorized());

        UUID deactivated = user("deactivated", false, regionA);
        mockMvc.perform(get("/api/sports/profiles/region-count").param("sportId", String.valueOf(sportOne))
                        .param("regionId", String.valueOf(regionA)).header("Authorization", bearerFor(deactivated, "USER")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void aMissingOrNonNumericParameterIs400() throws Exception {
        UUID caller = user("caller", true, regionA);
        String auth = bearerFor(caller, "USER");
        mockMvc.perform(get("/api/sports/profiles/region-count").param("sportId", "1").header("Authorization", auth))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/sports/profiles/region-count").param("regionId", "1").header("Authorization", auth))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/sports/profiles/region-count").param("sportId", "abc").param("regionId", "1")
                .header("Authorization", auth)).andExpect(status().isBadRequest());
    }
}
