package com.sportconnect.session.api.dto;

import java.util.List;

/**
 * SESSION-76: one member against every opponent they have faced in the group (or in a season), over all games of one or two players a side
 * ({@code GET .../h2h/members/{userId}/opponents}). One page, most games first (then most wins, then the opponent's member number).
 *
 * @param sportId the group's sport
 * @param player  the member whose row is read, shown even if they left the group or were deactivated
 * @param items   one page of opponents with the member's result against each
 * @param total   how many opponents the member has in all
 */
public record HeadToHeadOpponentsResponse(Long sportId, StatsPlayerDto player, List<OpponentDto> items, int total) {

    /** One opponent and the member's result against them. */
    public record OpponentDto(StatsPlayerDto opponent, HeadToHeadRecordDto record) {
    }
}
