package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.reference.entity.Region;
import com.sportconnect.reference.repository.CountryRepository;
import com.sportconnect.reference.repository.RegionRepository;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B9: public posts aimed at a country or region. Real MockMvc requests, real services (post, reference and sport
 * wired together) and an H2 round trip. Proves each read rule of the community source of the home feed (own region,
 * country-wide, another region, another country, sportless, not public, inactive, no country sent) and each write
 * rule (the sport needs the author's active profile, a target only on a public post with a sport, the country/region
 * pair is validated by the reference domain), through {@code GlobalExceptionHandler}. What it cannot prove: index use
 * and cost on PostgreSQL (measured with {@code infra/scripts/bench-home-feed-community-plan.sh}).
 */
class PostCommunityIntegrationTest extends RedisBaseIT {

    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private UserSportProfileRepository profileRepository;
    @Autowired private CountryRepository countryRepository;
    @Autowired private RegionRepository regionRepository;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private CacheManager cacheManager;

    private UUID readerId;
    private UUID authorId;
    private Long sportId;
    private Long otherSportId;
    private Long countryA;
    private Long regionA1;
    private Long regionA2;
    private Long countryB;
    private Long regionB1;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        jdbcTemplate.update("INSERT INTO countries (iso2, iso3, name) VALUES ('AA', 'AAA', 'Aland')");
        jdbcTemplate.update("INSERT INTO countries (iso2, iso3, name) VALUES ('BB', 'BBB', 'Bland')");
        countryA = countryRepository.findAll().stream().filter(c -> "AA".equals(c.getIso2())).findFirst().orElseThrow().getId();
        countryB = countryRepository.findAll().stream().filter(c -> "BB".equals(c.getIso2())).findFirst().orElseThrow().getId();
        regionA1 = regionRepository.save(Region.builder().countryId(countryA).isoCode("AA-1").name("A One").nativeName("A One").build()).getId();
        regionA2 = regionRepository.save(Region.builder().countryId(countryA).isoCode("AA-2").name("A Two").nativeName("A Two").build()).getId();
        regionB1 = regionRepository.save(Region.builder().countryId(countryB).isoCode("BB-1").name("B One").nativeName("B One").build()).getId();

