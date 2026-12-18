package com.sportconnect.integration;

import com.sportconnect.group.api.service.GroupMemberNumberService;
import com.sportconnect.group.entity.Group;
import com.sportconnect.group.entity.GroupMember;
import com.sportconnect.group.repository.GroupMemberRepository;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.session.entity.GroupSessionSettings;
import com.sportconnect.session.repository.GroupSessionSettingsRepository;
import com.sportconnect.location.entity.Location;
import com.sportconnect.location.repository.LocationRepository;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.record.SessionRecord;
import com.sportconnect.session.record.SessionRecordRepository;
import com.sportconnect.session.record.SessionRecordVerification;
import com.sportconnect.session.record.SessionRecordVerificationRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.stats.GroupMemberStats;
import com.sportconnect.session.stats.GroupMemberStatsRepository;
import com.sportconnect.session.stats.GroupStatsDoc;
import com.sportconnect.session.stats.MemberH2hDoc;
import com.sportconnect.session.stats.LeaderboardEntryRepository;
import com.sportconnect.session.stats.PlayerStatsDoc;
import com.sportconnect.session.stats.SessionStatsJob;
import com.sportconnect.session.stats.SessionStatsJobRepository;
import com.sportconnect.session.stats.SessionStatsRunner;
import com.sportconnect.session.stats.StatBoardRun;
import com.sportconnect.session.stats.StatsHistory;
import com.sportconnect.session.stats.StatBoardRunRepository;
import com.sportconnect.session.stats.UserSportStats;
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
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import com.sportconnect.session.stats.MemberStatsView;
import com.sportconnect.reference.repository.CountryRepository;
import com.sportconnect.reference.repository.LanguageRepository;
import com.sportconnect.reference.repository.RegionRepository;
import com.sportconnect.session.stats.GroupStatsReset;
import com.sportconnect.session.stats.GroupStatsResetRepository;
import com.sportconnect.session.stats.GroupStatsResetRunner;
import com.sportconnect.session.stats.SportRankingRule;
import com.sportconnect.session.stats.SportRankingRuleRepository;
import com.sportconnect.session.ranking.LeaderboardRanker;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-105 through the real pipeline: a group owner or admin resets the group's all-time leaderboard from a past date. Real tokens, the
 * statistics engine, the recount, {@code GroupServiceImpl} roles, the real reset table and {@code GlobalExceptionHandler}.
 *
 * <p>What is proved: the authorization boundary (owner, admin, plain member, outsider, deactivated admin), the date limits, the 409 while a
 * recount runs, the group's member statistics and board reading {@code current} once it is set (and no data while it is recounted), the
 * all-time numbers, the head-to-head and the players' own statistics untouched, a re-pick in both directions, a clear, an engine count racing
 * the recount, and a failed recount that resumes without counting a member twice. The recount runs through
 * {@link GroupStatsResetRunner#processDue()} (the nudge is off in the test profile). H2 in one JVM: PostgreSQL's own {@code FOR SHARE} and two
 * real instances are not run.
 */
class GroupStatsResetIntegrationTest extends RedisBaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;
    private static final long COUNTRY = 84L;
    private static final long REGION = 79L;
    private static final java.time.ZoneId ZONE = java.time.ZoneId.of("Asia/Ho_Chi_Minh");
    private static final String SEED = "db/changelog/changes/V073__seed_reference_data.sql";
    private static final String DEFAULT_LANGUAGE = "db/changelog/changes/V074__add_default_language_to_countries.sql";

    @Autowired private SessionStatsRunner runner;
    @Autowired private GroupStatsResetRunner resetRunner;
    @Autowired private GroupStatsResetRepository resetRepository;
    @Autowired private SportRankingRuleRepository ruleRepository;
    @Autowired private LeaderboardRanker ranker;
    @Autowired private SessionStatsJobRepository jobRepository;
    @Autowired private UserSportStatsRepository userStatsRepository;
    @Autowired private GroupMemberStatsRepository groupMemberStatsRepository;
    @Autowired private GroupMemberNumberService memberNumbers;
    @Autowired private com.sportconnect.group.repository.GroupMemberNumberRepository memberNumberRepository;
    @Autowired private com.sportconnect.group.repository.GroupMemberNumberCounterRepository memberNumberCounterRepository;
    @Autowired private LeaderboardEntryRepository leaderboardRepository;
    @Autowired private com.sportconnect.session.stats.StatBoardChangeRepository boardChangeRepository;
    @Autowired private StatBoardRunRepository boardRunRepository;
    @Autowired private SessionRepository sessionRepository;
    @Autowired private SessionParticipantRepository participantRepository;
    @Autowired private SessionRecordRepository recordRepository;
    @Autowired private SessionRecordVerificationRepository verificationRepository;
    @Autowired private GroupRepository groupRepository;
    @Autowired private GroupSessionSettingsRepository groupSettingsRepository;
    @Autowired private GroupMemberRepository groupMemberRepository;
    @Autowired private LocationRepository locationRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private SportRepository sportRepository;
    @Autowired private PostRepository postRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private CacheManager cacheManager;
    @Autowired private DataSource dataSource;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private CountryRepository countryRepository;
    @Autowired private RegionRepository regionRepository;
    @Autowired private LanguageRepository languageRepository;
    @Autowired private com.sportconnect.session.stats.GroupStatsResetGate resetGate;
    @Autowired private org.springframework.transaction.PlatformTransactionManager transactionManager;

    private UUID hostId;          // the group's owner
    private UUID adminId;
    private UUID aliceId;
    private UUID bobId;
    private UUID carolId;
    private UUID danId;
    private UUID deactivatedAdminId;
    private UUID outsiderId;
    private Long sportId;
    private Long groupId;
    private Long venueId;
    private LocalDate today;

    @BeforeEach
    void setUpFixtures() {
        clearAll();
        ResourceDatabasePopulator populator = new ResourceDatabasePopulator(new ClassPathResource(SEED), new ClassPathResource(DEFAULT_LANGUAGE));
        populator.setSqlScriptEncoding("UTF-8");
        populator.execute(dataSource);
        Long vnCountry = countryRepository.findAll().stream().filter(c -> "VN".equals(c.getIso2())).findFirst().orElseThrow().getId();
        Long vnRegion = regionRepository.findByCountryIdAndIsActiveTrueOrderByNameAsc(vnCountry).get(0).getId();
        jdbcTemplate.update("UPDATE countries SET timezone = 'Asia/Ho_Chi_Minh' WHERE iso2 = 'VN'");
        today = LocalDate.now(ZONE);

        hostId = createUserWithRoles(true, "USER");
        adminId = createUserWithRoles(true, "USER");
        aliceId = createUserWithRoles(true, "USER");
        bobId = createUserWithRoles(true, "USER");
        carolId = createUserWithRoles(true, "USER");
        danId = createUserWithRoles(true, "USER");
        deactivatedAdminId = createUserWithRoles(false, "USER");
        outsiderId = createUserWithRoles(true, "USER");
        sportId = newSport(badmintonSchema(), true);
        groupId = groupRepository.save(Group.builder().countryId(vnCountry).regionId(vnRegion).groupName("Reset " + UUID.randomUUID())
                .createdBy(hostId).isPrivate(true).isActive(true).sportId(sportId).build()).getId();
        // the group is 60 days old (so a reset date in the past is allowed)
        jdbcTemplate.update("UPDATE groups SET created_at = ? WHERE id = ?",
                java.sql.Timestamp.from(Instant.now().minus(Duration.ofDays(60))), groupId);
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(hostId).roleId(ROLE_OWNER).build());
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(adminId).roleId(ROLE_ADMIN).build());
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(deactivatedAdminId).roleId(ROLE_ADMIN).build());
        for (UUID member : List.of(aliceId, bobId, carolId, danId)) {
            groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(member).roleId(ROLE_MEMBER).build());
        }
        groupSettingsRepository.save(GroupSessionSettings.builder().groupId(groupId).statisticsEnabled(true).build());
        SportRankingRule rule = new SportRankingRule(sportId, "SPORT", 0L, "SINGLE");
        rule.setSort(new ArrayList<>(List.of(Map.of("key", "wins", "dir", "DESC"))));
        ruleRepository.save(rule);
        venueId = venue(COUNTRY, REGION);
    }

    @AfterEach
    void tearDownFixtures() {
        clearAll();
    }

    private void clearAll() {
        resetRepository.deleteAll();
        ruleRepository.deleteAll();
        boardRunRepository.deleteAll();
        boardChangeRepository.deleteAll();
        leaderboardRepository.deleteAll();
        memberNumberRepository.deleteAll();
        memberNumberCounterRepository.deleteAll();
        groupMemberStatsRepository.deleteAll();
        userStatsRepository.deleteAll();
        jobRepository.deleteAll();
        commentRepository.deleteAll();
        verificationRepository.deleteAll();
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
        regionRepository.deleteAllInBatch();
        countryRepository.deleteAllInBatch();
        languageRepository.deleteAllInBatch();
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    // ---- the authorization boundary and the date limits -----------------------------------------------------------------

    @Test
    void onlyAnActiveOwnerOrAdminMayResetAndEveryoneElseIsRefusedBeforeAnyWrite() throws Exception {
        String body = body(today.minusDays(3));
        reset(aliceId, body).andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_ADMIN_REQUIRED"));
        reset(outsiderId, body).andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_MEMBER_REQUIRED"));
        reset(deactivatedAdminId, body).andExpect(status().isUnauthorized());       // the request gate refuses a deactivated account first
        assertThat(resetRepository.findById(groupId)).as("nothing was written for a refused caller").isEmpty();
        reset(adminId, body).andExpect(status().isOk()).andExpect(jsonPath("$.data.resetState").value("PENDING"));
    }

    @Test
    void aFutureDateAndADateBeforeTheGroupWasCreatedAreCodedBadRequests() throws Exception {
        reset(hostId, body(today.plusDays(1))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_RESET_DATE_INVALID"));
        reset(hostId, body(today.minusDays(61))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_RESET_DATE_INVALID"));
        reset(hostId, body(today)).andExpect(status().isOk());       // today is the latest allowed date
    }

    @Test
    void aGroupWithItsStatisticsSwitchOffRefusesTheReset() throws Exception {
        groupSettingsRepository.save(GroupSessionSettings.builder().groupId(groupId).statisticsEnabled(false).build());
        reset(hostId, body(today.minusDays(3))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_STATISTICS_OFF"));
    }

    // ---- the reset: what the group shows, what stays whole ------------------------------------------------------------

    @Test
    void theBoardAndTheStatisticsCountOnlyTheGamesFromTheResetDateWhileTheAllTimeNumbersAndTheHeadToHeadStayWhole() throws Exception {
        countThreeGames();       // carol+dan win 10 and 6 days ago; alice+bob win 3 days ago
        Map<String, Object> allTimeBefore = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, carolId, sportId)).orElseThrow().getStats();
        Map<String, Object> h2hBefore = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, carolId, sportId)).orElseThrow().getH2h();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);
        assertThat(boardFirst()).as("all-time: carol and dan won twice").isIn(carolId.toString(), danId.toString());

        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resetState").value("PENDING")).andExpect(jsonPath("$.data.targetDate").value(today.minusDays(5).toString()));

        // while the recount is queued the group's reads answer with no data
        read(hostId, "/api/sessions/group/" + groupId + "/stats").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resetState").value("PENDING")).andExpect(jsonPath("$.data.members.content.length()").value(0));
        read(hostId, "/api/sessions/group/" + groupId + "/stats/members/" + aliceId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resetState").value("PENDING"));
        read(hostId, "/api/sessions/group/" + groupId + "/leaderboard").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resetState").value("PENDING")).andExpect(jsonPath("$.data.entries.length()").value(0));
        // a second reset and the manual board refresh are refused with the coded 409
        reset(hostId, body(today.minusDays(2))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_RESET_IN_PROGRESS"));
        refresh(hostId, "/api/sessions/group/" + groupId + "/leaderboard/refresh").andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_RESET_IN_PROGRESS"));

        assertThat(resetRunner.processDue()).isEqualTo(1);

        GroupStatsReset row = resetRepository.findById(groupId).orElseThrow();
        assertThat(row.getState()).isEqualTo(GroupStatsReset.State.READY);
        assertThat(row.getAppliedAt()).isEqualTo(today.minusDays(5).atStartOfDay(ZONE).toInstant());
        // all-time, the head-to-head and the players' own rows did not move
        GroupMemberStats carol = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, carolId, sportId)).orElseThrow();
        assertThat(carol.getStats()).isEqualTo(allTimeBefore);
        assertThat(carol.getH2h()).isEqualTo(h2hBefore);
        assertThat(player(carolId).personal().all().value("games")).isEqualTo(3.0);
        // current holds only the game of 3 days ago, which carol and dan lost
        assertThat(current(carolId).counters().value("games")).isEqualTo(1.0);
        assertThat(current(carolId).counters().value("wins")).isEqualTo(0.0);
        assertThat(current(aliceId).counters().value("wins")).isEqualTo(1.0);
        // the statistics screens now read it, and say so
        read(hostId, "/api/sessions/group/" + groupId + "/stats/members/" + aliceId).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resetState").value("READY")).andExpect(jsonPath("$.data.totals.games").value(1.0));
        // the board was marked dirty by the recount and is ranked on current: alice and bob are first
        assertThat(boardRunRepository.findById(new StatBoardRun.Key(sportId, "GROUP", groupId)).orElseThrow().getDirty()).isTrue();
        ranker.run(LeaderboardRanker.Mode.NIGHTLY);
        assertThat(boardFirst()).as("on current: alice and bob won once, carol and dan not at all").isIn(aliceId.toString(), bobId.toString());
        read(hostId, "/api/sessions/group/" + groupId + "/leaderboard").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resetState").value("READY"));
    }

    @Test
    void aSessionCountedAfterTheResetLandsInTheRightNodeByItsEndTime() throws Exception {
        countThreeGames();
        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk());
        resetRunner.processDue();
        // a session that ended 8 days ago is counted late: before the reset date, so all-time only; one that ended 1 day ago reaches current
        Long late = completedSession(groupId, venueId, 8);
        game(late, List.of(aliceId, bobId), List.of(carolId, danId), 21, 10);
        Long recent = completedSession(groupId, venueId, 2);
        game(recent, List.of(aliceId, bobId), List.of(carolId, danId), 21, 12);
        runner.processDue();
        assertThat(member(aliceId).counters().value("games")).as("all-time counts both").isEqualTo(5.0);
        assertThat(current(aliceId).counters().value("games")).as("current counts only the one on or after the date").isEqualTo(2.0);
    }

    @Test
    void movingTheDateEarlierPutsTheSessionsBackAndClearingDropsTheNodeWithoutTouchingAllTime() throws Exception {
        countThreeGames();
        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk());
        resetRunner.processDue();
        assertThat(current(carolId).counters().value("games")).isEqualTo(1.0);
        // earlier: the session of 6 days ago comes back (a delta over [-8 days, -5 days))
        reset(hostId, body(today.minusDays(8))).andExpect(status().isOk());
        resetRunner.processDue();
        assertThat(current(carolId).counters().value("games")).isEqualTo(2.0);
        assertThat(current(carolId).counters().value("wins")).isEqualTo(1.0);
        // later: the session of 6 days ago leaves again
        reset(hostId, body(today.minusDays(4))).andExpect(status().isOk());
        resetRunner.processDue();
        assertThat(current(carolId).counters().value("games")).isEqualTo(1.0);
        // the same date again changes nothing and writes no post
        long posts = postRepository.count();
        reset(hostId, body(today.minusDays(4))).andExpect(status().isOk()).andExpect(jsonPath("$.data.resetState").value("READY"));
        assertThat(postRepository.count()).isEqualTo(posts);
        // clear
        reset(hostId, "{\"resetDate\":null}").andExpect(status().isOk());
        resetRunner.processDue();
        GroupMemberStats carol = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, carolId, sportId)).orElseThrow();
        assertThat(carol.getCurrentStats()).isNull();
        assertThat(resetRepository.findById(groupId).orElseThrow().getAppliedAt()).isNull();
        assertThat(member(carolId).counters().value("games")).as("all-time never moved").isEqualTo(3.0);
        read(hostId, "/api/sessions/group/" + groupId + "/stats/members/" + carolId).andExpect(jsonPath("$.data.totals.games").value(3.0));
    }

    @Test
    void fromNoResetTheCheaperSideIsTakenOffACopyOfAllTimeAndGivesTheSameNumbersAsARebuild() throws Exception {
        countThreeGames();
        // -8 days: one session before it (the delta, taken off a copy of all-time) against two on or after it (a rebuild): the delta runs
        reset(hostId, body(today.minusDays(8))).andExpect(status().isOk());
        resetRunner.processDue();
        assertThat(current(carolId).counters().value("games")).isEqualTo(2.0);
        assertThat(current(carolId).counters().value("wins")).isEqualTo(1.0);
        assertThat(current(carolId).counters().value("scoreFor")).isEqualTo(30.0);         // 21 + 9
        assertThat(current(aliceId).counters().value("wins")).isEqualTo(1.0);
        assertThat(current(aliceId).group("PARTNER", String.valueOf(no(bobId))).value("games")).isEqualTo(2.0);
        assertThat(member(aliceId).counters().value("games")).as("all-time untouched").isEqualTo(3.0);
    }

    @Test
    void aNewRequestAfterAFailedRunRebuildsEveryMembersCurrentFromTheSessionsAndIgnoresWhatTheFailedRunLeft() throws Exception {
        countThreeGames();
        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk());
        resetRunner.processDue();
        // a failed run left a wrong current behind (a half-moved row), then the group went FAILED
        GroupMemberStats alice = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, aliceId, sportId)).orElseThrow();
        alice.setCurrentStats(Map.of("counters", "99,99"));
        groupMemberStatsRepository.save(alice);
        jdbcTemplate.update("UPDATE group_stats_reset SET state = 'FAILED' WHERE group_id = ?", groupId);

        reset(hostId, body(today.minusDays(8))).andExpect(status().isOk());
        assertThat(resetRepository.findById(groupId).orElseThrow().isRebuild()).isTrue();
        resetRunner.processDue();

        assertThat(current(aliceId).counters().value("games")).as("rebuilt, not delta-ed on the wrong base").isEqualTo(2.0);
        assertThat(resetRepository.findById(groupId).orElseThrow().isRebuild()).isFalse();
    }

    @Test
    void theStatisticsEngineCountsNothingForAGroupWhileItsRecountIsPendingAndCountsTheSessionAfterwards() throws Exception {
        countThreeGames();
        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk());       // PENDING, not recounted yet
        Long during = completedSession(groupId, venueId, 2);
        game(during, List.of(aliceId, bobId), List.of(carolId, danId), 21, 5);
        runner.processDue();
        SessionStatsJob job = jobRepository.findById(during).orElseThrow();
        assertThat(job.getStatus()).as("given back for a later tick, no attempt used up").isEqualTo(SessionStatsJob.Status.RETRY);
        assertThat(job.getAttempts()).isZero();
        assertThat(member(aliceId).counters().value("games")).as("nothing counted while pending").isEqualTo(3.0);

        resetRunner.processDue();
        jdbcTemplate.update("UPDATE session_stats_jobs SET next_attempt_at = ? WHERE session_id = ?",
                java.sql.Timestamp.from(Instant.now().minusSeconds(5)), during);
        runner.processDue();
        assertThat(jobRepository.findById(during).orElseThrow().getStatus()).isEqualTo(SessionStatsJob.Status.DONE);
        assertThat(member(aliceId).counters().value("games")).isEqualTo(4.0);
        assertThat(current(aliceId).counters().value("games")).as("ended after the date: in current").isEqualTo(2.0);
    }

    @Test
    void aSessionCountedWhileTheGroupSwitchWasOffIsNotTakenOutOfCurrent() throws Exception {
        groupSettingsRepository.save(GroupSessionSettings.builder().groupId(groupId).statisticsEnabled(false).build());
        Long off = completedSession(groupId, venueId, 10);
        game(off, List.of(carolId, danId), List.of(aliceId, bobId), 21, 8);
        runner.processDue();
        groupSettingsRepository.save(GroupSessionSettings.builder().groupId(groupId).statisticsEnabled(true).build());
        Long on = completedSession(groupId, venueId, 6);
        game(on, List.of(carolId, danId), List.of(aliceId, bobId), 21, 9);
        runner.processDue();
        assertThat(jobRepository.findById(off).orElseThrow().getResult().get("g")).isEqualTo(0);
        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk());
        resetRunner.processDue();
        // the session before the date was never in the group's rows: subtracting it must not take anything out of the real one
        assertThat(member(carolId).counters().value("games")).isEqualTo(1.0);
        assertThat(current(carolId).counters().value("games")).as("the 6-day session is before the date and leaves current").isNull();
    }

    @Test
    void aFailedRecountResumesAfterItsCursorAndNeverCountsAMemberTwice() throws Exception {
        countThreeGames();
        reset(hostId, body(today.minusDays(5))).andExpect(status().isOk());
        // one batch of the real recount, then the lease runs out as if the instance died: simulate by running it, then forcing it back to PENDING
        resetRunner.processDue();
        GroupStatsReset row = resetRepository.findById(groupId).orElseThrow();
        Map<String, Object> afterFirst = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, aliceId, sportId)).orElseThrow().getCurrentStats();
        // put it back to PENDING with the same token (a retry of the same run): every member row already carries the token and is skipped
        row.setState(GroupStatsReset.State.PENDING);
        row.setAppliedAt(null);
        row.setTargetAt(today.minusDays(5).atStartOfDay(ZONE).toInstant());
        row.setNextAttemptAt(Instant.now().minusSeconds(5));
        resetRepository.save(row);
        resetRunner.processDue();
        assertThat(groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, aliceId, sportId)).orElseThrow().getCurrentStats())
                .as("the stamped row was skipped, not subtracted a second time").isEqualTo(afterFirst);
    }

    // ---- two at once ------------------------------------------------------------------------------------------------------

    @Test
    void twoRequestsAtTheSameMomentGiveOneWinnerAndOneCodedConflict() throws Exception {
        java.util.concurrent.CyclicBarrier barrier = new java.util.concurrent.CyclicBarrier(2);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            List<java.util.concurrent.Future<Integer>> results = new ArrayList<>();
            for (int days : new int[]{3, 4}) {
                results.add(pool.submit(() -> {
                    barrier.await();
                    return reset(hostId, body(today.minusDays(days))).andReturn().getResponse().getStatus();
                }));
            }
            List<Integer> statuses = new ArrayList<>();
            for (java.util.concurrent.Future<Integer> result : results) {
                statuses.add(result.get(60, java.util.concurrent.TimeUnit.SECONDS));
            }
            assertThat(statuses).containsExactlyInAnyOrder(200, 409);
            assertThat(resetRepository.findById(groupId).orElseThrow().getToken()).as("one run was started").isEqualTo(1L);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void theRequestWaitsForAStatisticsCountInFlightAndTheCountsAfterItSeePending() throws Exception {
        java.util.concurrent.CountDownLatch holding = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newSingleThreadExecutor();
        try {
            // a count in flight: it share-locks the group's reset row for the whole of its transaction
            java.util.concurrent.Future<?> count = pool.submit(() -> new org.springframework.transaction.support.TransactionTemplate(transactionManager)
                    .executeWithoutResult(status -> {
                        resetGate.lockForCounting(groupId);
                        holding.countDown();
                        try {
                            Thread.sleep(700);
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                        }
                    }));
            assertThat(holding.await(30, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            long started = System.nanoTime();
            reset(hostId, body(today.minusDays(3))).andExpect(status().isOk());
            long waitedMs = (System.nanoTime() - started) / 1_000_000;
            count.get(30, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(waitedMs).as("the flip waited for the count that held the row").isGreaterThanOrEqualTo(400);
            // every count after the flip reads PENDING and counts nothing
            boolean mayCount = Boolean.TRUE.equals(transactionTemplate().execute(status -> resetGate.lockForCounting(groupId).mayCount()));
            assertThat(mayCount).isFalse();
        } finally {
            pool.shutdownNow();
        }
    }

    private org.springframework.transaction.support.TransactionTemplate transactionTemplate() {
        return new org.springframework.transaction.support.TransactionTemplate(transactionManager);
    }

    // ---- helpers of this test ----------------------------------------------------------------------------------------

    /** Three counted sessions: carol and dan beat alice and bob 10 and 6 days ago; alice and bob beat them 3 days ago. */
    private void countThreeGames() {
        Long s1 = completedSession(groupId, venueId, 10);
        game(s1, List.of(carolId, danId), List.of(aliceId, bobId), 21, 10);
        Long s2 = completedSession(groupId, venueId, 6);
        game(s2, List.of(carolId, danId), List.of(aliceId, bobId), 21, 12);
        Long s3 = completedSession(groupId, venueId, 3);
        game(s3, List.of(aliceId, bobId), List.of(carolId, danId), 21, 9);
        assertThat(runner.processDue()).isEqualTo(3);
        assertThat(jobRepository.findAll()).allMatch(job -> job.getStatus() == SessionStatsJob.Status.DONE);
    }

    private GroupStatsDoc current(UUID userId) {
        GroupMemberStats row = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, userId, sportId)).orElseThrow();
        return GroupStatsDoc.readCounters(new MemberStatsView(userId, row.getCurrentStats(), null));
    }

    private PlayerStatsDoc player(UUID userId) {
        return PlayerStatsDoc.read(userStatsRepository.findById(new UserSportStats.Key(userId, sportId)).orElseThrow());
    }

    /** The user id of the first player of the group board's first entry (it is a pair board: one of two players per entry). */
    private String boardFirst() throws Exception {
        String json = read(hostId, "/api/sessions/group/" + groupId + "/leaderboard").andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        com.fasterxml.jackson.databind.JsonNode first = new com.fasterxml.jackson.databind.ObjectMapper().readTree(json).at("/data/entries/0/players/0/id");
        return first.asText();
    }

    private static String body(LocalDate date) {
        return "{\"resetDate\":\"" + date + "\"}";
    }

    private org.springframework.test.web.servlet.ResultActions reset(UUID caller, String body) throws Exception {
        return mockMvc.perform(put("/api/sessions/group/{id}/stats-reset", groupId).header("Authorization", bearer(caller))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private org.springframework.test.web.servlet.ResultActions read(UUID caller, String path) throws Exception {
        return mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path).header("Authorization", bearer(caller)));
    }

    private org.springframework.test.web.servlet.ResultActions refresh(UUID caller, String path) throws Exception {
        return mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).header("Authorization", bearer(caller)));
    }

    // ---- fixtures copied from SessionStatsIntegrationTest ---------------------------------------------------------------

    private int no(UUID user) {
        return memberNumbers.getMemberNumbers(groupId, List.of(user)).get(user);
    }

    private GroupStatsDoc member(UUID userId) {
        GroupMemberStats row = groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, userId, sportId)).orElseThrow();
        return GroupStatsDoc.read(row);
    }

    private Long newSport(Map<String, Object> schema, boolean statisticsEnabled) {
        Long id = sportRepository.save(Sport.builder().name("SESSION-53 " + UUID.randomUUID()).isActive(true)
                .statisticsEnabled(statisticsEnabled).resultSchema(schema).build()).getId();
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
        return id;
    }

    private Long venue(Long countryId, Long regionId) {
        return locationRepository.save(Location.builder().sportId(sportId).name("Venue " + UUID.randomUUID())
                .timezone("Asia/Ho_Chi_Minh").createdBy(hostId).countryId(countryId).regionId(regionId).build()).getId();
    }

    private Long completedSession(Long sessionGroupId, Long locationId, long endedDaysAgo) {
        return completedSession(sessionGroupId, locationId, endedDaysAgo, sportId);
    }

    private Long completedSession(Long sessionGroupId, Long locationId, long endedDaysAgo, Long sessionSportId) {
        return session(sessionGroupId, locationId, SessionStatus.COMPLETED, endedDaysAgo, sessionSportId);
    }

    /** A session that ended {@code endedDaysAgo} days ago (0: a minute ago); the host and the four players are JOINED. */
    private Long session(Long sessionGroupId, Long locationId, SessionStatus status, long endedDaysAgo, Long sessionSportId) {
        Instant end = Instant.now().minus(Duration.ofDays(endedDaysAgo)).minusSeconds(60);
        Long postId = postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SESSION_POST)
                .content("Session: fixture").visibility("private").isActive(true).build()).getId();
        Long id = sessionRepository.save(Session.builder().title("Stats session")
                .groupId(sessionGroupId)
                .isPublic(sessionGroupId == null)
                .postId(postId)
                .sessionType(sessionGroupId == null ? SessionType.STANDALONE : SessionType.GROUP_RECURRING)
                .createdBy(hostId)
                .sportId(sessionSportId)
                .locationId(locationId)
                .scheduledStart(end.minus(Duration.ofHours(2)))
                .scheduledEndAt(end)
                .status(status)
                .capacity(9999)
                .feeType(FeeType.FREE)
                .initialSlot(0)
                .autoApprove(false)
                .build()).getId();
        for (UUID player : List.of(hostId, aliceId, bobId, carolId, danId)) {
            participantRepository.save(SessionParticipant.builder().sessionId(id).userId(player)
                    .status(ParticipantStatus.JOINED).build());
        }
        return id;
    }

    private Long game(Long sessionId, List<UUID> first, List<UUID> second, int firstScore, int secondScore) {
        return recordWithScores(sessionId, first, second, firstScore, secondScore);
    }

    private Long recordWithScores(Long sessionId, List<UUID> first, List<UUID> second, Integer firstScore, Integer secondScore) {
        List<Integer> a = new ArrayList<>();
        a.add(firstScore);
        List<Integer> b = new ArrayList<>();
        b.add(secondScore);
        Map<String, Object> data = Map.of("teams", List.of(
                Map.of("players", first.stream().map(UUID::toString).toList(), "scores", a),
                Map.of("players", second.stream().map(UUID::toString).toList(), "scores", b)));
        Instant now = Instant.now();
        return recordRepository.save(SessionRecord.builder().sessionId(sessionId).data(data)
                .clientRequestId(UUID.randomUUID()).createdBy(hostId).createdAt(now).updatedBy(hostId).updatedAt(now)
                .build()).getId();
    }

    /**
     * Badminton: doubles, one required score slot of 0 to 30, a scoreboard of games, wins and the two score sums grouped by
     * partner, and a ranking order. The one config the client and the server share (SESSION-53 rework).
     */
    private static Map<String, Object> badmintonSchema() {
        return doublesSchema(Map.of(
                "columns", List.of("games", "wins", "scoreFor", "scoreAgainst"),
                "groupBy", List.of(Map.of("by", "PARTNER"))),
                Map.of("sort", List.of(Map.of("by", "wins", "dir", "DESC"), Map.of("by", "games", "dir", "ASC"))));
    }

    /** The doubles sport with the given scoreboard and ranking blocks; {@code null} leaves the block out. */
    private static Map<String, Object> doublesSchema(Map<String, Object> scoreboard, Map<String, Object> ranking) {
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("data", doublesData());
        if (scoreboard != null) {
            record.put("scoreboard", scoreboard);
        }
        if (ranking != null) {
            record.put("ranking", ranking);
        }
        return Map.of("version", 1, "maxRecords", 100, "record", record);
    }

    private static Map<String, Object> doublesData() {
        return Map.of("type", "COMPETITIVE",
                "playersPerSide", Map.of("min", 1, "max", 2),
                "score", Map.of("slot", List.of(Map.of("required", true, "rule", ">=0&<=30"))));
    }
}
