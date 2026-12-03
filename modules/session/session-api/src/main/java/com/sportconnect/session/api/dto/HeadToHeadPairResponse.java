package com.sportconnect.session.api.dto;

import java.util.List;

/**
 * SESSION-76: a member and their partner against one opposing pair, in doubles
 * ({@code GET .../h2h/members/{userId}/partners/{partnerId}/pairs/{aId}/{bId}}).
 *
 * @param sportId  the group's sport
 * @param player   the member whose row is read
 * @param partner  their partner
 * @param opposing the two opposing players, in the order asked
 * @param record   the result of the member and partner against that pair, or {@code null} when they never met it (or the entry was
 *                 dropped at the cap: see {@code capped})
 * @param capped   {@code true} when the member's row is at its cap of 1,000 partner and pair entries (SESSION-87, C15)
 */
public record HeadToHeadPairResponse(Long sportId, StatsPlayerDto player, StatsPlayerDto partner, List<StatsPlayerDto> opposing,
                                     HeadToHeadRecordDto record, boolean capped) {
}