        sportId = sportRepository.save(Sport.builder().name("B9 Badminton " + UUID.randomUUID()).isActive(true).build()).getId();
        otherSportId = sportRepository.save(Sport.builder().name("B9 Tennis " + UUID.randomUUID()).isActive(true).build()).getId();
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
        readerId = createUser("reader");
        authorId = createUser("author");
        profileRepository.save(UserSportProfile.builder().userId(authorId).sportId(sportId).skillLevel("Intermediate").isActive(true).build());
        authenticateAs(readerId);
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postRepository.deleteAll();
        profileRepository.deleteAll();
        sportRepository.deleteAll();
        userRepository.deleteAll();
        regionRepository.deleteAll();
        countryRepository.deleteAllInBatch();
    }

    private UUID createUser(String label) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        return userRepository.save(user).getId();
    }

    /** A post of a stranger (not a friend of the reader), written straight to the table so every combination can be built. */
    private long communityPost(String visibility, Long sport, Long country, Long region, boolean active) {
        return postRepository.save(Post.builder()
                .userId(authorId)
                .postType(PostType.USER_FEED)
                .content("community post")
                .visibility(visibility)
                .sportId(sport)
                .targetCountryId(country)
                .targetRegionId(region)
                .isActive(active)
                .build()).getId();
    }

    private JsonNode feed(String query) throws Exception {
        String body = mockMvc.perform(get("/api/posts/feed" + query))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("data");
    }

    private List<Long> feedIds(String query) throws Exception {
        List<Long> ids = new ArrayList<>();
        feed(query).get("content").forEach(p -> ids.add(Long.parseLong(p.get("id").asText())));
        return ids;
    }

    // ── read: the community source of GET /api/posts/feed ─────────────────────

    @Test
    void aReaderInARegionSeesPostsAimedAtThatRegionAndAtTheWholeCountryButNoOthers() throws Exception {
        long inMyRegion = communityPost("public", sportId, countryA, regionA1, true);
        long countryWide = communityPost("public", sportId, countryA, null, true);
        long otherRegion = communityPost("public", sportId, countryA, regionA2, true);
        long otherCountry = communityPost("public", sportId, countryB, regionB1, true);

        List<Long> ids = feedIds("?countryId=" + countryA + "&regionId=" + regionA1);

        assertEquals(List.of(countryWide, inMyRegion), ids, "newest first: my region and the country-wide one only");
        assertTrue(!ids.contains(otherRegion) && !ids.contains(otherCountry));
    }

    @Test
    void aReaderWithOnlyACountrySeesTheCountryWidePostsOnly() throws Exception {
        communityPost("public", sportId, countryA, regionA1, true);
        long countryWide = communityPost("public", sportId, countryA, null, true);

        assertEquals(List.of(countryWide), feedIds("?countryId=" + countryA));
    }

    @Test
    void noCountryMeansNoCommunityPostsAtAll() throws Exception {
        communityPost("public", sportId, countryA, null, true);
        communityPost("public", sportId, countryA, regionA1, true);

        assertTrue(feedIds("").isEmpty(), "the Groups page 'All' view sends no country and must not change");
    }

    @Test
    void aSportlessPostANonPublicPostAndAnInactivePostAreNeverCommunityPosts() throws Exception {
        communityPost("public", null, countryA, null, true);
        communityPost("friends", sportId, countryA, null, true);
        communityPost("private", sportId, countryA, null, true);
        communityPost("public", sportId, countryA, null, false);

        assertTrue(feedIds("?countryId=" + countryA).isEmpty());
    }

    @Test
    void aPostWithNoTargetIsNotACommunityPostHoweverPublicItIs() throws Exception {
        communityPost("public", sportId, null, null, true);

        assertTrue(feedIds("?countryId=" + countryA + "&regionId=" + regionA1).isEmpty());
    }

    @Test
    void theSportFilterAppliesToCommunityPostsToo() throws Exception {
        long badminton = communityPost("public", sportId, countryA, null, true);
        long tennis = communityPost("public", otherSportId, countryA, null, true);

        assertEquals(List.of(badminton), feedIds("?countryId=" + countryA + "&sportId=" + sportId));
        assertEquals(List.of(tennis, badminton), feedIds("?countryId=" + countryA));
    }

    @Test
    void theCursorPagesThroughCommunityPostsLikeAnyOtherSource() throws Exception {
        List<Long> created = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            created.add(communityPost("public", sportId, countryA, null, true));
        }
        JsonNode first = feed("?countryId=" + countryA + "&size=3");
        assertEquals(3, first.get("content").size());
        assertTrue(first.get("hasMore").asBoolean());

        JsonNode second = feed("?countryId=" + countryA + "&size=3&topId=" + first.get("topId").asText()
                + "&bottomId=" + first.get("bottomId").asText());
        List<Long> secondIds = new ArrayList<>();
        second.get("content").forEach(p -> secondIds.add(Long.parseLong(p.get("id").asText())));
        assertEquals(List.of(created.get(1), created.get(0)), secondIds);
    }

    @Test
    void aRegionOnItsOwnShowsThePostsAimedAtThatRegionOnly() throws Exception {
        long inRegion = communityPost("public", sportId, countryA, regionA1, true);
        communityPost("public", sportId, countryA, null, true);
        communityPost("public", sportId, countryA, regionA2, true);

        assertEquals(List.of(inRegion), feedIds("?regionId=" + regionA1), "no country-wide posts: they need a country");
    }

    // ── write: POST /api/posts ────────────────────────────────────────────────

    private CreatePostRequest.CreatePostRequestBuilder aimed(Long country, Long region) {
        return CreatePostRequest.builder().content("Open court tonight").postType(PostType.USER_FEED)
                .visibility("public").sportId(sportId).targetCountryId(country).targetRegionId(region);
    }

    private org.springframework.test.web.servlet.ResultActions create(CreatePostRequest request) throws Exception {
        return mockMvc.perform(post("/api/posts").contentType(MediaType.APPLICATION_JSON).content(toJson(request)));
    }

    @Test
    void aTargetedPostIsStoredAnsweredAndReachesAReaderOfThatCommunity() throws Exception {
        authenticateAs(authorId);

        String body = create(aimed(countryA, regionA1).build())
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.targetCountryId").value(countryA))
                .andExpect(jsonPath("$.data.targetRegionId").value(regionA1))
                .andReturn().getResponse().getContentAsString();
        long id = Long.parseLong(objectMapper.readTree(body).get("data").get("id").asText());

        Post saved = postRepository.findById(id).orElseThrow();
        assertEquals(countryA, saved.getTargetCountryId());
        assertEquals(regionA1, saved.getTargetRegionId());

        authenticateAs(readerId);
        assertEquals(List.of(id), feedIds("?countryId=" + countryA + "&regionId=" + regionA1));
    }

    @Test
    void aPostWithNoTargetIsStoredWithNoneTheServerNeverFillsOne() throws Exception {
        authenticateAs(authorId);

        create(aimed(null, null).build())
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.targetCountryId").doesNotExist())
                .andExpect(jsonPath("$.data.targetRegionId").doesNotExist());
    }

    @Test
    void aSportTheAuthorHasNoProfileForIsRefused() throws Exception {
        authenticateAs(authorId);

        create(aimed(null, null).sportId(otherSportId).build())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_SPORT_PROFILE_REQUIRED"));
        assertEquals(0, postRepository.count());
    }

    @Test
    void aTargetOnAFriendsOnlyOrSportlessPostIsRefused() throws Exception {
        authenticateAs(authorId);

        create(aimed(countryA, null).visibility("friends").build())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_TARGET_NOT_ALLOWED"));
        create(aimed(countryA, null).sportId(null).build())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("POST_TARGET_NOT_ALLOWED"));
        assertEquals(0, postRepository.count());
    }

    @Test
    void aBadCountryRegionPairIsRefusedByTheReferenceDomain() throws Exception {
        authenticateAs(authorId);

        create(aimed(countryA, regionB1).build())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("REGION_UNKNOWN"));
        create(aimed(null, regionA1).build())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("REGION_COUNTRY_REQUIRED"));
        create(aimed(999999L, null).build())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("COUNTRY_UNKNOWN"));
        assertEquals(0, postRepository.count());
    }
}
