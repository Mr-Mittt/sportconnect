package com.sportconnect.session.stats;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * SESSION-53: the working copy of one {@link GroupMemberStats} row. {@code stats} is {@code {counters, groupings: {<by>:
 * {<key>: counters}}}} over all the games of the group's sessions (ranking or not), {@code history} the pointers of
 * {@link StatsHistory}, and (SESSION-87) {@code h2h} the member's own head-to-head ({@link MemberH2hDoc}). The shapes are documented in {@code documentation/md/STATISTICS_JSONB_REFERENCE.md}.
 */
public final class GroupStatsDoc {

    private StatsCounters counters;
    private final Map<String, Map<String, StatsCounters>> groupings;
    private List<Object> history;
    private final MemberH2hDoc h2h;

    private GroupStatsDoc(StatsCounters counters, Map<String, Map<String, StatsCounters>> groupings, List<Object> history, MemberH2hDoc h2h) {
        this.counters = counters;
        this.groupings = groupings;
        this.history = history;
        this.h2h = h2h;
    }

    /**
     * The counters and groupings of a row read as a {@link MemberStatsView} (a reader's projection): no history and no head-to-head, so a
     * document read this way is for showing and ranking, never for {@link #writeTo}.
     */
    public static GroupStatsDoc readCounters(MemberStatsView view) {
        Map<String, Object> stats = view.stats() == null ? Map.of() : view.stats();
        return new GroupStatsDoc(StatsCounters.decode(stats.get("counters")),
                StatsGroupings.read(stats.get("groupings"), StatsCounters::decode), new ArrayList<>(), MemberH2hDoc.read(null));
    }

    /** The whole row, for a write. */
    public static GroupStatsDoc read(MemberStatsRow row) {
        Map<String, Object> stats = row.getStats() == null ? Map.of() : row.getStats();
        List<Object> history = row.getHistory() == null ? new ArrayList<>() : new ArrayList<>(row.getHistory());
        return new GroupStatsDoc(StatsCounters.decode(stats.get("counters")),
                StatsGroupings.read(stats.get("groupings"), StatsCounters::decode), history, MemberH2hDoc.read(row.getH2h()));
    }

    public void writeTo(MemberStatsRow row) {
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("counters", counters.encode());
        Map<String, Object> grouped = StatsGroupings.write(groupings, StatsCounters::encode);
        if (!grouped.isEmpty()) {
            stats.put("groupings", grouped);      // a member with no grouping carries no empty node
        }
        row.setStats(stats);
        row.setHistory(new ArrayList<>(history));
        row.setH2h(h2h.toMap());
        row.setUpdatedAt(java.time.Instant.now());
    }

    /** SESSION-105: the counters and groupings as the {@code stats} / {@code current_stats} document stores them. */
    public Map<String, Object> encodeStats() {
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("counters", counters.encode());
        Map<String, Object> grouped = StatsGroupings.write(groupings, StatsCounters::encode);
        if (!grouped.isEmpty()) {
            stats.put("groupings", grouped);
        }
        return stats;
    }

    /** SESSION-105: a blank document (no counters, no groupings, no history, no head-to-head). */
    public static GroupStatsDoc blank() {
        return readCounters(MemberStatsView.blank(null));
    }

    /** SESSION-105: adds another document's counters and groupings to this one (history and head-to-head untouched). */
    public void addCountersOf(GroupStatsDoc other) {
        counters = counters.plus(other.counters);
        other.groupings.forEach((by, keys) -> {
            Map<String, StatsCounters> mine = groupings.computeIfAbsent(by, k -> new LinkedHashMap<>());
            keys.forEach((key, more) -> mine.merge(key, more, StatsCounters::plus));
        });
    }

    /**
     * SESSION-105: takes another document's counters and groupings off this one, nothing else (unlike {@link #subtract}, history pointers and
     * the head-to-head are not touched: {@code current_stats} has neither). A group entry the subtraction empties is removed.
     */
    public void subtractCountersOf(GroupStatsDoc other) {
        counters = counters.minus(other.counters);
        other.groupings.forEach((by, keys) -> {
            Map<String, StatsCounters> mine = groupings.get(by);
            if (mine == null) {
                return;
            }
            keys.forEach((key, gone) -> {
                StatsCounters existing = mine.get(key);
                if (existing != null) {
                    StatsCounters left = existing.minus(gone);
                    if (left.isZero()) {
                        mine.remove(key);
                    } else {
                        mine.put(key, left);
                    }
                }
            });
            if (mine.isEmpty()) {
                groupings.remove(by);
            }
        });
    }

    public StatsCounters counters() {
        return counters;
    }

    /** SESSION-87: the member's head-to-head, written back with the row. */
    public MemberH2hDoc h2h() {
        return h2h;
    }

    /** SESSION-73: every group the member has counters for, {@code by} dimension then key, for reading only. */
    public Map<String, Map<String, StatsCounters>> groupings() {
        return java.util.Collections.unmodifiableMap(groupings);
    }

    /** The counters of one group, {@code by} a partner or a team (created empty the first time). */
    public StatsCounters group(String by, String key) {
        return StatsGroupings.group(groupings, by, key, StatsCounters::new);
    }

    /**
     * SESSION-55: takes a session's contribution back out of this row, for a season that drops a linked session. {@code contribution} is
     * what the same games add to a blank row (the counters are sums and counts, so the subtraction is exact); a partner or team entry that
     * the subtraction empties is removed, and the history loses the pointers of {@code recordIds}.
     */
    public void subtract(GroupStatsDoc contribution, java.util.Set<Long> recordIds) {
        counters = counters.minus(contribution.counters);
        contribution.groupings.forEach((by, keys) -> {
            Map<String, StatsCounters> mine = groupings.get(by);
            if (mine == null) {
                return;
            }
            keys.forEach((key, gone) -> {
                StatsCounters existing = mine.get(key);
                if (existing != null) {
                    StatsCounters left = existing.minus(gone);
                    if (left.isZero()) {
                        mine.remove(key);
                    } else {
                        mine.put(key, left);
                    }
                }
            });
            if (mine.isEmpty()) {
                groupings.remove(by);
            }
        });
        history = StatsHistory.removeAll(history, recordIds);
        h2h.subtract(contribution.h2h);
    }

    public boolean hasPointer(long recordId) {
        return StatsHistory.contains(history, recordId);
    }

    public void addPointer(long recordId, boolean ranking) {
        history = StatsHistory.prepend(history, recordId, ranking);
    }
}
