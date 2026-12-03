package com.sportconnect.session.stats;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.group.api.service.GroupMemberNumberService;
import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse;
import com.sportconnect.session.api.dto.HeadToHeadRecordDto;
import com.sportconnect.session.api.dto.StatsPlayerDto;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * SESSION-76: turns one member's head-to-head ({@link MemberH2hDoc}, already loaded by the caller from the group's or the season's row) into the
 * four answers: a player against all opponents, against one player, a pair against all opposing pairs, against one pair. The gates, the sport
 * and the row lookup are the callers' ({@code HeadToHeadServiceImpl}, {@code GroupSeasonServiceImpl}); this class holds what the two scopes
 * share, so a group and a season answer the same shapes through one code.
 *
 * <p>Numbers and names: a group's rows name its members by permanent member number. The ids asked about are turned into numbers with
 * {@link GroupMemberNumberService#findMemberNumbers} (a read that <b>never allocates</b>: a user with no number has met nobody), and the numbers
 * of the page being answered are turned back into users with one batch call and one batch name lookup (the display lookup: a deactivated or
 * departed player keeps their name). A number nobody has is left out of its entry.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class HeadToHeadReader {

    /** The most items a page holds. */
    static final int MAX_PAGE = 50;

    private final GroupMemberNumberService memberNumbers;
    private final UserService userService;

    /** The member against every opponent: one page, most games first, then most wins, then the lowest opponent number. */
    public HeadToHeadOpponentsResponse opponents(Long groupId, Long sportId, UUID userId, MemberH2hDoc doc, int page, int size) {
        requirePage(page, size);
        List<Map.Entry<Integer, long[]>> all = new ArrayList<>(doc.opponents().entrySet());
        all.sort(Comparator.<Map.Entry<Integer, long[]>>comparingLong(e -> games(e.getValue())).reversed()
                .thenComparing(Comparator.<Map.Entry<Integer, long[]>>comparingLong(e -> e.getValue()[0]).reversed())
                .thenComparingInt(Map.Entry::getKey));
        List<Map.Entry<Integer, long[]>> slice = slice(all, page, size);

        Set<Integer> numbers = new LinkedHashSet<>();
        slice.forEach(e -> numbers.add(e.getKey()));
        Map<Integer, UUID> userOf = numbers.isEmpty() ? Map.of() : memberNumbers.getUserIdsByMemberNumbers(groupId, numbers);
        Set<UUID> ids = new LinkedHashSet<>();
        ids.add(userId);
        slice.forEach(e -> {
            UUID user = userOf.get(e.getKey());
            if (user != null) {
                ids.add(user);
            }
        });
        Map<UUID, StatsPlayerDto> names = names(ids);

        List<HeadToHeadOpponentsResponse.OpponentDto> items = new ArrayList<>();
        for (Map.Entry<Integer, long[]> entry : slice) {
            UUID user = userOf.get(entry.getKey());
            if (user != null) {
                items.add(new HeadToHeadOpponentsResponse.OpponentDto(player(names, user), record(entry.getValue())));
            }
        }
        return new HeadToHeadOpponentsResponse(sportId, player(names, userId), items, all.size());
    }

    /** The member against one player; the record is null when they never met (or the other has no number in the group). */
    public HeadToHeadPlayerResponse against(Long groupId, Long sportId, UUID userId, UUID opponentId, MemberH2hDoc doc) {
        Map<UUID, Integer> numbers = memberNumbers.findMemberNumbers(groupId, List.of(opponentId));
        Integer opponent = numbers.get(opponentId);
        long[] entry = opponent == null || opponentId.equals(userId) ? null : doc.against(opponent);
        Map<UUID, StatsPlayerDto> names = names(new LinkedHashSet<>(List.of(userId, opponentId)));
        return new HeadToHeadPlayerResponse(sportId, player(names, userId), player(names, opponentId), entry == null ? null : record(entry));
    }

    /** The member and a partner against every opposing pair: one page, most games first, then most wins, then the lowest pair. */
    public HeadToHeadPairsResponse pairs(Long groupId, Long sportId, UUID userId, UUID partnerId, MemberH2hDoc doc, int page, int size) {
        requirePage(page, size);
        Integer partner = memberNumbers.findMemberNumbers(groupId, List.of(partnerId)).get(partnerId);
        Map<String, long[]> perPair = partner == null || partnerId.equals(userId)
                ? Map.of() : doc.pairs().getOrDefault(partner, Map.of());
        List<Map.Entry<String, long[]>> all = new ArrayList<>(perPair.entrySet());
        all.sort(Comparator.<Map.Entry<String, long[]>>comparingLong(e -> games(e.getValue())).reversed()
                .thenComparing(Comparator.<Map.Entry<String, long[]>>comparingLong(e -> e.getValue()[0]).reversed())
                .thenComparing(HeadToHeadReader::pairOrder));
        List<Map.Entry<String, long[]>> slice = slice(all, page, size);

        Set<Integer> numbers = new LinkedHashSet<>();
        slice.forEach(e -> numbers.addAll(numbersOf(e.getKey())));
        Map<Integer, UUID> userOf = numbers.isEmpty() ? Map.of() : memberNumbers.getUserIdsByMemberNumbers(groupId, numbers);
        Set<UUID> ids = new LinkedHashSet<>(List.of(userId, partnerId));
        slice.forEach(e -> numbersOf(e.getKey()).forEach(n -> {
            UUID user = userOf.get(n);
            if (user != null) {
                ids.add(user);
            }
        }));
        Map<UUID, StatsPlayerDto> names = names(ids);

        List<HeadToHeadPairsResponse.PairDto> items = new ArrayList<>();
        for (Map.Entry<String, long[]> entry : slice) {
            List<StatsPlayerDto> opposing = new ArrayList<>();
            for (Integer number : numbersOf(entry.getKey())) {
                UUID user = userOf.get(number);
                if (user != null) {
                    opposing.add(player(names, user));
                }
            }
            if (opposing.size() == 2) {
                items.add(new HeadToHeadPairsResponse.PairDto(opposing, record(entry.getValue())));
            }
        }
        return new HeadToHeadPairsResponse(sportId, player(names, userId), player(names, partnerId), items, all.size(),
                doc.pairCount() >= MemberH2hDoc.MAX_PAIRS);
    }

    /** The member and a partner against one opposing pair, the two players in either order; the record is null when they never met it. */
    public HeadToHeadPairResponse pairAgainst(Long groupId, Long sportId, UUID userId, UUID partnerId, UUID opposingA, UUID opposingB,
                                              MemberH2hDoc doc) {
        Map<UUID, Integer> numbers = memberNumbers.findMemberNumbers(groupId, List.of(partnerId, opposingA, opposingB));
        Integer partner = numbers.get(partnerId);
        Integer a = numbers.get(opposingA);
        Integer b = numbers.get(opposingB);
        long[] entry = null;
        // a pair of two different players, none of them the member: anything else cannot have been played
        boolean askable = partner != null && a != null && b != null && !a.equals(b) && !partnerId.equals(userId)
                && !opposingA.equals(userId) && !opposingB.equals(userId) && !opposingA.equals(partnerId) && !opposingB.equals(partnerId);
        if (askable) {
            entry = doc.withPartnerAgainst(partner, List.of(a, b));
        }
        Map<UUID, StatsPlayerDto> names = names(new LinkedHashSet<>(List.of(userId, partnerId, opposingA, opposingB)));
        return new HeadToHeadPairResponse(sportId, player(names, userId), player(names, partnerId),
                List.of(player(names, opposingA), player(names, opposingB)), entry == null ? null : record(entry),
                doc.pairCount() >= MemberH2hDoc.MAX_PAIRS);
    }

    /** The record of a stored entry {@code [wins, losses, (draws), seq]}: draws only when the entry carries the draws number. */
    static HeadToHeadRecordDto record(long[] entry) {
        boolean hasDraws = entry.length == 4;
        long wins = entry[0];
        long losses = entry[1];
        long draws = hasDraws ? entry[2] : 0L;
        return new HeadToHeadRecordDto(wins, losses, hasDraws ? draws : null, wins + losses + draws);
    }

    private static long games(long[] entry) {
        return entry[0] + entry[1] + (entry.length == 4 ? entry[2] : 0L);
    }

    /** The two numbers of a pair key {@code "a.b"}; anything else gives none. */
    private static List<Integer> numbersOf(String pairKey) {
        String[] parts = pairKey.split("\\.");
        if (parts.length != 2) {
            return List.of();
        }
        try {
            return List.of(Integer.valueOf(parts[0]), Integer.valueOf(parts[1]));
        } catch (NumberFormatException e) {
            return List.of();
        }
    }

    /** Orders pair keys by their numbers, not as text ({@code "9.10"} before {@code "10.11"}). */
    private static int pairOrder(Map.Entry<String, long[]> a, Map.Entry<String, long[]> b) {
        List<Integer> x = numbersOf(a.getKey());
        List<Integer> y = numbersOf(b.getKey());
        if (x.size() != 2 || y.size() != 2) {
            return a.getKey().compareTo(b.getKey());
        }
        int first = Integer.compare(x.get(0), y.get(0));
        return first != 0 ? first : Integer.compare(x.get(1), y.get(1));
    }

    private static <T> List<T> slice(List<T> all, int page, int size) {
        long start = (long) page * size;
        if (start >= all.size()) {
            return List.of();
        }
        return all.subList((int) start, (int) Math.min(all.size(), start + size));
    }

    private static void requirePage(int page, int size) {
        if (page < 0) {
            throw invalid("page must not be negative");
        }
        if (size < 1 || size > MAX_PAGE) {
            throw invalid("size must be between 1 and " + MAX_PAGE);
        }
    }

    /** A technical 400 (no error code, SESSION-45): the client never produces it. */
    private static BadRequestException invalid(String message) {
        log.warn("Rejected head-to-head request parameters: {}", message);
        return new BadRequestException(message);
    }

    /** One batch display lookup; an id the lookup does not know stays in the answer with no name. */
    private Map<UUID, StatsPlayerDto> names(Set<UUID> ids) {
        Map<UUID, StatsPlayerDto> result = new LinkedHashMap<>();
        Map<UUID, UserSummaryResponse> summaries = userService.getUserSummariesByIds(new ArrayList<>(ids));
        for (UUID id : ids) {
            UserSummaryResponse summary = summaries.get(id);
            result.put(id, summary == null ? new StatsPlayerDto(id, null, null)
                    : new StatsPlayerDto(id, summary.getFullName(), summary.getAvatarUrl()));
        }
        return result;
    }

    private static StatsPlayerDto player(Map<UUID, StatsPlayerDto> names, UUID id) {
        return names.getOrDefault(id, new StatsPlayerDto(id, null, null));
    }
}
