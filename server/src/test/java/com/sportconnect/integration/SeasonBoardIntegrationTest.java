package com.sportconnect.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberNumberCounterRepository;
import com.sportconnect.group.repository.GroupMemberNumberRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.location.entity.Location;
import com.sportconnect.location.repository.LocationRepository;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.RankingRuleRequest;
import com.sportconnect.session.api.dto.SeasonCollectionMode;
import com.sportconnect.session.api.dto.SeasonStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.api.service.RankingRuleService;
import com.sportconnect.session.entity.GroupSessionSettings;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.ranking.LeaderboardRanker;
import com.sportconnect.session.ranking.LeaderboardTreeCache;
import com.sportconnect.session.record.SessionRecord;
import com.sportconnect.session.record.SessionRecordRepository;
import com.sportconnect.session.repository.GroupSessionSettingsRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.season.GroupSeason;
import com.sportconnect.session.season.GroupSeasonRepository;
import com.sportconnect.session.season.GroupSeasonSessionRepository;
import com.sportconnect.session.season.SeasonTransitions;
import com.sportconnect.session.stats.GroupMemberStatsRepository;
import com.sportconnect.session.stats.GroupStatsRepository;
import com.sportconnect.session.stats.LeaderboardEntry;
import com.sportconnect.session.stats.LeaderboardEntryRepository;
import com.sportconnect.session.stats.SeasonMemberStatsRepository;
import com.sportconnect.session.stats.SeasonStatsRepository;
import com.sportconnect.session.stats.SessionStatsJobRepository;
import com.sportconnect.session.stats.SessionStatsRunner;
import com.sportconnect.session.stats.SportRankingRuleRepository;
import com.sportconnect.session.stats.StatBoardChangeRepository;
import com.sportconnect.session.stats.StatBoardRun;
import com.sportconnect.session.stats.StatBoardRunRepository;
import com.sportconnect.session.stats.UserSportStatsRepository;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.entity.Sport;
import com.sportconnect.sport.repository.SportRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-55 slice 3: a season's leaderboard through the real Spring context and the H2 schema. The engine marks the season's board dirty when it
 * counts into the season; the ranking job builds it whole from the season's own member rows with the season's own rule (a copy made at creation),
 * independent of the group's statistics switch; the board keeps the previous ranks of the build before, and a season that inherits the group's
 * leaderboard prints, for every subject, the rank it had on the group's board when the season started (the third index of the leaf, {@code initRank}).
 * The members read it like the group's board; an owner or admin can build it now (a cooldown applies); finalising builds the last one.
 *
 * <p>Not run: PostgreSQL itself, two real instances building one board.
 */
