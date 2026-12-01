package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.session.stats.SportRankingRule;
import com.sportconnect.session.stats.SportRankingRuleRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-90: {@code GET /api/sessions/ranking/rules/{sportId}} through the real Spring context, a real token, MockMvc and the H2 schema.
 * Any signed-in user (no admin role, no group) reads the sport's default rules: the SPORT scope only (a country's rule and a group's own are
 * stored but never returned), one entry per board kind that has a rule. A missing sport and a sport with its statistics switch off both answer
 * 404 {@code SPORT_NOT_FOUND}; an anonymous caller and a deactivated one are refused with 401.
 *
 * <p>What this proves: the real request pipeline (security, the active gate, the exception mapping) and the stored rows. What it cannot:
 * PostgreSQL's own plan for {@code findAllOfSport} (the admin list already runs the same query).
 */
class SportDefaultRankingRuleIntegrationTest extends BaseIT {

    @Autowired private SportRepository sportRepository;
    @Autowired private SportRankingRuleRepository ruleRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private CacheManager cacheManager;

    private Long sportId;
    private Long offSportId;
    private UUID userId;

    @BeforeEach
    void setUp() {
        ruleRepository.deleteAll();
        sportRepository.deleteAll();
        sportId = sportRepository.save(Sport.builder().name("SESSION-90 on " + UUID.randomUUID()).isActive(true).statisticsEnabled(true).build()).getId();
        offSportId = sportRepository.save(Sport.builder().name("SESSION-90 off " + UUID.randomUUID()).isActive(true).statisticsEnabled(false).build()).getId();
        evictSportCache();
        userId = createUser("Reader", true);

        rule(sportId, "SPORT", 0L, "SINGLE", List.of(Map.of("key", "wins", "dir", "DESC"), Map.of("key", "games", "dir", "ASC")),
                List.of(Map.of("key", "games", "op", ">=", "value", 5)));
        rule(sportId, "SPORT", 0L, "PARTNER", List.of(Map.of("key", "wins", "dir", "DESC")), List.of());
        rule(sportId, "COUNTRY", 84L, "SINGLE", List.of(Map.of("key", "losses", "dir", "ASC")), List.of());
        rule(sportId, "GROUP", 7L, "SINGLE", List.of(Map.of("key", "games", "dir", "DESC")), List.of());
        rule(offSportId, "SPORT", 0L, "SINGLE", List.of(Map.of("key", "wins", "dir", "DESC")), List.of());
    }

    @AfterEach
    void tearDown() {
        ruleRepository.deleteAll();
        userRepository.deleteAll();
        sportRepository.deleteAll();
        evictSportCache();
    }

    @Test
    void anySignedInUserReadsTheSportsDefaultRulesAndOnlyThose() throws Exception {
        String body = mockMvc.perform(get("/api/sessions/ranking/rules/{id}", sportId).header("Authorization", bearerFor(userId, "USER")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode data = objectMapper.readTree(body).get("data");

        assertThat(data).hasSize(2);
        JsonNode single = null;
        JsonNode partner = null;
        for (JsonNode rule : data) {
            // a country's rule and a group's own rule are stored but never returned
            assertThat(rule.get("scopeType").asText()).isEqualTo("SPORT");
            assertThat(rule.get("sportId").asLong()).isEqualTo(sportId);
            if ("SINGLE".equals(rule.get("kind").asText())) {
                single = rule;
            } else {
                partner = rule;
            }
        }
        assertThat(single).isNotNull();
        assertThat(partner).isNotNull();
        assertThat(single.get("sort").get(0).get("key").asText()).isEqualTo("wins");
        assertThat(single.get("sort").get(0).get("dir").asText()).isEqualTo("DESC");
        assertThat(single.get("sort").get(1).get("key").asText()).isEqualTo("games");
        assertThat(single.get("sort").get(1).get("dir").asText()).isEqualTo("ASC");
        assertThat(single.get("require").get(0).get("key").asText()).isEqualTo("games");
        assertThat(single.get("require").get(0).get("value").asInt()).isEqualTo(5);
        assertThat(partner.get("sort")).hasSize(1);
    }

    @Test
    void aKindTheSportHasNoRuleForIsMissingNotAnError() throws Exception {
        ruleRepository.deleteById(new SportRankingRule.Key(sportId, "SPORT", 0L, "PARTNER"));

        mockMvc.perform(get("/api/sessions/ranking/rules/{id}", sportId).header("Authorization", bearerFor(userId, "USER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].kind").value("SINGLE"));
    }

    @Test
    void aSportWithNoDefaultRuleAnswersAnEmptyList() throws Exception {
        ruleRepository.deleteAll();

        mockMvc.perform(get("/api/sessions/ranking/rules/{id}", sportId).header("Authorization", bearerFor(userId, "USER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(0));
    }

    @Test
    void aMissingSportAndASportWithStatisticsOffAnswerAsAnUnknownSport() throws Exception {
        mockMvc.perform(get("/api/sessions/ranking/rules/{id}", 999999L).header("Authorization", bearerFor(userId, "USER")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("SPORT_NOT_FOUND"));
        mockMvc.perform(get("/api/sessions/ranking/rules/{id}", offSportId).header("Authorization", bearerFor(userId, "USER")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("SPORT_NOT_FOUND"));
    }

    @Test
    void anAnonymousCallerAndADeactivatedOneAreRefused() throws Exception {
        UUID inactive = createUser("Gone", false);

        mockMvc.perform(get("/api/sessions/ranking/rules/{id}", sportId)).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/sessions/ranking/rules/{id}", sportId).header("Authorization", bearerFor(inactive, "USER")))
                .andExpect(status().isUnauthorized());
    }

    private void rule(Long sport, String scope, Long scopeId, String kind, List<Object> sort, List<Object> require) {
        SportRankingRule row = new SportRankingRule(sport, scope, scopeId, kind);
        row.setSort(new ArrayList<>(sort));
        row.setConditions(new ArrayList<>(require));
        ruleRepository.save(row);
    }

    private UUID createUser(String label, boolean active) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(active);
        return userRepository.save(user).getId();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }
}
