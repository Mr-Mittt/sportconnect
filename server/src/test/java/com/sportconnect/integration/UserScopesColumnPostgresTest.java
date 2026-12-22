package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.sportconnect.session.record.RecordFacts;
import com.sportconnect.session.stats.PlayerStatsDoc;
import com.sportconnect.session.stats.StatsCatalog;
import com.sportconnect.session.stats.UserScopesColumn;
import com.sportconnect.session.stats.UserSportStats;
import com.sportconnect.session.stats.UserSportStatsRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * SESSION-107: the new column projection {@code UserSportStatsRepository#findScopesByKey} (a JPQL constructor expression over a
 * {@code jsonb} list) and the {@code pairGames} key, on a REAL PostgreSQL (the project's dev image). The H2 tests prove the logic;
 * only this one proves PostgreSQL maps a jsonb array into the record and keeps the numbers as numbers.
 *
 * <p>Not proven: a row of the worst-case size on PostgreSQL's own storage (the size in the reference doc is an estimate).
 */
@DataJpaTest
@ContextConfiguration(classes = UserScopesColumnPostgresTest.Config.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class UserScopesColumnPostgresTest {

    private static final GenericContainer<?> POSTGRES =
            new GenericContainer<>(DockerImageName.parse("postgis/postgis:16-3.6"))
                    .withEnv("POSTGRES_PASSWORD", "test")
                    .withEnv("POSTGRES_DB", "userscopescolumn")
                    .withExposedPorts(5432)
                    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2));

    static {
        POSTGRES.start();
    }

    @AfterAll
    static void stop() {
        POSTGRES.stop();
    }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url",
                () -> "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/userscopescolumn");
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "test");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        // the server's test resources carry an H2 schema.sql and an H2 dialect: neither belongs on this database
        registry.add("spring.sql.init.mode", () -> "never");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.properties.hibernate.dialect", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
    }

    /** Deliberately not a {@code @Configuration}: only this test names it, so no other IT's component scan picks it up. */
    @EntityScan(basePackageClasses = UserSportStats.class)
    @EnableJpaRepositories(basePackageClasses = UserSportStatsRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = UserSportStatsRepository.class))
    static class Config {
    }

    @Autowired
    private UserSportStatsRepository repository;

    @Autowired
    private JdbcTemplate jdbc;

    private final UUID alice = UUID.randomUUID();
    private final UUID bob = UUID.randomUUID();
    private static final Long SPORT = 1L;

    @BeforeEach
    void clean() {
        repository.deleteAll();
    }

    private UserSportStats savedRow() {
        UserSportStats row = new UserSportStats(alice, SPORT);
        PlayerStatsDoc doc = PlayerStatsDoc.read(row);
        PlayerStatsDoc.Scope region = doc.scope("REGION", 1L, 11L);
        var collected = StatsCatalog.storedFor(StatsCatalog.forType("COMPETITIVE"), List.of("games", "wins"));
        region.counters().add(RecordFacts.Outcome.WIN, Map.of(), collected);
        region.group("PARTNER", bob.toString()).add(RecordFacts.Outcome.WIN, Map.of(), collected);
        region.addPairGame(bob.toString(), 9020L);
        region.addPairGame(bob.toString(), 9031L);
        doc.scope("COUNTRY", 1L, null).counters().add(RecordFacts.Outcome.WIN, Map.of(), collected);
        doc.addPointer(9031L, true);
        doc.writeTo(row);
        return repository.saveAndFlush(row);
    }

    @Test
    void theProjectionReturnsTheScopesColumnAndTheListReadsBackNewestFirst() {
        savedRow();

        UserScopesColumn column = repository.findScopesByKey(alice, SPORT).orElseThrow();
        List<PlayerStatsDoc.Scope> scopes = PlayerStatsDoc.readScopes(column.scopes());

        assertThat(scopes).hasSize(2);
        PlayerStatsDoc.Scope region = scopes.stream().filter(s -> "REGION".equals(s.scope())).findFirst().orElseThrow();
        assertThat(region.regionId()).isEqualTo(11L);
        assertThat(region.pairGames(bob.toString())).containsExactly(9031L, 9020L);
        assertThat(region.groups("PARTNER").get(bob.toString()).games()).isEqualTo(1L);
        PlayerStatsDoc.Scope country = scopes.stream().filter(s -> "COUNTRY".equals(s.scope())).findFirst().orElseThrow();
        assertThat(country.pairGames(bob.toString())).isEmpty();
    }

    @Test
    void thePairGamesAreStoredAsJsonNumbersInsideTheRegionEntryOnly() {
        savedRow();

        Integer length = jdbc.queryForObject(
                "SELECT jsonb_array_length(scopes -> 0 -> 'pairGames' -> ?) FROM user_sport_stats WHERE user_id = ?",
                Integer.class, bob.toString(), alice);
        String firstType = jdbc.queryForObject(
                "SELECT jsonb_typeof(scopes -> 0 -> 'pairGames' -> ? -> 0) FROM user_sport_stats WHERE user_id = ?",
                String.class, bob.toString(), alice);
        Boolean countryHasIt = jdbc.queryForObject(
                "SELECT jsonb_exists(scopes -> 1, 'pairGames') FROM user_sport_stats WHERE user_id = ?", Boolean.class, alice);

        assertThat(length).isEqualTo(2);
        assertThat(firstType).isEqualTo("number");
        assertThat(countryHasIt).isFalse();
    }

    @Test
    void aPlayerWithNoRowHasNoColumn() {
        assertThat(repository.findScopesByKey(UUID.randomUUID(), SPORT)).isEmpty();
    }
}
