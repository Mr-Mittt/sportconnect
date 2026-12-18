package com.sportconnect.session.api.dto;

import org.springframework.data.domain.Page;

import java.time.Instant;
import java.util.List;

/**
 * SESSION-73: a group's member statistics for one sport ({@code GET /api/sessions/group/{groupId}/stats}).
 *
 * @param members the current, active members who have a counted game, most games first, one page
 * @param asOf    the newest update among all those members' rows (not only the page), {@code null} when none
 * @param resetState SESSION-105: {@code READY}, {@code PENDING} (the group's leaderboard reset is being recounted: no members are listed) or {@code FAILED}; {@code null} for a season
 */
public record GroupStatisticsResponse(Long sportId, List<String> columns, Page<GroupStatisticsMemberDto> members,
                                      Instant asOf, String resetState) {
    /** A read with no reset to report (a season's list, a group that never had one): {@code resetState} is {@code null}. */
    public GroupStatisticsResponse(Long sportId, List<String> columns, Page<GroupStatisticsMemberDto> members, Instant asOf) {
        this(sportId, columns, members, asOf, null);
    }
}
