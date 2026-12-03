package com.sportconnect.session.api.dto;

import java.util.List;

/**
 * SESSION-76: one member and their partner against every opposing pair they have played, in doubles
 * ({@code GET .../h2h/members/{userId}/partners/{partnerId}/pairs}). One page, most games first (then most wins, then the pair key).
 *
 * @param sportId the group's sport
 * @param player  the member whose row is read
 * @param partner their partner in those games
 * @param items   one page of opposing pairs with the result of the member and partner against each
 * @param total   how many opposing pairs the member has with this partner in all
 * @param capped  {@code true} when the member's row is at its cap of 1,000 partner and pair entries, so the least recently played
 *                ones may have been dropped and this list may be incomplete (SESSION-87, C15)
 */
public record HeadToHeadPairsResponse(Long sportId, StatsPlayerDto player, StatsPlayerDto partner, List<PairDto> items, int total,
                                      boolean capped) {

    /** One opposing pair and the result against it. */
    public record PairDto(List<StatsPlayerDto> opposing, HeadToHeadRecordDto record) {
    }
}
