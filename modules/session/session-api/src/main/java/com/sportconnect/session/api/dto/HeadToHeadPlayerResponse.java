package com.sportconnect.session.api.dto;

/**
 * SESSION-76: one member against one other player, over all their games with one or two players a side
 * ({@code GET .../h2h/members/{userId}/opponents/{opponentId}}).
 *
 * @param sportId  the group's sport
 * @param player   the member whose row is read
 * @param opponent the other player
 * @param record   the member's result against them, or {@code null} when they never met (or the other player has no number in the group)
 */
public record HeadToHeadPlayerResponse(Long sportId, StatsPlayerDto player, StatsPlayerDto opponent, HeadToHeadRecordDto record) {
}
