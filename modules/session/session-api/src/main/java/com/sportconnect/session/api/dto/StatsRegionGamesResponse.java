package com.sportconnect.session.api.dto;

import java.util.List;
import java.util.UUID;

/**
 * SESSION-107: the latest ranking games a player played with one partner at the venues of one region, newest counted first, at most 10.
 *
 * @param total     how many ranking games the player and the partner have at that region, from the stored counters (all of them, not
 *                  only the ones listed); 0 when the region has no entry for the pair
 * @param truncated whether the list holds fewer games than {@code total}: older games than the stored 10, or games counted before the
 *                  list existed
 * @param games     the stored games that still exist, newest first; the outcome of each is the listed player's
 */
public record StatsRegionGamesResponse(Long sportId, Long regionId, UUID playerId, UUID partnerId, long total, boolean truncated,
                                       List<StatsGameDto> games) {
}
