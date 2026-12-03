package com.sportconnect.session.ranking;

import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.sport.api.service.SportService;

import java.util.Map;

/**
 * The one answer for "this sport has no statistics to show": a sport that does not exist and a sport whose statistics switch is off both
 * answer 404 {@code SPORT_NOT_FOUND}, as an unknown sport. Shared by the board reads (SESSION-54) and the sport's default ranking rule read
 * (SESSION-90) so the two cannot drift.
 */
final class StatisticsSportCheck {

    private StatisticsSportCheck() {
    }

    /**
     * @throws NotFoundException 404 {@code SPORT_NOT_FOUND}: the sport is missing or its statistics switch is off
     */
    static void requireOn(SportService sportService, Long sportId) {
        boolean on;
        try {
            on = sportService.isStatisticsEnabled(sportId);
        } catch (ResourceNotFoundException e) {
            on = false;
        }
        if (!on) {
            throw new NotFoundException("SPORT_NOT_FOUND", "Sport not found", Map.of());
        }
    }
}
