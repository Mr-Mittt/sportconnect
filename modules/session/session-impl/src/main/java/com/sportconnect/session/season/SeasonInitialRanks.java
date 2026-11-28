package com.sportconnect.session.season;

import com.sportconnect.session.ranking.BoardTree;
import com.sportconnect.session.ranking.RankingRules;
import com.sportconnect.session.stats.LeaderboardEntry;
import com.sportconnect.session.stats.LeaderboardEntryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * SESSION-55 slice 3: the ranks a season that inherits the group's leaderboard starts from. When the season turns {@code ONGOING} the rank of every
 * player and every pair on the group's <b>stored</b> board (as the last build left it) is read once and kept on the season ({@code init_ranks}); the
 * season board then prints it as the third part of each leaf, so a reader can compare the season's rank with where each subject started. Subjects are
 * the group's permanent member numbers on both boards, so a subject is looked up by the same token. A subject not on the group's board has no initial
 * rank; a season that does not inherit has none at all. Reads only.
 */
@Component
@RequiredArgsConstructor
class SeasonInitialRanks {

    private final LeaderboardEntryRepository entries;

    /** @return {@code {"SINGLE": {token: rank}, "PARTNER": {...}}} for the kinds the group has a board for, or {@code null} when the season does not inherit */
    Map<String, Object> read(GroupSeason season) {
        if (!season.isInheritRanks()) {
            return null;
        }
        Map<String, Object> ranks = new LinkedHashMap<>();
        for (String kind : new String[] {RankingRules.SINGLE, RankingRules.PARTNER}) {
            LeaderboardEntry board = entries.findById(new LeaderboardEntry.Key(season.getSportId(), "GROUP", season.getGroupId(), kind)).orElse(null);
            if (board != null) {
                ranks.put(kind, new LinkedHashMap<String, Object>(BoardTree.fromJson(board.getTree()).ranks()));
            }
        }
        return ranks;
    }
}
