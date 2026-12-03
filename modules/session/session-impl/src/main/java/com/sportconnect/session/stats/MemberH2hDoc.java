package com.sportconnect.session.stats;

import com.sportconnect.session.record.RecordFacts.Outcome;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * SESSION-87 (owner, 2026-12-03): one member's head-to-head, the working copy of the {@code h2h} column of their
 * {@link GroupMemberStats} (or {@link SeasonMemberStats}) row. Every question is about one player or one pair, so each member's row
 * holds <b>their own view</b>:
 *
 * <pre>
 * { "seq": 41,
 *   "opp":   { "7": [5, 2, 41], "9": [1, 1, 3, 30] },        against player 7: 5 wins, 2 losses, last game 41 (with draws: [w, l, d, seq])
 *   "pairs": { "14": { "7.9": [2, 1, 38] } } }               with partner 14, against the pair 7.9: 2 wins, 1 loss, last game 38
 * </pre>
 *
 * The keys are the group's <b>permanent member numbers</b> ({@code GroupMemberNumberService}, never reused, kept when a member leaves). A game
 * of one or two players a side counts in {@code opp} against each opposing player; a game of two against two also counts in {@code pairs}
 * (the member's partner, then the opposing pair, the smaller number first). A game with a team of three or more adds nothing. The values are
 * from this member's side: the first number is their wins. A draw is kept only for a sport that allows draws (the value then has a draws number
 * before the game number). {@code seq} is this member's running game number, which orders the entries when {@code pairs} passes its cap.
 *
 * <p>While a session is counted every game is applied to the documents in memory and each member's row is written once.
 */
public final class MemberH2hDoc {

    /** The most (partner, opposing pair) entries kept per member: the least recently played is dropped beyond it (owner, 2026-12-03). */
    public static final int MAX_PAIRS = 1000;

    /** The most players a counted team has (owner, 2026-12-03: 2 a side for now; a game with a bigger team is not counted here). */
    public static final int MAX_TEAM_SIZE = 2;

    private long seq;
    private final Map<Integer, long[]> opponents = new LinkedHashMap<>();
    private final Map<Integer, Map<String, long[]>> pairs = new LinkedHashMap<>();
    private int pairCount;

    private MemberH2hDoc() {
    }

    /** Reads a row's {@code h2h} column; an empty or damaged one reads as no games. */
    public static MemberH2hDoc read(Map<String, Object> h2h) {
        MemberH2hDoc doc = new MemberH2hDoc();
        if (h2h == null) {
            return doc;
        }
        doc.seq = h2h.get("seq") instanceof Number n ? n.longValue() : 0L;
        if (h2h.get("opp") instanceof Map<?, ?> opp) {
            opp.forEach((key, value) -> {
                Integer number = numberOf(key);
                long[] entry = entryOf(value);
                if (number != null && entry != null) {
                    doc.opponents.put(number, entry);
                }
            });
        }
        if (h2h.get("pairs") instanceof Map<?, ?> byPartner) {
            byPartner.forEach((partnerKey, value) -> {
                Integer partner = numberOf(partnerKey);
                if (partner == null || !(value instanceof Map<?, ?> byPair)) {
                    return;
                }
                Map<String, long[]> perPair = new LinkedHashMap<>();
                byPair.forEach((pairKey, entryValue) -> {
                    long[] entry = entryOf(entryValue);
                    if (entry != null) {
                        perPair.put(String.valueOf(pairKey), entry);
                    }
                });
                if (!perPair.isEmpty()) {
                    doc.pairs.put(partner, perPair);
                    doc.pairCount += perPair.size();
                }
            });
        }
        return doc;
    }

