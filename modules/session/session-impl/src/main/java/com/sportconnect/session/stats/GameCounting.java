package com.sportconnect.session.stats;

import com.sportconnect.session.record.RecordFacts;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.stream.Collectors;

/**
 * SESSION-55 (extracted from {@link SessionStatsProcessor}): the pure helpers that turn a game's players into the group keys a group's rows
 * (and a season's) count under. Shared by the statistics engine and by {@code SeasonStatsCounter}, so a season counts a game exactly as its
 * group does. No state, no repository.
 */
public final class GameCounting {

    private GameCounting() {
    }

    /**
     * The group keys of one player in one game, by dimension, for the grouping the sport's schema asks for: {@code PARTNER}
     * (each other member of the team) or {@code TEAM} (every team of the schema's size the player is in).
     */
    public static Map<String, List<String>> groupKeys(StatisticsSchema stats, UUID player, List<UUID> team) {
        Map<String, List<String>> keys = new LinkedHashMap<>();
        for (StatisticsSchema.Grouping grouping : stats.groupBy()) {
            List<String> list = grouping.by().equals(StatisticsSchema.PARTNER)
                    ? StatsCombos.partnersOf(player, team) : StatsCombos.keysFor(player, team, grouping.size());
            if (!list.isEmpty()) {
                keys.put(grouping.by(), list);
            }
        }
        return keys;
    }

    /**
     * The same group keys as a group's rows keep them (SESSION-81): a partner is the partner's member number, a team the members' numbers
     * sorted and joined by commas. (A player's own rows keep the user ids: their partners come from many groups.)
     */
    public static Map<String, List<String>> memberKeys(Map<String, List<String>> groups, Map<UUID, Integer> numbers) {
        Map<String, List<String>> converted = new LinkedHashMap<>();
        groups.forEach((by, keys) -> {
            List<String> list = new ArrayList<>();
            for (String key : keys) {
                List<Integer> parts = new ArrayList<>();
                for (String id : key.split(",")) {
                    parts.add(numbers.get(UUID.fromString(id)));
                }
                parts.sort(null);
                list.add(parts.stream().map(String::valueOf).collect(Collectors.joining(",")));
            }
            converted.put(by, list);
        });
        return converted;
    }

    public static List<Integer> numbersOf(List<UUID> team, Map<UUID, Integer> numbers) {
        return team.stream().map(numbers::get).toList();
    }

    /** Adds one player's game to the counters of each of their groups. */
    public static void addToGroups(Map<String, List<String>> groups, BiFunction<String, String, StatsCounters> counters,
                                   RecordFacts.Participant p, StatisticsSchema stats) {
        groups.forEach((by, keys) -> keys.forEach(key -> counters.apply(by, key).add(p.outcome(), p.metrics(), stats.collectedForCombos())));
    }

    /**
     * SESSION-87 (owner, 2026-12-03): a game the head-to-head counts: two teams of one or two players each (singles, one against two, doubles),
     * whatever the sport's grouping. A game with a team of three or more is not counted there (it counts everywhere else).
     */
    public static boolean isHeadToHeadGame(RecordFacts facts) {
        List<List<UUID>> teams = facts.teams();
        return teams.size() == 2 && countedSize(teams.get(0)) && countedSize(teams.get(1));
    }

    private static boolean countedSize(List<UUID> team) {
        return !team.isEmpty() && team.size() <= MemberH2hDoc.MAX_TEAM_SIZE;
    }

    /** How the game ended for the first team, from the outcome of its first player. */
    public static RecordFacts.Outcome outcomeOfFirstTeam(RecordFacts facts) {
        return facts.participants().stream().filter(p -> p.team() == 0).map(RecordFacts.Participant::outcome)
                .findFirst().orElse(RecordFacts.Outcome.NONE);
    }

    /**
     * SESSION-82, SESSION-94: who gets +1 in the {@code sessions} stat by a rule: the joined players and the players of the counted
     * games (a group member can have a game without having joined), each asked of the rule with what is true of them.
     */
    static Set<UUID> sessionPlayers(StatisticsSchema.SessionsRule rule, Set<UUID> joined, Set<UUID> gamePlayers) {
        Set<UUID> result = new TreeSet<>(Comparator.comparing(UUID::toString));
        Set<UUID> candidates = new HashSet<>(joined);
        candidates.addAll(gamePlayers);
        for (UUID player : candidates) {
            if (rule.counts(joined.contains(player), gamePlayers.contains(player))) {
                result.add(player);
            }
        }
        return result;
    }
}
