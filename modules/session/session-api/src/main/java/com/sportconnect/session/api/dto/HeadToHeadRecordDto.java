package com.sportconnect.session.api.dto;

/**
 * SESSION-76: a head-to-head result from one member's side: how often they won, lost and (only for a sport whose games can end in a draw)
 * drew against the other player or pair.
 *
 * @param wins   games the member's side won
 * @param losses games the member's side lost
 * @param draws  games drawn, or {@code null} when the sport keeps no draws (the stored entry has no draws number)
 * @param games  wins + losses + draws
 */
public record HeadToHeadRecordDto(long wins, long losses, Long draws, long games) {
}