    /** The column's value: empty when there is nothing to keep (a member with no counted head-to-head carries no empty nodes). */
    public Map<String, Object> toMap() {
        Map<String, Object> out = new LinkedHashMap<>();
        if (opponents.isEmpty() && pairs.isEmpty()) {
            return out;
        }
        out.put("seq", seq);
        if (!opponents.isEmpty()) {
            Map<String, Object> opp = new LinkedHashMap<>();
            opponents.forEach((number, entry) -> opp.put(String.valueOf(number), listOf(entry)));
            out.put("opp", opp);
        }
        if (!pairs.isEmpty()) {
            Map<String, Object> byPartner = new LinkedHashMap<>();
            pairs.forEach((partner, perPair) -> {
                Map<String, Object> byPair = new LinkedHashMap<>();
                perPair.forEach((pair, entry) -> byPair.put(pair, listOf(entry)));
                byPartner.put(String.valueOf(partner), byPair);
            });
            out.put("pairs", byPartner);
        }
        return out;
    }

    /**
     * Counts one game of this member.
     *
     * @param member   this member's own group member number (so the partner can be told from the member)
     * @param team     the member's own team, the member included (one or two numbers)
     * @param opposing the other team (one or two numbers)
     * @param outcome  how the game ended for this member's team; {@code NONE}, and a {@code DRAW} when the sport does not allow draws, are not recorded
     * @return whether the game was recorded
     */
    public boolean addGame(int member, List<Integer> team, List<Integer> opposing, Outcome outcome, boolean allowDraws) {
        if (!isCountedTeam(team) || !isCountedTeam(opposing)) {
            return false;
        }
        boolean draw = outcome == Outcome.DRAW;
        if (outcome == Outcome.NONE || (draw && !allowDraws)) {
            return false;
        }
        seq++;
        for (Integer opponent : opposing) {
            opponents.put(opponent, count(opponents.get(opponent), outcome, allowDraws));
        }
        if (team.size() == 2 && opposing.size() == 2) {
            Integer partner = team.get(0) == member ? team.get(1) : team.get(0);
            String pair = pairKey(opposing);
            Map<String, long[]> perPair = pairs.computeIfAbsent(partner, key -> new LinkedHashMap<>());
            if (!perPair.containsKey(pair)) {
                pairCount++;
            }
            perPair.put(pair, count(perPair.get(pair), outcome, allowDraws));
            if (pairCount > MAX_PAIRS) {
                dropLeastRecentPair();
            }
        }
        return true;
    }

    /**
     * SESSION-55: takes another document's games back out (what a removed session of a season added to a blank document): each entry loses its
     * wins, losses and draws, never below zero, and an entry left with none is dropped. The running number is not rolled back.
     */
    public void subtract(MemberH2hDoc contribution) {
        contribution.opponents.forEach((number, gone) -> {
            long[] mine = opponents.get(number);
            if (mine != null && take(mine, gone)) {
                opponents.remove(number);
            }
        });
        contribution.pairs.forEach((partner, goneByPair) -> {
            Map<String, long[]> perPair = pairs.get(partner);
            if (perPair == null) {
                return;
            }
            goneByPair.forEach((pair, gone) -> {
                long[] mine = perPair.get(pair);
                if (mine != null && take(mine, gone)) {
                    perPair.remove(pair);
                    pairCount--;
                }
            });
            if (perPair.isEmpty()) {
                pairs.remove(partner);
            }
        });
    }

    /** The member's entry against one opponent as {@code [wins, losses(, draws), seq]}, or null; for tests and reads. */
    public long[] against(int opponent) {
        long[] entry = opponents.get(opponent);
        return entry == null ? null : entry.clone();
    }

    /** The member's entry with a partner against an opposing pair, or null; for tests and reads. */
    public long[] withPartnerAgainst(int partner, List<Integer> opposingPair) {
        Map<String, long[]> perPair = pairs.get(partner);
        long[] entry = perPair == null ? null : perPair.get(pairKey(opposingPair));
        return entry == null ? null : entry.clone();
    }

    /** Every opponent with the member's result against them, for reads. */
    public Map<Integer, long[]> opponents() {
        Map<Integer, long[]> copy = new LinkedHashMap<>();
        opponents.forEach((number, entry) -> copy.put(number, entry.clone()));
        return copy;
    }

