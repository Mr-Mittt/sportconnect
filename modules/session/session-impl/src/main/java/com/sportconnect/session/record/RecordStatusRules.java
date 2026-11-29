package com.sportconnect.session.record;

import com.sportconnect.session.api.dto.RankingStatus;
import com.sportconnect.session.api.dto.SessionStatus;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * SESSION-88: the pure rules of a record's stored ranked-game status ({@link RankingStatus}). No state, no repository: the
 * records service calls these while it holds the record's row lock, and the Spock spec reads them as a table of transitions.
 *
 * <pre>
 *   log, isRanked = false     -> NORMAL        (not in a SCHEDULED session)
 *   log, isRanked = true      -> PREPARED
 *   propose a NORMAL game     -> PROPOSED
 *   last confirmation         -> VERIFIED      (from PREPARED or PROPOSED)
 *   content edit              -> PREPARED      (a game logged ranked) or PROPOSED (a proposed normal game); NORMAL stays NORMAL
 * </pre>
 */
final class RecordStatusRules {

    private RecordStatusRules() {
    }

    /** Whether a game may be logged in a session of this status: a {@code SCHEDULED} session takes only ranked games. */
    static boolean mayLog(SessionStatus sessionStatus, boolean ranked) {
        return sessionStatus != SessionStatus.SCHEDULED || ranked;
    }

    /**
     * Where an edit that changes a game's content leaves it: confirmations are stale, so it waits again. A game logged ranked
     * returns to {@code PREPARED}, a proposed normal game to {@code PROPOSED}, and a normal game stays {@code NORMAL}.
     */
    static RankingStatus afterContentChange(RankingStatus current, boolean loggedRanked) {
        if (current == RankingStatus.NORMAL) {
            return RankingStatus.NORMAL;
        }
        return loggedRanked ? RankingStatus.PREPARED : RankingStatus.PROPOSED;
    }

    /**
     * The status once the confirmations are known: {@code VERIFIED} when the game is waiting (or already verified) and every
     * player named in it has confirmed its current content; unchanged otherwise. A normal game is never verified, and a game
     * that names nobody (an unreadable record) never is either.
     */
    static RankingStatus afterConfirmation(RankingStatus current, Set<UUID> named, Set<UUID> confirmed) {
        if (current == RankingStatus.NORMAL) {
            return current;
        }
        return !named.isEmpty() && confirmed.containsAll(named) ? RankingStatus.VERIFIED : current;
    }

    /**
     * Whether the caller may change or delete a ranked game: only a player named in it. A game whose players cannot be read (an
     * unreadable record, nobody named) has no one to protect it, so the ordinary rule applies.
     */
    static boolean mayChangeRanked(Set<UUID> named, UUID caller) {
        return named.isEmpty() || named.contains(caller);
    }

    /**
     * Whether two readings of a game put the same players on the same sides: the same two groups of players, whichever is
     * listed first and in whatever order inside a group. A score correction that flips the winner is not a change of players.
     */
    static boolean sameSides(List<List<UUID>> stored, List<List<UUID>> submitted) {
        if (stored.size() != submitted.size()) {
            return false;
        }
        Set<Set<UUID>> a = new HashSet<>();
        for (List<UUID> team : stored) {
            a.add(new HashSet<>(team));
        }
        Set<Set<UUID>> b = new HashSet<>();
        for (List<UUID> team : submitted) {
            b.add(new HashSet<>(team));
        }
        return a.equals(b);
    }
}