class SeasonBoardIntegrationTest extends RedisBaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;

    @Autowired private SessionStatsRunner runner;
    @Autowired private LeaderboardRanker ranker;
    @Autowired private LeaderboardTreeCache treeCache;
    @Autowired private SeasonTransitions transitions;
    @Autowired private RankingRuleService ruleService;
    @Autowired private SportRankingRuleRepository ruleRepository;
    @Autowired private GroupSeasonRepository seasonRepository;
    @Autowired private GroupSeasonSessionRepository linkRepository;
    @Autowired private SeasonMemberStatsRepository seasonMemberRepository;
    @Autowired private SeasonStatsRepository seasonH2hRepository;
    @Autowired private LeaderboardEntryRepository leaderboardRepository;
    @Autowired private StatBoardRunRepository boardRunRepository;
    @Autowired private StatBoardChangeRepository boardChangeRepository;
    @Autowired private SessionStatsJobRepository jobRepository;
    @Autowired private UserSportStatsRepository userStatsRepository;
    @Autowired private GroupMemberStatsRepository groupMemberStatsRepository;
    @Autowired private GroupStatsRepository groupH2hRepository;
    @Autowired private GroupMemberNumberRepository memberNumberRepository;
    @Autowired private GroupMemberNumberCounterRepository memberNumberCounterRepository;
    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository participantRepository;
    @Autowired private SessionRecordRepository recordRepository;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupSessionSettingsRepository groupSettingsRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private LocationRepository locationRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private CacheManager cacheManager;

    private UUID hostId;
    private UUID adminId;
    private UUID plainMemberId;
    private UUID aliceId;
    private UUID bobId;
    private UUID carolId;
    private UUID danId;
    private UUID outsiderId;
    private Long sportId;
    private Long groupId;
    private Long venueId;

    @BeforeEach
    void setUp() {
        clearAll();
        hostId = createUserWithRoles(true, "USER");
        adminId = createUserWithRoles(true, "USER");
        plainMemberId = createUserWithRoles(true, "USER");
        aliceId = createUser("alice");
        bobId = createUser("bob");
        carolId = createUser("carol");
        danId = createUser("dan");
        outsiderId = createUserWithRoles(true, "USER");
        sportId = sportRepository.save(Sport.builder().name("SESSION-55 board " + UUID.randomUUID()).isActive(true)
                .statisticsEnabled(true).resultSchema(badmintonSchema()).build()).getId();
        evictSportCache();
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L).groupName("Season board " + UUID.randomUUID())
                .createdBy(hostId).isPrivate(true).isActive(true).sportId(sportId).build()).getId();
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(hostId).roleId(ROLE_OWNER).build());
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(adminId).roleId(ROLE_ADMIN).build());
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(plainMemberId).roleId(ROLE_MEMBER).build());
        for (UUID member : List.of(aliceId, bobId, carolId, danId)) {
            groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(member).roleId(ROLE_MEMBER).build());
        }
        groupSettingsRepository.save(GroupSessionSettings.builder().groupId(groupId).statisticsEnabled(true).build());
        venueId = locationRepository.save(Location.builder().sportId(sportId).name("Venue " + UUID.randomUUID())
                .timezone("Asia/Ho_Chi_Minh").createdBy(hostId).build()).getId();
        // the group's own boards use the sport's rule: wins first, fewer games next
        ruleService.save(hostId, sportId, rule("SINGLE"));
        ruleService.save(hostId, sportId, rule("PARTNER"));
    }

    @AfterEach
    void tearDown() {
        clearAll();
    }

    private void clearAll() {
        seasonMemberRepository.deleteAll();
        seasonH2hRepository.deleteAll();
        linkRepository.deleteAll();
        seasonRepository.deleteAll();
        boardRunRepository.deleteAll();
        boardChangeRepository.deleteAll();
        leaderboardRepository.deleteAll();
        ruleRepository.deleteAll();
        groupH2hRepository.deleteAll();
        memberNumberRepository.deleteAll();
        memberNumberCounterRepository.deleteAll();
        groupMemberStatsRepository.deleteAll();
        userStatsRepository.deleteAll();
        jobRepository.deleteAll();
        commentRepository.deleteAll();
        recordRepository.deleteAll();
        participantRepository.deleteAll();
        sessionRepository.deleteAll();
        groupMemberRepository.deleteAll();
        groupSettingsRepository.deleteAll();
        groupRepository.deleteAll();
        locationRepository.deleteAll();
        postRepository.deleteAll();
        userRepository.deleteAll();
        sportRepository.deleteAll();
        treeCache.clear();
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    // ---- the board ----------------------------------------------------------------------------------------------------------------

    @Test
    void theEngineMarksTheSeasonsBoardDirty_theRankingJobBuildsItFromTheSeasonsRows_andMembersReadIt() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10, false);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        game(sessionId, List.of(aliceId, carolId), List.of(bobId, danId), 21, 12);
        runner.processDue();
        StatBoardRun run = boardRunRepository.findById(new StatBoardRun.Key(sportId, "SEASON", season.getId())).orElseThrow();
        assertThat(run.getDirty()).isTrue();

        ranker.run(LeaderboardRanker.Mode.NIGHTLY);

        assertThat(boardRunRepository.findById(new StatBoardRun.Key(sportId, "SEASON", season.getId())).orElseThrow().getDirty()).isFalse();
        // alice won both games (rank 1), bob and carol one each, dan none
        JsonNode single = boardOf(plainMemberId, season.getId(), "SINGLE");
        assertThat(single.get("scopeType").asText()).isEqualTo("SEASON");
        assertThat(single.get("total").asInt()).isEqualTo(5);          // the four players, and the host: joined, so it has a sessions count and no wins
        assertThat(single.get("entries").get(0).get("rank").asInt()).isEqualTo(1);
        assertThat(single.get("entries").get(0).get("values").get(0).asDouble()).isEqualTo(2.0);
        assertThat(single.get("entries").get(3).get("values").get(0).asDouble()).isEqualTo(0.0);        // dan: games but no win
        assertThat(single.get("entries").get(4).get("values").get(0).isNull()).isTrue();        // the host: no wins stat at all, so last
        assertThat(single.get("entries").get(0).get("prevRank").isNull()).isTrue();        // the first build
        assertThat(single.get("entries").get(0).get("initRank").isNull()).isTrue();        // a season that does not inherit
        JsonNode pairs = boardOf(plainMemberId, season.getId(), "PARTNER");
        assertThat(pairs.get("total").asInt()).isEqualTo(4);          // A+B, C+D, A+C, B+D
    }

    @Test
    void aSecondBuildKeepsThePreviousRanks() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10, false);
        Long first = completedSession(3);
        game(first, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);
        // after one game: alice and bob lead with a win each (they share rank 1), carol and dan have none (rank 3)
        JsonNode before = boardOf(plainMemberId, season.getId(), "SINGLE");
        assertThat(rankOf(before, aliceId)).isEqualTo(1);
        assertThat(rankOf(before, carolId)).isEqualTo(3);

        Long second = completedSession(2);
        game(second, List.of(carolId, danId), List.of(aliceId, bobId), 21, 10);
        game(second, List.of(carolId, danId), List.of(aliceId, bobId), 21, 10);
        runner.processDue();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);

        JsonNode after = boardOf(plainMemberId, season.getId(), "SINGLE");
        assertThat(rankOf(after, carolId)).isEqualTo(1);              // two wins now
        assertThat(entryOf(after, carolId).get("prevRank").asInt()).isEqualTo(3);
        assertThat(entryOf(after, aliceId).get("prevRank").asInt()).isEqualTo(1);
    }

    @Test
    void aSeasonThatInheritsTheGroupsLeaderboardStartsFromItsRanks_andPrintsThemAsInitRank() throws Exception {
        GroupSeason season = season(SeasonStatus.SCHEDULED, SeasonCollectionMode.AUTO, -10, 10, true);
        Long groupSession = completedSession(3);
        game(groupSession, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();                                          // counted into the group (the season has not started: not into it)
        assertThat(seasonMemberRepository.findBySeasonId(season.getId())).isEmpty();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);                  // the group's board: alice and bob rank 1, carol and dan rank 3
        assertThat(leaderboardRepository.findById(new LeaderboardEntry.Key(sportId, "GROUP", groupId, "SINGLE"))).isPresent();

        assertThat(transitions.tick()).isEqualTo(1);                 // SCHEDULED to ONGOING: the group's ranks are taken now

        GroupSeason started = seasonRepository.findById(season.getId()).orElseThrow();
        assertThat(started.getStatus()).isEqualTo(SeasonStatus.ONGOING);
        @SuppressWarnings("unchecked") Map<String, Object> singles = (Map<String, Object>) started.getInitRanks().get("SINGLE");
        assertThat(singles.values()).containsExactlyInAnyOrder(1, 1, 3, 3, 5);
        Long inSeason = completedSession(2);
        game(inSeason, List.of(carolId, danId), List.of(aliceId, bobId), 21, 10);
        runner.processDue();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);

        JsonNode board = boardOf(plainMemberId, season.getId(), "SINGLE");
        // in the season carol and dan lead (rank 1) but started at 3; alice and bob started at 1 and are now at 3
        assertThat(rankOf(board, carolId)).isEqualTo(1);
        assertThat(entryOf(board, carolId).get("initRank").asInt()).isEqualTo(3);
        assertThat(rankOf(board, aliceId)).isEqualTo(3);
        assertThat(entryOf(board, aliceId).get("initRank").asInt()).isEqualTo(1);
        assertThat(entryOf(board, carolId).get("prevRank").isNull()).isTrue();
        // the stored leaf carries the three indexes: "subject~~initRank" before a previous build, "subject~prev~init" after
        String stored = leaderboardRepository.findById(new LeaderboardEntry.Key(sportId, "SEASON", season.getId(), "SINGLE")).orElseThrow()
                .getTree().toString();
        assertThat(stored).contains("~~3").contains("~~1");
    }

    @Test
    void aSeasonThatDoesNotInheritHasNoInitialRanks_andOneThatInheritsFromAGroupWithNoBoardHasAnEmptySet() {
        GroupSeason plain = season(SeasonStatus.SCHEDULED, SeasonCollectionMode.AUTO, -10, -5, false);
        GroupSeason inheriting = season(SeasonStatus.SCHEDULED, SeasonCollectionMode.AUTO, -4, 4, true);

        transitions.tick();

        assertThat(seasonRepository.findById(plain.getId()).orElseThrow().getInitRanks()).isNull();
        assertThat(seasonRepository.findById(inheriting.getId()).orElseThrow().getInitRanks()).isEmpty();
    }

    @Test
    void aSeasonKeepsItsBoard_whenTheGroupSwitchesItsStatisticsOff() throws Exception {
        GroupSessionSettings settings = groupSettingsRepository.findById(groupId).orElseThrow();
        settings.setStatisticsEnabled(false);
        groupSettingsRepository.save(settings);
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10, false);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();

        ranker.run(LeaderboardRanker.Mode.NIGHTLY);

        assertThat(boardOf(plainMemberId, season.getId(), "SINGLE").get("total").asInt()).isEqualTo(5);
        assertThat(leaderboardRepository.findById(new LeaderboardEntry.Key(sportId, "GROUP", groupId, "SINGLE"))).isEmpty();
    }

    @Test
    void theSeasonBoardIsRankedByTheSeasonsOwnRule_notTheSports() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10, false);
        // the season's own order: the most points conceded first (the sport's rule is wins first)
        Map<String, Object> rule = new LinkedHashMap<>();
        rule.put("SINGLE", Map.of("sort", List.of(Map.of("key", "scoreAgainst", "dir", "DESC")), "require", List.of()));
        season.setRankingRule(rule);
        seasonRepository.save(season);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 20);
        runner.processDue();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);

        JsonNode board = boardOf(plainMemberId, season.getId(), "SINGLE");

        assertThat(rankOf(board, carolId)).isEqualTo(1);          // conceded 21
        assertThat(rankOf(board, aliceId)).isEqualTo(3);          // conceded 20, and won: the sport's rule would put alice first
        assertThat(board.get("sort").get(0).get("key").asText()).isEqualTo("scoreAgainst");
    }

    // ---- who reads and builds -------------------------------------------------------------------------------------------------------------

    @Test
    void theBoardIsForTheGroupsMembers_aSeasonOfAnotherGroupIs404() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10, false);
        String base = "/api/sessions/group/" + groupId + "/seasons/" + season.getId() + "/leaderboard";

        // never built: an empty board, not an error
        mockMvc.perform(get(base).header("Authorization", bearer(plainMemberId))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(0));
        mockMvc.perform(get(base).header("Authorization", bearer(outsiderId))).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_MEMBER_REQUIRED"));
        mockMvc.perform(get("/api/sessions/group/" + groupId + "/seasons/999999/leaderboard").header("Authorization", bearer(plainMemberId)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("SESSION_SEASON_NOT_FOUND"));
        mockMvc.perform(get(base + "?kind=TEAM").header("Authorization", bearer(plainMemberId))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_RANKING_KIND_INVALID"));
    }

    @Test
    void anOwnerOrAdminBuildsTheBoardNow_onceAnHour_andAPlainMemberCannot() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10, false);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();
        String path = "/api/sessions/group/" + groupId + "/seasons/" + season.getId() + "/leaderboard/refresh";

        mockMvc.perform(post(path).header("Authorization", bearer(plainMemberId))).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_ADMIN_REQUIRED"));
        mockMvc.perform(post(path).header("Authorization", bearer(outsiderId))).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_MEMBER_REQUIRED"));
        mockMvc.perform(post(path).header("Authorization", bearer(adminId))).andExpect(status().isOk());
        assertThat(boardOf(plainMemberId, season.getId(), "SINGLE").get("total").asInt()).isEqualTo(5);
        mockMvc.perform(post(path).header("Authorization", bearer(hostId))).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.errorCode").value("SESSION_RANKING_COOLDOWN"));
    }

    @Test
    void finalisingBuildsTheSeasonsLastBoard_withTheSessionsTheSweepCounted() throws Exception {
        GroupSeason season = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -10, 10, false);
        Long fresh = completedSession(0);                              // inside the guard: only the sweep counts it
        game(fresh, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        assertThat(runner.processDue()).isZero();

        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + season.getId() + "/finalise")
                        .header("Authorization", bearer(hostId))).andExpect(status().isOk());

        // the ranking job was nudged after the commit (synchronously in the test profile): the final board is already there
        JsonNode board = boardOf(plainMemberId, season.getId(), "SINGLE");
        assertThat(board.get("total").asInt()).isEqualTo(5);
        assertThat(board.get("rankedAt").isNull()).isFalse();
    }

    // ---- fixtures ------------------------------------------------------------------------------------------------------------------------------

    private GroupSeason season(SeasonStatus status, SeasonCollectionMode mode, int fromDays, int toDays, boolean inherit) {
        Instant now = Instant.now();
        Long postId = postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SEASON_POST)
                .content("Season: fixture").visibility("private").isActive(true).build()).getId();
        Map<String, Object> statsConfig = new LinkedHashMap<>();
        statsConfig.put("columns", List.of("games", "wins", "scoreFor", "scoreAgainst", "sessions"));
        statsConfig.put("config", Map.of());
        Map<String, Object> seasonRule = new LinkedHashMap<>();
        for (String kind : List.of("SINGLE", "PARTNER")) {
            seasonRule.put(kind, Map.of("sort", List.of(Map.of("key", "wins", "dir", "DESC"), Map.of("key", "games", "dir", "ASC")),
                    "require", List.of()));
        }
        return seasonRepository.save(GroupSeason.builder().groupId(groupId).sportId(sportId).name("Season " + status)
                .startAt(now.plus(Duration.ofDays(fromDays))).endAt(now.plus(Duration.ofDays(toDays)))
                .status(status).collectionMode(mode).inheritRanks(inherit)
                .statsConfig(statsConfig).rankingRule(seasonRule).postId(postId).createdBy(hostId).createdAt(now).updatedAt(now).build());
    }

    private static RankingRuleRequest rule(String kind) {
        return RankingRuleRequest.builder().scopeType("SPORT").kind(kind)
                .sort(List.of(Map.of("key", "wins", "dir", "DESC"), Map.of("key", "games", "dir", "ASC"))).build();
    }

    private JsonNode boardOf(UUID caller, Long seasonId, String kind) throws Exception {
        ResultActions result = mockMvc.perform(get("/api/sessions/group/" + groupId + "/seasons/" + seasonId + "/leaderboard?kind=" + kind
                + "&size=50").header("Authorization", bearer(caller))).andExpect(status().isOk());
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString()).get("data");
    }

    private JsonNode entryOf(JsonNode board, UUID player) {
        for (JsonNode entry : board.get("entries")) {
            if (entry.get("players").size() == 1 && entry.get("players").get(0).get("id").asText().equals(player.toString())) {
                return entry;
            }
        }
        throw new AssertionError("player " + player + " is not on the board");
    }

    private int rankOf(JsonNode board, UUID player) {
        return entryOf(board, player).get("rank").asInt();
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

    private Long completedSession(long endedDaysAgo) {
        Instant start = Instant.now().minus(Duration.ofDays(endedDaysAgo)).minusSeconds(60).minus(Duration.ofHours(2));
        Long postId = postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SESSION_POST)
                .content("Session: fixture").visibility("private").isActive(true).build()).getId();
        Long id = sessionRepository.save(Session.builder().title("Board session").groupId(groupId).isPublic(false).postId(postId)
                .sessionType(SessionType.GROUP_RECURRING).createdBy(hostId).sportId(sportId).locationId(venueId)
                .scheduledStart(start).scheduledEndAt(start.plus(Duration.ofHours(2))).status(SessionStatus.COMPLETED)
                .capacity(9999).feeType(FeeType.FREE).initialSlot(0).autoApprove(false).gameMood(5).build()).getId();
        for (UUID player : List.of(hostId, aliceId, bobId, carolId, danId)) {
            participantRepository.save(SessionParticipant.builder().sessionId(id).userId(player).status(ParticipantStatus.JOINED).build());
        }
        return id;
    }

    private Long game(Long sessionId, List<UUID> first, List<UUID> second, int firstScore, int secondScore) {
        Map<String, Object> data = Map.of("teams", List.of(
                Map.of("players", first.stream().map(UUID::toString).toList(), "scores", List.of(firstScore)),
                Map.of("players", second.stream().map(UUID::toString).toList(), "scores", List.of(secondScore))));
        Instant now = Instant.now();
        return recordRepository.save(SessionRecord.builder().sessionId(sessionId).data(data).clientRequestId(UUID.randomUUID())
                .createdBy(hostId).createdAt(now).updatedBy(hostId).updatedAt(now).build()).getId();
    }

    private static Map<String, Object> badmintonSchema() {
        return Map.of("version", 1, "maxRecords", 100, "record", Map.of(
                "data", Map.of("type", "COMPETITIVE", "playersPerSide", Map.of("min", 1, "max", 2),
                        "score", Map.of("slot", List.of(Map.of("required", true, "rule", ">=0&<=30")))),
                "scoreboard", Map.of("columns", List.of("games", "wins", "scoreFor", "scoreAgainst", "sessions"),
                        "groupBy", List.of(Map.of("by", "PARTNER")))));
    }
}