    /** Every partner with the member's results against each opposing pair, for reads. */
    public Map<Integer, Map<String, long[]>> pairs() {
        Map<Integer, Map<String, long[]>> copy = new LinkedHashMap<>();
        pairs.forEach((partner, perPair) -> {
            Map<String, long[]> inner = new LinkedHashMap<>();
            perPair.forEach((pair, entry) -> inner.put(pair, entry.clone()));
            copy.put(partner, inner);
        });
        return copy;
    }

    public int pairCount() {
        return pairCount;
    }

    public long seq() {
        return seq;
    }

    public boolean isEmpty() {
        return opponents.isEmpty() && pairs.isEmpty();
    }

    /** Whether a team is one this document counts: one or two players ({@value #MAX_TEAM_SIZE} at most). */
    public static boolean isCountedTeam(List<Integer> team) {
        return team != null && team.size() >= 1 && team.size() <= MAX_TEAM_SIZE;
    }

    /** An opposing pair's key: its two member numbers, the smaller first, joined by a dot. */
    public static String pairKey(List<Integer> pair) {
        int a = pair.get(0);
        int b = pair.get(1);
        return a <= b ? a + "." + b : b + "." + a;
    }

    private long[] count(long[] existing, Outcome outcome, boolean allowDraws) {
        long[] entry = existing == null ? (allowDraws ? new long[]{0, 0, 0, 0} : new long[]{0, 0, 0}) : existing;
        if (allowDraws && entry.length == 3) {
            entry = new long[]{entry[0], entry[1], 0, entry[2]};      // an entry stored without draws gains the draws number when the sport starts allowing them
        }
        if (outcome == Outcome.WIN) {
            entry[0]++;
        } else if (outcome == Outcome.LOSS) {
            entry[1]++;
        } else if (outcome == Outcome.DRAW) {
            entry[2]++;
        }
        entry[entry.length - 1] = seq;
        return entry;
    }

    /** Takes {@code gone} off {@code mine} in place; true when nothing is left. */
    private static boolean take(long[] mine, long[] gone) {
        int counts = mine.length - 1;
        boolean any = false;
        for (int i = 0; i < counts; i++) {
            long took = i < gone.length - 1 ? gone[i] : 0L;
            mine[i] = Math.max(0L, mine[i] - took);
            any |= mine[i] > 0;
        }
        return !any;
    }

    private void dropLeastRecentPair() {
        Integer oldestPartner = null;
        String oldestPair = null;
        long oldestSeq = Long.MAX_VALUE;
        for (Map.Entry<Integer, Map<String, long[]>> partner : pairs.entrySet()) {
            for (Map.Entry<String, long[]> pair : partner.getValue().entrySet()) {
                long[] entry = pair.getValue();
                if (entry[entry.length - 1] < oldestSeq) {
                    oldestSeq = entry[entry.length - 1];
                    oldestPartner = partner.getKey();
                    oldestPair = pair.getKey();
                }
            }
        }
        if (oldestPartner != null) {
            Map<String, long[]> perPair = pairs.get(oldestPartner);
            perPair.remove(oldestPair);
            pairCount--;
            if (perPair.isEmpty()) {
                pairs.remove(oldestPartner);
            }
        }
    }

    private static Integer numberOf(Object key) {
        try {
            return Integer.valueOf(String.valueOf(key));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static long[] entryOf(Object value) {
        if (value instanceof List<?> list && (list.size() == 3 || list.size() == 4) && list.stream().allMatch(Number.class::isInstance)) {
            long[] entry = new long[list.size()];
            for (int i = 0; i < entry.length; i++) {
                entry[i] = ((Number) list.get(i)).longValue();
            }
            return entry;
        }
        return null;
    }

    private static List<Object> listOf(long[] entry) {
        List<Object> list = new ArrayList<>();
        for (long value : entry) {
            list.add(value);
        }
        return list;
    }
}
