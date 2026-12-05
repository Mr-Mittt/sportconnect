package com.sportconnect.integration;

import com.sportconnect.group.api.service.GroupMemberNumberService;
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
import com.sportconnect.session.api.dto.SeasonCollectionMode;
import com.sportconnect.session.api.dto.SeasonLinksRequest;
import com.sportconnect.session.api.dto.SeasonStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import com.sportconnect.session.api.service.GroupSeasonService;
import com.sportconnect.session.entity.GroupSessionSettings;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.record.SessionRecord;
import com.sportconnect.session.record.SessionRecordRepository;
import com.sportconnect.session.repository.GroupSessionSettingsRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.session.season.GroupSeason;
import com.sportconnect.session.season.GroupSeasonRepository;
import com.sportconnect.session.season.GroupSeasonSession;
import com.sportconnect.session.season.GroupSeasonSessionRepository;
import com.sportconnect.session.season.SeasonLinkState;
import com.sportconnect.session.season.SeasonTransitions;
import com.sportconnect.session.stats.GroupMemberStats;
import com.sportconnect.session.stats.GroupMemberStatsRepository;
import com.sportconnect.session.stats.GroupStatsDoc;
import com.sportconnect.session.stats.SeasonMemberStats;
import com.sportconnect.session.stats.SeasonMemberStatsRepository;
import com.sportconnect.session.stats.MemberH2hDoc;
import com.sportconnect.session.stats.SeasonStatsCounter;
import com.sportconnect.session.stats.SessionStatsJobRepository;
import com.sportconnect.session.stats.SessionStatsRunner;
import com.sportconnect.session.stats.StatBoardChangeRepository;
import com.sportconnect.session.stats.StatBoardRunRepository;
import com.sportconnect.session.stats.UserSportStatsRepository;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.dto.SystemCode;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SESSION-55 slice 2: what a season counts, through the real Spring context and the H2 schema. A completed group session the statistics engine
 * counts is counted, in the same transaction, into every {@code ONGOING} or {@code COMPLETED} season that wants it (AUTO: its start inside the
 * season's range; MANUAL: linked), exactly as the group's own member row, partners and head-to-head are counted, through the season's own stat
 * list and whether or not the group's statistics switch is on. The season's ledger makes a repeat a no-op; unlinking a session subtracts exactly
 * what it added; finalising sweeps the sessions the engine has not counted yet straight into the season without touching their job row.
 *
 * <p>Seasons are written through the repository (the creation rules are {@code GroupSeasonIntegrationTest}'s), with their own stat list. Threads
 * on H2 in one JVM prove the portable lock and ledger logic, not PostgreSQL's own lock behaviour.
 */
class SeasonCountingIntegrationTest extends RedisBaseIT {

    private static final Integer ROLE_OWNER = 1;
    private static final Integer ROLE_ADMIN = 2;
    private static final Integer ROLE_MEMBER = 3;

    @Autowired private SessionStatsRunner runner;
    @Autowired private SeasonStatsCounter counter;
    @Autowired private com.sportconnect.session.season.SeasonRowLock rowLock;
    @Autowired private org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Autowired private SeasonTransitions transitions;
    @Autowired private GroupSeasonService seasonService;
    @Autowired private GroupSeasonRepository seasonRepository;
    @Autowired private GroupSeasonSessionRepository linkRepository;
    @Autowired private SeasonMemberStatsRepository seasonMemberRepository;
    @Autowired private GroupMemberNumberService memberNumbers;
    @Autowired private SessionStatsJobRepository jobRepository;
    @Autowired private UserSportStatsRepository userStatsRepository;
    @Autowired private GroupMemberStatsRepository groupMemberStatsRepository;
    @Autowired private GroupMemberNumberRepository memberNumberRepository;
    @Autowired private GroupMemberNumberCounterRepository memberNumberCounterRepository;
    @Autowired private StatBoardChangeRepository boardChangeRepository;
    @Autowired private StatBoardRunRepository boardRunRepository;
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
        sportId = sportRepository.save(Sport.builder().name("SESSION-55 stats " + UUID.randomUUID()).isActive(true)
                .statisticsEnabled(true).resultSchema(badmintonSchema()).build()).getId();
        evictSportCache();
        groupId = groupRepository.save(Group.builder().countryId(1L).regionId(1L).groupName("Season stats " + UUID.randomUUID())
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
    }

    @AfterEach
    void tearDown() {
        clearAll();
    }

    private void clearAll() {
        seasonMemberRepository.deleteAll();
        linkRepository.deleteAll();
        seasonRepository.deleteAll();
        boardRunRepository.deleteAll();
        boardChangeRepository.deleteAll();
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
        evictSportCache();
    }

    private void evictSportCache() {
        if (cacheManager.getCache("sports") != null) {
            cacheManager.getCache("sports").clear();
        }
    }

    // ---- the engine counts a session into the seasons that want it -----------------------------------------------------------

    @Test
    void anOngoingAutoSeason_countsASessionTheEngineCounts_asTheGroupDoes_andRemembersItInItsLedger() {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        Long won = game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long lost = game(sessionId, List.of(carolId, danId), List.of(aliceId, bobId), 21, 18);

        assertThat(runner.processDue()).isEqualTo(1);

        GroupStatsDoc alice = seasonDoc(season.getId(), aliceId);
        assertThat(alice.counters().value("games")).isEqualTo(2.0);
        assertThat(alice.counters().value("wins")).isEqualTo(1.0);
        assertThat(alice.counters().value("scoreFor")).isEqualTo(39.0);
        assertThat(alice.counters().value("sessions")).isEqualTo(1.0);
        assertThat(alice.groupings().get("PARTNER")).hasSize(1);
        assertThat(alice.hasPointer(won)).isTrue();
        assertThat(alice.hasPointer(lost)).isTrue();
        // the group's own member row counts the same, through the group's list: the season is the same numbers for the same games
        GroupStatsDoc groupAlice = groupDoc(aliceId);
        assertThat(groupAlice.counters().encode()).isEqualTo(alice.counters().encode());
        // the head-to-head of the two pairs
        // SESSION-87: each member's own view, in the season's member row; alice won one and lost one against both, with bob as her partner
        MemberH2hDoc aliceH2h = MemberH2hDoc.read(seasonMemberRepository.findById(new SeasonMemberStats.Key(season.getId(), aliceId))
                .orElseThrow().getH2h());
        assertThat(aliceH2h.seq()).isEqualTo(2);
        assertThat(aliceH2h.opponents().values()).hasSize(2).allSatisfy(entry -> assertThat(entry).startsWith(1L, 1L));
        assertThat(aliceH2h.pairCount()).isEqualTo(1);
        assertThat(aliceH2h.pairs().values().iterator().next().values().iterator().next()).startsWith(1L, 1L);
        // the ledger holds the session with its records and the players given a sessions count
        Map<String, Object> entry = ledgerEntry(season.getId(), sessionId);
        assertThat((List<?>) entry.get("g")).hasSize(2);
        assertThat((List<?>) entry.get("p")).hasSize(5);   // the host and the four players were JOINED
        // the job row says the engine's own counting is untouched by the season
        assertThat(jobRepository.findById(sessionId).orElseThrow().getCounted()).isEqualTo(2);
    }

    @Test
    void aSeasonThatIsNotCounting_orWhoseRangeMissesTheSession_orWhoseModeIsManualWithNoLink_countsNothing() {
        GroupSeason scheduled = season(SeasonStatus.SCHEDULED, SeasonCollectionMode.AUTO, -10, 10);
        GroupSeason cancelled = season(SeasonStatus.CANCELLED, SeasonCollectionMode.AUTO, -10, 10);
        GroupSeason finalised = season(SeasonStatus.FINALISED, SeasonCollectionMode.AUTO, -10, 10);
        GroupSeason elsewhere = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, 3, 8);          // starts after the session
        GroupSeason manualNoLink = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        GroupSeason counting = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -10, 10);     // COMPLETED still counts
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);

        runner.processDue();

        for (GroupSeason none : List.of(scheduled, cancelled, finalised, elsewhere, manualNoLink)) {
            assertThat(seasonRows(none.getId())).as("season %s", none.getStatus()).isEmpty();
            assertThat(reload(none.getId()).getCountedSessions()).isEmpty();
        }
        assertThat(seasonRows(counting.getId())).isNotEmpty();
    }

    @Test
    void aManualSeasonCountsOnlyTheSessionsLinkedToIt() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long linked = completedSession(2);
        game(linked, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long notLinked = completedSession(3);
        game(notLinked, List.of(aliceId, bobId), List.of(carolId, danId), 21, 12);
        linkRepository.save(new GroupSeasonSession(manual.getId(), linked, hostId, Instant.now()));

        runner.processDue();

        assertThat(seasonDoc(manual.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(linked));
    }

    @Test
    void aSeasonKeepsCounting_whenTheGroupSwitchesItsStatisticsOff() {
        GroupSessionSettings settings = groupSettingsRepository.findById(groupId).orElseThrow();
        settings.setStatisticsEnabled(false);
        groupSettingsRepository.save(settings);
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);

        runner.processDue();

        assertThat(groupMemberStatsRepository.findAll()).isEmpty();
        assertThat(seasonDoc(season.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
    }

    @Test
    void countingTheSameSessionAgain_changesNothing_theLedgerIsTheGuard() {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();
        String before = rowsOf(season.getId());

        assertThat(counter.countSession(sessionRepository.findById(sessionId).orElseThrow())).isZero();

        assertThat(rowsOf(season.getId())).isEqualTo(before);
        assertThat(seasonDoc(season.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
    }

    @Test
    void aLinkOutsideTheSeasonsRange_isNeverCounted_evenWhenTheRowIsThere() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, 3, 8);        // starts after the session
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        // written straight to the table: the API refuses such a link, the counter must not trust the row
        linkRepository.save(new GroupSeasonSession(manual.getId(), sessionId, hostId, Instant.now()));

        runner.processDue();

        assertThat(seasonRows(manual.getId())).isEmpty();
        assertThat(reload(manual.getId()).getCountedSessions()).isEmpty();
    }

    @Test
    void aSessionUnlinkedWhileTheEngineWaitsForTheSeasonsLock_isNotCounted() throws Exception {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        linkRepository.save(new GroupSeasonSession(manual.getId(), sessionId, hostId, Instant.now()));
        Session session = sessionRepository.findById(sessionId).orElseThrow();
        org.springframework.transaction.support.TransactionTemplate template =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CyclicBarrier locked = new CyclicBarrier(2);
        Future<?> owner = pool.submit(() -> template.executeWithoutResult(tx -> {
            rowLock.lock(manual.getId());                       // the owner holds the season's row and unlinks, not yet committed
            linkRepository.deleteBySeasonIdAndSessionIdInAndState(manual.getId(), List.of(sessionId), SeasonLinkState.LINKED);
            try {
                locked.await(10, TimeUnit.SECONDS);
                Thread.sleep(700);                               // long enough for the engine to select the season and wait on its lock
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }));
        locked.await(10, TimeUnit.SECONDS);
        Future<Integer> engine = pool.submit(() -> counter.countSession(session));
        owner.get(30, TimeUnit.SECONDS);

        // the engine had selected the season while the link still showed; under the lock it sees the link gone and counts nothing
        assertThat(engine.get(30, TimeUnit.SECONDS)).isZero();
        pool.shutdown();
        assertThat(seasonRows(manual.getId())).isEmpty();
    }

    // ---- linking and unlinking: add counts, remove subtracts exactly ------------------------------------------------------------------

    @Test
    void linkingASessionTheEngineAlreadyFinished_countsItAtOnce_andUnlinkingItSubtractsExactlyWhatItAdded() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long keep = completedSession(2);
        game(keep, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long drop = completedSession(3);
        game(drop, List.of(aliceId, carolId), List.of(bobId, danId), 21, 10);
        game(drop, List.of(aliceId, bobId), List.of(carolId, danId), 15, 21);
        runner.processDue();    // the engine counts both sessions; the season is MANUAL with no link, so it counts none
        assertThat(seasonRows(manual.getId())).isEmpty();

        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(keep)).build());
        String afterKeep = rowsOf(manual.getId());
        assertThat(seasonDoc(manual.getId(), aliceId).counters().value("games")).isEqualTo(1.0);

        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(drop)).build());
        GroupStatsDoc alice = seasonDoc(manual.getId(), aliceId);
        assertThat(alice.counters().value("games")).isEqualTo(3.0);
        assertThat(alice.counters().value("sessions")).isEqualTo(2.0);
        assertThat(alice.groupings().get("PARTNER")).hasSize(2);   // bob (twice, in two sessions) and carol

        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(drop)).build());

        // back to exactly the state with only the kept session: counters, partners, pointers, head-to-head
        assertThat(rowsOf(manual.getId())).isEqualTo(afterKeep);
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(keep));
        assertThat(linkRepository.countBySeasonIdAndState(manual.getId(), SeasonLinkState.LINKED)).isEqualTo(1);
    }

    @Test
    void unlinkingASessionAfterANonJoinedPlayerLeftTheGroup_stillSubtractsExactlyWhatItAdded() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long keep = completedSession(2);
        game(keep, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long drop = completedSession(3);
        participantRepository.delete(participantRepository.findBySessionIdAndUserId(drop, danId).orElseThrow());
        game(drop, List.of(aliceId, carolId), List.of(bobId, danId), 21, 10);
        runner.processDue();
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(keep)).build());
        String afterKeep = rowsOf(manual.getId());
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(drop)).build());
        assertThat(seasonDoc(manual.getId(), danId).counters().value("games")).isEqualTo(2.0);

        groupMemberRepository.deleteAll(groupMemberRepository.findAll().stream()
                .filter(m -> danId.equals(m.getUserId())).toList());
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(drop)).build());

        assertThat(rowsOf(manual.getId())).isEqualTo(afterKeep);
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(keep));
    }

    @Test
    void unlinkingSeveralSessionsInOneCall_subtractsThemAllInOnePass_andLeavesExactlyTheOneKept() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long keep = completedSession(2);
        game(keep, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long dropOne = completedSession(3);
        game(dropOne, List.of(aliceId, carolId), List.of(bobId, danId), 21, 10);
        game(dropOne, List.of(aliceId, bobId), List.of(carolId, danId), 15, 21);
        Long dropTwo = completedSession(4);
        game(dropTwo, List.of(bobId, danId), List.of(aliceId, carolId), 21, 19);
        runner.processDue();
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(keep)).build());
        String onlyKeep = rowsOf(manual.getId());
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(dropOne, dropTwo)).build());
        assertThat(seasonDoc(manual.getId(), aliceId).counters().value("games")).isEqualTo(4.0);
        assertThat(reload(manual.getId()).getCountedSessions()).hasSize(3);

        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(dropOne, dropTwo, 987654L)).build());

        assertThat(rowsOf(manual.getId())).isEqualTo(onlyKeep);
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(keep));
        assertThat(linkRepository.countBySeasonIdAndState(manual.getId(), SeasonLinkState.LINKED)).isEqualTo(1);
    }

    @Test
    void removingTheOnlyCountedSession_emptiesTheSeasonsRows_andDeletesTheEntriesItEmptied() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());
        assertThat(seasonDoc(manual.getId(), aliceId).groupings().get("PARTNER")).isNotEmpty();

        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());

        GroupStatsDoc alice = seasonDoc(manual.getId(), aliceId);
        assertThat(alice.counters().isZero()).isTrue();
        assertThat(alice.groupings()).isEmpty();                      // the partner entry the subtraction emptied is gone
        assertThat(alice.hasPointer(recordIdsOf(sessionId).get(0))).isFalse();
        assertThat(seasonRows(manual.getId())).allSatisfy(row -> assertThat(MemberH2hDoc.read(row.getH2h()).isEmpty()).isTrue());   // the head-to-head went with the games
        assertThat(reload(manual.getId()).getCountedSessions()).isEmpty();
    }

    @Test
    void unlinkingASessionTheSeasonNeverCounted_onlyDeletesTheLink() {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long sessionId = completedSession(0);          // not counted by the engine yet (inside its guard)
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());
        assertThat(seasonRows(manual.getId())).isEmpty();      // linked, waiting for the engine or the sweep

        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());

        assertThat(linkRepository.countBySeasonIdAndState(manual.getId(), SeasonLinkState.LINKED)).isZero();
        assertThat(seasonRows(manual.getId())).isEmpty();
    }

    // ---- finalising ----------------------------------------------------------------------------------------------------------------

    @Test
    void anOwnerFinalisesAtOnce_theSessionsTheEngineHasNotCountedAreCountedStraightIn_andTheirJobRowIsNotTouched() throws Exception {
        GroupSeason season = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -10, 10);
        Long counted = completedSession(2);
        game(counted, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();                                      // the engine counts it into the season by itself
        Long fresh = completedSession(0);                          // ended a minute ago: inside the guard, the engine will not take it
        game(fresh, List.of(aliceId, bobId), List.of(carolId, danId), 21, 9);
        assertThat(runner.processDue()).isZero();
        assertThat(seasonDoc(season.getId(), aliceId).counters().value("games")).isEqualTo(1.0);

        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + season.getId() + "/finalise")
                        .header("Authorization", bearer(hostId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FINALISED"))
                .andExpect(jsonPath("$.data.finalisedAt").exists());

        assertThat(seasonDoc(season.getId(), aliceId).counters().value("games")).isEqualTo(2.0);
        assertThat(reload(season.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(counted), String.valueOf(fresh));
        assertThat(jobRepository.findById(fresh)).as("the sweep never touches the session's statistics job").isEmpty();
        assertThat(postRepository.findAll()).extracting(Post::getSystemCode).contains(SystemCode.GROUP_SEASON_FINALISED);

        // the engine counts that session into the players' and the group's rows later, and the finalised season stays as it was
        Session later = sessionRepository.findById(fresh).orElseThrow();
        later.setScheduledStart(Instant.now().minus(Duration.ofDays(3)));
        later.setScheduledEndAt(Instant.now().minus(Duration.ofDays(3)).plusSeconds(3600));
        sessionRepository.save(later);
        assertThat(runner.processDue()).isEqualTo(1);
        assertThat(seasonDoc(season.getId(), aliceId).counters().value("games")).isEqualTo(2.0);
        assertThat(groupDoc(aliceId).counters().value("games")).isEqualTo(2.0);
    }

    @Test
    void finalisingAManualSeason_countsTheLinkedSessionsTheEngineHasNotCountedYet_andOnlyThose() throws Exception {
        GroupSeason manual = season(SeasonStatus.COMPLETED, SeasonCollectionMode.MANUAL, -10, 10);
        Long linkedFresh = completedSession(0);           // completed a minute ago, inside the guard: the engine will not take it yet
        game(linkedFresh, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long notLinked = completedSession(0);              // in the range, but nobody linked it
        game(notLinked, List.of(aliceId, bobId), List.of(carolId, danId), 21, 9);
        linkRepository.save(new GroupSeasonSession(manual.getId(), linkedFresh, hostId, Instant.now()));
        assertThat(runner.processDue()).isZero();
        assertThat(seasonRows(manual.getId())).isEmpty();

        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + manual.getId() + "/finalise")
                        .header("Authorization", bearer(hostId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FINALISED"));

        assertThat(seasonDoc(manual.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(linkedFresh));
        assertThat(jobRepository.findById(linkedFresh)).isEmpty();      // the sweep leaves the statistics job alone
    }

    @Test
    void finalising_isForACompletedSeasonOnly_andForTheGroupsOwnersAndAdmins() throws Exception {
        GroupSeason ongoing = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        GroupSeason completed = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -30, -20);

        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + ongoing.getId() + "/finalise")
                        .header("Authorization", bearer(adminId)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("SESSION_SEASON_NOT_FINALISABLE"));
        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + completed.getId() + "/finalise")
                        .header("Authorization", bearer(plainMemberId)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_ADMIN_REQUIRED"));
        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + completed.getId() + "/finalise")
                        .header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + completed.getId() + "/finalise")
                        .header("Authorization", bearer(adminId)))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + completed.getId() + "/finalise")
                        .header("Authorization", bearer(hostId)))
                .andExpect(status().isConflict());          // already finalised: nothing is done twice
        assertThat(reload(completed.getId()).getStatus()).isEqualTo(SeasonStatus.FINALISED);
    }

    @Test
    void theStatusJob_finalisesACompletedSeasonOnlyAfterTheGuard_andSweepsTheLastSessions() {
        GroupSeason insideGuard = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -12, 0);
        // ended a minute ago: inside the 24-hour guard
        insideGuard.setEndAt(Instant.now().minusSeconds(60));
        seasonRepository.save(insideGuard);
        GroupSeason pastGuard = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -40, -30);
        Long sweepMe = sessionAt(Instant.now().minus(Duration.ofDays(31)));
        game(sweepMe, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);

        assertThat(transitions.tick()).isEqualTo(1);

        assertThat(reload(insideGuard.getId()).getStatus()).isEqualTo(SeasonStatus.COMPLETED);
        assertThat(reload(pastGuard.getId()).getStatus()).isEqualTo(SeasonStatus.FINALISED);
        assertThat(seasonDoc(pastGuard.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        assertThat(jobRepository.findById(sweepMe)).isEmpty();
        assertThat(transitions.tick()).isZero();
    }

    // ---- reads ------------------------------------------------------------------------------------------------------------------------

    @Test
    void theSeasonsStatisticsAreForTheGroupsMembers_andAnswerTheSameShapeAsTheGroups() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();
        String base = "/api/sessions/group/" + groupId + "/seasons/" + season.getId();

        mockMvc.perform(get(base + "/stats").header("Authorization", bearer(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.columns[0]").value("games"))
                .andExpect(jsonPath("$.data.members.totalElements").value(5))
                .andExpect(jsonPath("$.data.members.content[0].values.games").value(1.0));
        mockMvc.perform(get(base + "/stats/members/" + aliceId).header("Authorization", bearer(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totals.games").value(1.0))
                .andExpect(jsonPath("$.data.partners.length()").value(1));
        mockMvc.perform(get(base + "/stats").header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_MEMBER_REQUIRED"));
        mockMvc.perform(get("/api/sessions/group/" + groupId + "/seasons/999999/stats").header("Authorization", bearer(adminId)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("SESSION_SEASON_NOT_FOUND"));
    }

    // ---- SESSION-76: the head-to-head reads ---------------------------------------------------------------------------------------

    /**
     * Three games of one session: alice and bob beat carol and dan, alice and carol beat bob and dan, carol and dan beat alice and bob. From
     * alice's side: against dan 3 games (2 wins, 1 loss), carol 2 (1, 1), bob 1 (1, 0); with bob against carol and dan 2 games (1, 1), with carol
     * against bob and dan 1 game (1, 0).
     */
    private GroupSeason countedThreeGames() {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        game(sessionId, List.of(aliceId, carolId), List.of(bobId, danId), 21, 18);
        game(sessionId, List.of(carolId, danId), List.of(aliceId, bobId), 21, 10);
        assertThat(runner.processDue()).isEqualTo(1);
        return season;
    }

    private String groupH2h() {
        return "/api/sessions/group/" + groupId + "/h2h/members/";
    }

    private String seasonH2h(GroupSeason season) {
        return "/api/sessions/group/" + groupId + "/seasons/" + season.getId() + "/h2h/members/";
    }

    @Test
    void theGroupsAndTheSeasonsHeadToHeadAnswerFromEachMembersOwnRow_inAllFourShapes() throws Exception {
        GroupSeason season = countedThreeGames();
        for (String base : List.of(groupH2h(), seasonH2h(season))) {
            // a player against every opponent: most games first
            mockMvc.perform(get(base + aliceId + "/opponents").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.player.id").value(aliceId.toString()))
                    .andExpect(jsonPath("$.data.total").value(3))
                    .andExpect(jsonPath("$.data.items[0].opponent.id").value(danId.toString()))
                    .andExpect(jsonPath("$.data.items[0].record.wins").value(2))
                    .andExpect(jsonPath("$.data.items[0].record.losses").value(1))
                    .andExpect(jsonPath("$.data.items[0].record.games").value(3))
                    .andExpect(jsonPath("$.data.items[0].record.draws").doesNotExist())
                    .andExpect(jsonPath("$.data.items[1].opponent.id").value(carolId.toString()))
                    .andExpect(jsonPath("$.data.items[2].opponent.id").value(bobId.toString()));
            // a player against a player
            mockMvc.perform(get(base + aliceId + "/opponents/" + danId).header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.opponent.id").value(danId.toString()))
                    .andExpect(jsonPath("$.data.record.wins").value(2))
                    .andExpect(jsonPath("$.data.record.losses").value(1));
            // dan's own row says the same from dan's side
            mockMvc.perform(get(base + danId + "/opponents/" + aliceId).header("Authorization", bearer(plainMemberId)))
                    .andExpect(jsonPath("$.data.record.wins").value(1))
                    .andExpect(jsonPath("$.data.record.losses").value(2));
            // a pair against every opposing pair, with one partner
            mockMvc.perform(get(base + aliceId + "/partners/" + bobId + "/pairs").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.total").value(1))
                    .andExpect(jsonPath("$.data.capped").value(false))
                    .andExpect(jsonPath("$.data.items[0].opposing.length()").value(2))
                    .andExpect(jsonPath("$.data.items[0].record.wins").value(1))
                    .andExpect(jsonPath("$.data.items[0].record.losses").value(1));
            // a pair against a pair, the opposing players in either order
            for (String order : List.of(carolId + "/" + danId, danId + "/" + carolId)) {
                mockMvc.perform(get(base + aliceId + "/partners/" + bobId + "/pairs/" + order).header("Authorization", bearer(plainMemberId)))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.record.games").value(2))
                        .andExpect(jsonPath("$.data.capped").value(false));
            }
            mockMvc.perform(get(base + aliceId + "/partners/" + carolId + "/pairs/" + bobId + "/" + danId)
                            .header("Authorization", bearer(plainMemberId)))
                    .andExpect(jsonPath("$.data.record.wins").value(1))
                    .andExpect(jsonPath("$.data.record.losses").value(0));
        }
    }

    @Test
    void theSeasonReadsItsOwnRows_aGameOutsideTheSeasonIsInTheGroupsHeadToHeadOnly() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        game(completedSession(2), List.of(aliceId), List.of(danId), 21, 10);       // inside the season
        game(completedSession(20), List.of(aliceId), List.of(danId), 21, 10);      // 20 days ago: before the season began
        runner.processDue();

        mockMvc.perform(get(groupH2h() + aliceId + "/opponents/" + danId).header("Authorization", bearer(plainMemberId)))
                .andExpect(jsonPath("$.data.record.wins").value(2));
        mockMvc.perform(get(seasonH2h(season) + aliceId + "/opponents/" + danId).header("Authorization", bearer(plainMemberId)))
                .andExpect(jsonPath("$.data.record.wins").value(1));
    }

    @Test
    void aReadNeverAllocatesAMemberNumber() throws Exception {
        GroupSeason season = countedThreeGames();
        long numbered = memberNumberRepository.count();
        UUID nobody = UUID.randomUUID();
        UUID nobodyElse = UUID.randomUUID();

        for (String base : List.of(groupH2h(), seasonH2h(season))) {
            mockMvc.perform(get(base + nobody + "/opponents").header("Authorization", bearer(plainMemberId))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.items.length()").value(0)).andExpect(jsonPath("$.data.total").value(0));
            mockMvc.perform(get(base + aliceId + "/opponents/" + nobody).header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.record").doesNotExist());
            mockMvc.perform(get(base + aliceId + "/partners/" + nobody + "/pairs").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(0));
            mockMvc.perform(get(base + aliceId + "/partners/" + bobId + "/pairs/" + nobody + "/" + nobodyElse)
                            .header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.record").doesNotExist());
        }

        assertThat(memberNumberRepository.count()).as("a GET must not number anyone").isEqualTo(numbered);
    }

    @Test
    void aMemberWhoLeftOrWasDeactivatedIsStillShown_andAMemberWithNoGamesGetsAnEmptyAnswer() throws Exception {
        GroupSeason season = countedThreeGames();
        com.sportconnect.user.entity.User dan = userRepository.findById(danId).orElseThrow();
        dan.setIsActive(false);
        userRepository.save(dan);
        groupMemberRepository.findAll().stream().filter(m -> m.getUserId().equals(carolId)).forEach(groupMemberRepository::delete);

        for (String base : List.of(groupH2h(), seasonH2h(season))) {
            // dan is deactivated and carol left: both are shown as opponents, with their names
            mockMvc.perform(get(base + aliceId + "/opponents").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.items[0].opponent.id").value(danId.toString()))
                    .andExpect(jsonPath("$.data.items[0].opponent.fullName").isNotEmpty())
                    .andExpect(jsonPath("$.data.items[1].opponent.id").value(carolId.toString()))
                    .andExpect(jsonPath("$.data.items[1].opponent.fullName").isNotEmpty());
            // the member who left is readable too
            mockMvc.perform(get(base + carolId + "/opponents").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(3));
            // a member who never played has no row: an empty answer, not a 404
            mockMvc.perform(get(base + plainMemberId + "/opponents").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        }
    }

    @Test
    void theHeadToHeadReadsAreMembersOnly_andTheErrorsAreCoded() throws Exception {
        GroupSeason season = countedThreeGames();
        List<String> paths = List.of("/opponents", "/opponents/" + danId, "/partners/" + bobId + "/pairs",
                "/partners/" + bobId + "/pairs/" + carolId + "/" + danId);
        for (String base : List.of(groupH2h(), seasonH2h(season))) {
            for (String path : paths) {
                mockMvc.perform(get(base + aliceId + path).header("Authorization", bearer(outsiderId)))
                        .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_MEMBER_REQUIRED"));
                mockMvc.perform(get(base + aliceId + path)).andExpect(status().isUnauthorized());
            }
        }
        // a missing group answers like a non-member; a missing season is its own 404
        mockMvc.perform(get("/api/sessions/group/987654/h2h/members/" + aliceId + "/opponents").header("Authorization", bearer(plainMemberId)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("SESSION_GROUP_MEMBER_REQUIRED"));
        mockMvc.perform(get("/api/sessions/group/" + groupId + "/seasons/987654/h2h/members/" + aliceId + "/opponents")
                        .header("Authorization", bearer(plainMemberId)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("SESSION_SEASON_NOT_FOUND"));
        // a deactivated caller is refused by the per-request gate (created inactive: the gate caches an account's state for a minute)
        UUID inactive = createUserWithRoles(false, "USER");
        groupMemberRepository.save(GroupMember.builder().groupId(groupId).userId(inactive).roleId(ROLE_MEMBER).build());
        mockMvc.perform(get(groupH2h() + aliceId + "/opponents").header("Authorization", bearer(inactive)))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get(seasonH2h(season) + aliceId + "/opponents").header("Authorization", bearer(inactive)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void theHeadToHeadListsArePaged_aBadPageIs400OnTheGroupAndTheSeasonClamps() throws Exception {
        GroupSeason season = countedThreeGames();

        mockMvc.perform(get(groupH2h() + aliceId + "/opponents?page=1&size=2").header("Authorization", bearer(plainMemberId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].opponent.id").value(bobId.toString())).andExpect(jsonPath("$.data.total").value(3));
        for (String query : List.of("?page=-1", "?size=0", "?size=51")) {
            mockMvc.perform(get(groupH2h() + aliceId + "/opponents" + query).header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isBadRequest());
        }
        // the season endpoints clamp the way its statistics endpoints do
        mockMvc.perform(get(seasonH2h(season) + aliceId + "/opponents?size=500").header("Authorization", bearer(plainMemberId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(3));
    }

    @Test
    void whileTheSportsStatisticsAreSwitchedOffTheHeadToHeadAnswersEmptyAndTheRowsStay() throws Exception {
        GroupSeason season = countedThreeGames();
        Sport sport = sportRepository.findById(sportId).orElseThrow();
        sport.setStatisticsEnabled(false);
        sportRepository.save(sport);
        evictSportCache();

        for (String base : List.of(groupH2h(), seasonH2h(season))) {
            mockMvc.perform(get(base + aliceId + "/opponents").header("Authorization", bearer(plainMemberId)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        }
        assertThat(seasonRows(season.getId())).isNotEmpty();

        sport.setStatisticsEnabled(true);
        sportRepository.save(sport);
        evictSportCache();
        mockMvc.perform(get(groupH2h() + aliceId + "/opponents").header("Authorization", bearer(plainMemberId)))
                .andExpect(jsonPath("$.data.total").value(3));
    }

    // ---- two at once -------------------------------------------------------------------------------------------------------------------

    @Test
    void twoThreadsCountingTheSameSessionIntoTheSameSeason_countItOnce() throws Exception {
        GroupSeason season = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Session session = sessionRepository.findById(sessionId).orElseThrow();

        int threads = 4;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CyclicBarrier barrier = new CyclicBarrier(threads);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            Callable<Integer> task = () -> {
                barrier.await(10, TimeUnit.SECONDS);
                return counter.countSession(session);
            };
            results.add(pool.submit(task));
        }
        int total = 0;
        for (Future<Integer> result : results) {
            total += result.get(60, TimeUnit.SECONDS);
        }
        pool.shutdown();

        assertThat(total).isEqualTo(1);
        assertThat(seasonDoc(season.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        assertThat(reload(season.getId()).getCountedSessions()).hasSize(1);
    }

    @Test
    void theEngineCountingASession_andAnOwnerUnlinkingAnotherOnTheSameSeason_bothTakeEffect() throws Exception {
        GroupSeason manual = season(SeasonStatus.ONGOING, SeasonCollectionMode.MANUAL, -10, 10);
        Long counted = completedSession(2);
        game(counted, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long other = completedSession(3);
        game(other, List.of(aliceId, bobId), List.of(carolId, danId), 21, 12);
        runner.processDue();
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(counted)).build());
        Long incoming = completedSession(1);
        game(incoming, List.of(aliceId, carolId), List.of(bobId, danId), 21, 10);
        linkRepository.save(new GroupSeasonSession(manual.getId(), incoming, hostId, Instant.now()));
        Session incomingSession = sessionRepository.findById(incoming).orElseThrow();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CyclicBarrier barrier = new CyclicBarrier(2);
        Future<Integer> engine = pool.submit(() -> {
            barrier.await(10, TimeUnit.SECONDS);
            return counter.countSession(incomingSession);
        });
        Future<?> owner = pool.submit(() -> {
            barrier.await(10, TimeUnit.SECONDS);
            return seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(counted)).build());
        });
        assertThat(engine.get(60, TimeUnit.SECONDS)).isEqualTo(1);
        owner.get(60, TimeUnit.SECONDS);
        pool.shutdown();

        // whichever ran first, the season holds the incoming session and no longer the removed one
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(incoming));
        assertThat(seasonDoc(manual.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
    }

    // ---- SESSION-91: an AUTO season unlinks and links sessions, the gates read the END time ----------------------------------------

    /** Each member's counters and groupings, without the history order (a recount puts a session's pointers first), for "the same numbers". */
    private Map<UUID, List<Object>> numbersOf(Long seasonId) {
        Map<UUID, List<Object>> numbers = new LinkedHashMap<>();
        seasonRows(seasonId).forEach(row -> {
            GroupStatsDoc doc = GroupStatsDoc.read(row);
            Map<String, Map<String, String>> groupings = new java.util.TreeMap<>();
            doc.groupings().forEach((by, entries) -> entries.forEach((key, value) ->
                    groupings.computeIfAbsent(by, k -> new java.util.TreeMap<>()).put(key, value.encode())));
            numbers.put(row.getUserId(), List.of(doc.counters().encode(), groupings));
        });
        return numbers;
    }

    @Test
    void singlesAndOneAgainstTwoGamesCountInTheSeasonsHeadToHead_andAnUnlinkSubtractsThemExactly() {
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long keep = completedSession(2);
        game(keep, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);            // doubles: one pair matchup
        Long drop = completedSession(3);
        game(drop, List.of(aliceId), List.of(carolId), 21, 10);                           // a single
        game(drop, List.of(bobId), List.of(aliceId, carolId), 15, 21);                    // one against two, bob loses
        runner.processDue();

        // SESSION-87: each member's own view. The doubles game makes 8 player entries (each of the four against the two opposite) and 4 pair
        // entries (each with their partner against the pair); the one-against-two game adds two (alice and bob, partners before, now face each other)
        String both = h2hCounts(auto.getId());
        Map<String, List<Long>> bothEntries = h2hEntries(auto.getId());
        assertThat(bothEntries).hasSize(14);
        assertThat(bothEntries.keySet().stream().filter(key -> key.contains("/pair")).count()).isEqualTo(4);
        assertThat(bothEntries.get(aliceId + "/opp" + no(carolId))).isEqualTo(List.of(2L, 0L));      // alice beat carol in the doubles and in the single
        assertThat(bothEntries.get(bobId + "/opp" + no(aliceId))).isEqualTo(List.of(0L, 1L));        // bob lost to alice and carol in the one-against-two game

        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(drop)).build());

        Map<String, List<Long>> onlyKeepEntries = h2hEntries(auto.getId());
        assertThat(onlyKeepEntries).hasSize(12);                                          // the same entries, the doubles game alone in each
        assertThat(onlyKeepEntries.values()).allSatisfy(counts -> assertThat((Long) counts.get(0) + (Long) counts.get(1)).isEqualTo(1L));
        assertThat(onlyKeepEntries.get(aliceId + "/opp" + no(carolId))).isEqualTo(List.of(1L, 0L));  // exactly as it was before the other session

        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().add(List.of(drop)).build());

        assertThat(h2hCounts(auto.getId())).isEqualTo(both);                              // linking it again counts it again
    }

    @Test
    void aSportWithNoGroupByCountsItsGamesInTheSeasonsHeadToHeadToo_andAnUnlinkTakesThemOut() {
        com.sportconnect.sport.entity.Sport sport = sportRepository.findById(sportId).orElseThrow();
        sport.setResultSchema(noGroupBySchema());
        sportRepository.save(sport);
        evictSportCache();
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId), List.of(carolId), 21, 10);
        runner.processDue();

        // SESSION-87: no PARTNER needed, the numbers are loaded for it: alice's view against carol and carol's against alice, no pair entry
        Map<String, List<Long>> counted = h2hEntries(auto.getId());
        assertThat(counted).containsOnlyKeys(aliceId + "/opp" + no(carolId), carolId + "/opp" + no(aliceId));
        assertThat(counted.get(aliceId + "/opp" + no(carolId))).isEqualTo(List.of(1L, 0L));
        assertThat(counted.get(carolId + "/opp" + no(aliceId))).isEqualTo(List.of(0L, 1L));

        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());

        assertThat(h2hEntries(auto.getId())).isEmpty();
    }

    @Test
    void unlinkingASessionOfAnAutoSeason_subtractsExactlyWhatItAdded_andLinkingItAgainCountsItAgain_withTheSameNumbers() {
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long keep = completedSession(2);
        game(keep, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long drop = completedSession(3);
        game(drop, List.of(aliceId, carolId), List.of(bobId, danId), 21, 10);
        game(drop, List.of(aliceId, bobId), List.of(carolId, danId), 15, 21);
        runner.processDue();                                          // the engine counts both into the AUTO season by range
        Map<UUID, List<Object>> both = numbersOf(auto.getId());
        String h2hBoth = h2hCounts(auto.getId());
        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(keep), String.valueOf(drop));

        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(drop)).build());

        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(keep));
        assertThat(seasonDoc(auto.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        assertThat(linkRepository.findBySeasonIdAndState(auto.getId(), SeasonLinkState.UNLINKED)).extracting("sessionId").containsExactly(drop);
        // unlinking it again changes nothing
        String onlyKeep = rowsOf(auto.getId());
        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(drop)).build());
        assertThat(rowsOf(auto.getId())).isEqualTo(onlyKeep);
        assertThat(linkRepository.findBySeasonId(auto.getId())).hasSize(1);

        // the engine finished it long ago and will not run again: the link call counts it at once, exactly as before
        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().add(List.of(drop)).build());

        assertThat(linkRepository.findBySeasonId(auto.getId())).isEmpty();
        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(keep), String.valueOf(drop));
        assertThat(numbersOf(auto.getId())).isEqualTo(both);
        assertThat(h2hCounts(auto.getId())).isEqualTo(h2hBoth);
    }

    @Test
    void aSessionUnlinkedBeforeTheEngineRan_isSkippedByTheEngine_andCountedWhenItIsLinkedAfterwards() {
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);

        // unlinked before the engine counted it: nothing to subtract
        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());
        assertThat(seasonRows(auto.getId())).isEmpty();
        assertThat(runner.processDue()).isEqualTo(1);
        assertThat(jobRepository.findById(sessionId).orElseThrow().getCounted()).isEqualTo(1);       // the players' and the group's own rows count it
        assertThat(seasonRows(auto.getId())).as("the AUTO season skipped an unlinked session").isEmpty();
        assertThat(reload(auto.getId()).getCountedSessions()).isEmpty();

        // linked again after the engine finished it: counted at once (the engine will not run for it again)
        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());

        assertThat(seasonDoc(auto.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(sessionId));
        assertThat(linkRepository.findBySeasonId(auto.getId())).isEmpty();
    }

    @Test
    void aSessionLinkedAgainBeforeTheEngineRan_isLeftToTheEngine() {
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());

        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());

        assertThat(seasonRows(auto.getId())).as("the engine has not run: nothing is counted by the call").isEmpty();
        assertThat(runner.processDue()).isEqualTo(1);
        assertThat(seasonDoc(auto.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
    }

    @Test
    void theFinaliseSweepOfAnAutoSeason_skipsTheUnlinkedSessions_andCountsTheOthers() throws Exception {
        GroupSeason auto = season(SeasonStatus.COMPLETED, SeasonCollectionMode.AUTO, -10, 10);
        Long wanted = completedSession(0);                // inside the guard: the engine has not counted it
        game(wanted, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long left = completedSession(0);
        game(left, List.of(aliceId, bobId), List.of(carolId, danId), 21, 9);
        seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(left)).build());
        assertThat(seasonRows(auto.getId())).isEmpty();

        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + auto.getId() + "/finalise").header("Authorization", bearer(hostId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FINALISED"));

        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(wanted));
        assertThat(seasonDoc(auto.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
        // frozen: the unlinked session cannot be linked again, and stays out for good
        org.junit.jupiter.api.Assertions.assertThrows(com.sportconnect.common.exception.ConflictException.class, () ->
                seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().add(List.of(left)).build()));
        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(wanted));
    }

    @Test
    void aLinkedSessionCancelledAfterwards_keepsItsLink_andIsNotCounted() throws Exception {
        GroupSeason manual = season(SeasonStatus.COMPLETED, SeasonCollectionMode.MANUAL, -10, 10);
        Long sessionId = completedSession(0);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());
        Session session = sessionRepository.findById(sessionId).orElseThrow();
        session.setStatus(SessionStatus.CANCELLED);
        sessionRepository.save(session);

        mockMvc.perform(post("/api/sessions/group/" + groupId + "/seasons/" + manual.getId() + "/finalise").header("Authorization", bearer(hostId)))
                .andExpect(status().isOk());

        assertThat(seasonRows(manual.getId())).isEmpty();
        assertThat(reload(manual.getId()).getCountedSessions()).isEmpty();
        assertThat(linkRepository.countBySeasonIdAndState(manual.getId(), SeasonLinkState.LINKED)).as("the link stays").isEqualTo(1);
    }

    @Test
    void anAutoSeasonReadsTheEndTime_aSessionStartingBeforeTheWindowButEndingInsideCounts_oneEndingAfterItDoesNot() {
        // window: from ten days ago to three days ago
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, -3);
        Instant windowStart = auto.getStartAt();
        Instant windowEnd = auto.getEndAt();
        Long crossingIn = sessionAt(windowStart.minus(Duration.ofHours(1)));       // starts an hour before, ends an hour after the start: inside
        game(crossingIn, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Long crossingOut = sessionAt(windowEnd.minus(Duration.ofHours(1)));        // starts an hour before the end, ends an hour after it: outside
        game(crossingOut, List.of(aliceId, carolId), List.of(bobId, danId), 21, 12);

        assertThat(runner.processDue()).isEqualTo(2);

        assertThat(reload(auto.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(crossingIn));
        assertThat(seasonDoc(auto.getId(), aliceId).counters().value("games")).isEqualTo(1.0);
    }

    @Test
    void theEngineCountingASession_andAnOwnerUnlinkingTheSameSessionFromAnAutoSeason_leaveItUncounted() throws Exception {
        GroupSeason auto = season(SeasonStatus.ONGOING, SeasonCollectionMode.AUTO, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        Session session = sessionRepository.findById(sessionId).orElseThrow();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CyclicBarrier barrier = new CyclicBarrier(2);
        Future<Integer> engine = pool.submit(() -> {
            barrier.await(10, TimeUnit.SECONDS);
            return counter.countSession(session);
        });
        Future<?> owner = pool.submit(() -> {
            barrier.await(10, TimeUnit.SECONDS);
            return seasonService.updateLinks(groupId, auto.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());
        });
        engine.get(60, TimeUnit.SECONDS);
        owner.get(60, TimeUnit.SECONDS);
        pool.shutdown();

        // whichever ran first the season ends without the session: the engine skipped it once unlinked, or the unlink took away what the engine added
        assertThat(reload(auto.getId()).getCountedSessions()).isEmpty();
        assertThat(seasonRows(auto.getId())).allSatisfy(row -> assertThat(GroupStatsDoc.read(row).counters().isZero()).isTrue());
        assertThat(linkRepository.findBySeasonIdAndState(auto.getId(), SeasonLinkState.UNLINKED)).hasSize(1);
    }

    @Test
    void aLinkInAScheduledSeason_countsNothing_becauseASeasonThatHasNotStartedDoesNotCount() {
        GroupSeason manual = season(SeasonStatus.SCHEDULED, SeasonCollectionMode.MANUAL, -10, 10);
        Long sessionId = completedSession(2);
        game(sessionId, List.of(aliceId, bobId), List.of(carolId, danId), 21, 15);
        runner.processDue();                                               // the engine finished the session; the season does not count it
        assertThat(seasonRows(manual.getId())).isEmpty();

        // SESSION-92: a scheduled season takes the link, and the engine-finished recount waits for a season that counts
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());

        assertThat(linkRepository.countBySeasonIdAndState(manual.getId(), SeasonLinkState.LINKED)).isEqualTo(1);
        assertThat(seasonRows(manual.getId())).isEmpty();
        assertThat(reload(manual.getId()).getCountedSessions()).isEmpty();
        // the same call once the season is ongoing counts it at once
        GroupSeason started = reload(manual.getId());
        started.setStatus(SeasonStatus.ONGOING);
        seasonRepository.save(started);
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().remove(List.of(sessionId)).build());
        seasonService.updateLinks(groupId, manual.getId(), hostId, SeasonLinksRequest.builder().add(List.of(sessionId)).build());
        assertThat(reload(manual.getId()).getCountedSessions()).containsOnlyKeys(String.valueOf(sessionId));
    }

    // ---- fixtures ------------------------------------------------------------------------------------------------------------------------

    private GroupSeason season(SeasonStatus status, SeasonCollectionMode mode, int fromDays, int toDays) {
        Instant now = Instant.now();
        Long postId = postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SEASON_POST)
                .content("Season: fixture").visibility("private").isActive(true).build()).getId();
        Map<String, Object> statsConfig = new LinkedHashMap<>();
        statsConfig.put("columns", List.of("games", "wins", "scoreFor", "scoreAgainst", "sessions"));
        statsConfig.put("config", Map.of());
        return seasonRepository.save(GroupSeason.builder().groupId(groupId).sportId(sportId).name("Season " + status + " " + mode)
                .startAt(now.plus(Duration.ofDays(fromDays))).endAt(now.plus(Duration.ofDays(toDays)))
                .status(status).collectionMode(mode).inheritRanks(false)
                .statsConfig(statsConfig).rankingRule(Map.of()).postId(postId).createdBy(hostId).createdAt(now).updatedAt(now).build());
    }

    private GroupSeason reload(Long id) {
        return seasonRepository.findById(id).orElseThrow();
    }

    private GroupStatsDoc seasonDoc(Long seasonId, UUID userId) {
        return GroupStatsDoc.read(seasonMemberRepository.findById(new SeasonMemberStats.Key(seasonId, userId)).orElseThrow());
    }

    private GroupStatsDoc groupDoc(UUID userId) {
        return GroupStatsDoc.read(groupMemberStatsRepository.findById(new GroupMemberStats.Key(groupId, userId, sportId)).orElseThrow());
    }

    /** The season's whole counted state as text (every member row's counters, groupings and history, and the head-to-head), for "exactly as before". */
    private String rowsOf(Long seasonId) {
        StringBuilder text = new StringBuilder();
        seasonRows(seasonId).stream().sorted((a, b) -> a.getUserId().compareTo(b.getUserId()))
                .forEach(row -> text.append(row.getUserId()).append(':').append(row.getStats()).append(row.getHistory())
                        .append(h2hCountsOf(row.getH2h())).append('\n'));
        return text.toString();
    }

    /** One member's head-to-head with its wins and losses, without the game numbers (a subtraction takes the counts back, it does not roll the sequence back). */
    private String h2hCounts(Long seasonId) {
        StringBuilder text = new StringBuilder();
        seasonRows(seasonId).stream().sorted((a, b) -> a.getUserId().compareTo(b.getUserId()))
                .forEach(row -> text.append(row.getUserId()).append('{').append(h2hCountsOf(row.getH2h())).append('}'));
        return text.toString();
    }

    /** Every head-to-head entry of the season by "user/oppNUMBER" or "user/pairPARTNER/KEY", its wins, losses (and draws) without the game number. */
    private Map<String, List<Long>> h2hEntries(Long seasonId) {
        Map<String, List<Long>> entries = new java.util.TreeMap<>();
        seasonRows(seasonId).forEach(row -> {
            Map<String, Object> h2h = row.getH2h();
            if (h2h.get("opp") instanceof Map<?, ?> opp) {
                opp.forEach((key, value) -> entries.put(row.getUserId() + "/opp" + key, counts(value)));
            }
            if (h2h.get("pairs") instanceof Map<?, ?> byPartner) {
                byPartner.forEach((partner, perPair) -> ((Map<?, ?>) perPair).forEach((pair, value) ->
                        entries.put(row.getUserId() + "/pair" + partner + "/" + pair, counts(value))));
            }
        });
        return entries;
    }

    private String h2hCountsOf(Map<String, Object> h2h) {
        StringBuilder text = new StringBuilder();
        if (h2h.get("opp") instanceof Map<?, ?> opp) {
            new java.util.TreeMap<>(opp).forEach((key, value) -> text.append("opp").append(key).append('=').append(counts(value)).append(';'));
        }
        if (h2h.get("pairs") instanceof Map<?, ?> byPartner) {
            new java.util.TreeMap<>(byPartner).forEach((partner, perPair) -> new java.util.TreeMap<>((Map<?, ?>) perPair).forEach((pair, value) ->
                    text.append("pair").append(partner).append('/').append(pair).append('=').append(counts(value)).append(';')));
        }
        return text.toString();
    }

    private static List<Long> counts(Object entry) {
        List<?> list = (List<?>) entry;
        return list.subList(0, list.size() - 1).stream().map(value -> ((Number) value).longValue()).toList();
    }

    /** The group's permanent member number of a user (allocated the first time, as the engine does). */
    private int no(UUID user) {
        return memberNumbers.getMemberNumbers(groupId, List.of(user)).get(user);
    }

    /** The season's member rows as entities (the repository's own reads are projections now, SESSION-87). */
    private List<SeasonMemberStats> seasonRows(Long seasonId) {
        return seasonMemberRepository.findAll().stream().filter(row -> row.getSeasonId().equals(seasonId)).toList();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> ledgerEntry(Long seasonId, Long sessionId) {
        return (Map<String, Object>) reload(seasonId).getCountedSessions().get(String.valueOf(sessionId));
    }

    private List<Long> recordIdsOf(Long sessionId) {
        return recordRepository.findBySessionIdOrderByIdAsc(sessionId).stream().map(SessionRecord::getId).toList();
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
        return sessionAt(Instant.now().minus(Duration.ofDays(endedDaysAgo)).minusSeconds(60).minus(Duration.ofHours(2)));
    }

    /** A completed group session starting at {@code start}, ending two hours later; the host and the four players are JOINED. */
    private Long sessionAt(Instant start) {
        Long postId = postRepository.save(Post.builder().userId(hostId).groupId(null).postType(PostType.SESSION_POST)
                .content("Session: fixture").visibility("private").isActive(true).build()).getId();
        Long id = sessionRepository.save(Session.builder().title("Season session").groupId(groupId).isPublic(false).postId(postId)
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

    /** The same sport with no grouping at all (SESSION-87: its games still count in the head-to-head). */
    private static Map<String, Object> noGroupBySchema() {
        return Map.of("version", 1, "maxRecords", 100, "record", Map.of(
                "data", Map.of("type", "COMPETITIVE", "playersPerSide", Map.of("min", 1, "max", 2),
                        "score", Map.of("slot", List.of(Map.of("required", true, "rule", ">=0&<=30")))),
                "scoreboard", Map.of("columns", List.of("games", "wins", "scoreFor", "scoreAgainst", "sessions"))));
    }

    /** Badminton doubles: games, wins, the score sums and sessions, grouped by partner. */
    private static Map<String, Object> badmintonSchema() {
        return Map.of("version", 1, "maxRecords", 100, "record", Map.of(
                "data", Map.of("type", "COMPETITIVE", "playersPerSide", Map.of("min", 1, "max", 2),
                        "score", Map.of("slot", List.of(Map.of("required", true, "rule", ">=0&<=30")))),
                "scoreboard", Map.of("columns", List.of("games", "wins", "scoreFor", "scoreAgainst", "sessions"),
                        "groupBy", List.of(Map.of("by", "PARTNER")))));
    }
}
