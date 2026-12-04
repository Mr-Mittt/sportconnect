package com.sportconnect.group.service;

import com.sportconnect.group.repository.SuggestedGroupCandidate;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * B26: the order of "Groups you may want to join", kept as a pure function so it can be tested without a database.
 *
 * <p>Two buckets. The groups that have an active broadcast come first, the one with the newest broadcast first; then the groups
 * without one, the newest group first. The group id breaks every tie, so the order is the same on every request (a requirement for
 * page-number paging).
 */
final class SuggestedGroupOrdering {

    private SuggestedGroupOrdering() {
    }

    /**
     * @param candidates       the groups to order
     * @param broadcastCreated group id to the creation time of its active broadcast; a group absent from the map has none
     * @return a new list in the order described on the class
     */
    static List<SuggestedGroupCandidate> order(List<SuggestedGroupCandidate> candidates, Map<Long, Instant> broadcastCreated) {
        Comparator<SuggestedGroupCandidate> comparator = Comparator
                .comparing((SuggestedGroupCandidate candidate) -> broadcastCreated.containsKey(candidate.id()) ? 0 : 1)
                .thenComparing(candidate -> {
                    Instant broadcastAt = broadcastCreated.get(candidate.id());
                    return broadcastAt != null ? broadcastAt : candidate.createdAt();
                }, Comparator.reverseOrder())
                .thenComparing(SuggestedGroupCandidate::id, Comparator.reverseOrder());
        return candidates.stream().sorted(comparator).toList();
    }
}
