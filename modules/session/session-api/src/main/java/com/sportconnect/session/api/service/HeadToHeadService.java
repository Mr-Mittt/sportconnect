package com.sportconnect.session.api.service;

import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse;

import java.util.UUID;

/**
 * SESSION-76: a group's head-to-head, read from the {@code h2h} column of one member's own row (SESSION-87): the four questions
 * (a player against all their opponents, a player against a player, a pair against all its opposing pairs, a pair against a pair).
 * Every read is members only, one primary-key lookup of one row selecting only that column, and answers from the member's own side.
 * A season's four reads are on {@link GroupSeasonService}.
 *
 * <p>Shared rules: 403 {@code SESSION_GROUP_MEMBER_REQUIRED} for a non-member and a missing group alike (checked first); 400
 * {@code SESSION_SPORT_REQUIRED} for a group with no sport; 404 {@code SPORT_NOT_FOUND} for a missing or deactivated sport; while the sport's
 * statistics switch is off the answer is empty (the rows are kept). The member asked about may have left the group or been deactivated and is
 * still shown; a member with no row, no number or no games gets an empty answer, never a 404. A read never allocates a member number.
 */
public interface HeadToHeadService {

    /**
     * One member against every opponent they have faced, one page, most games first.
     *
     * @throws com.sportconnect.common.exception.BadRequestException a negative page or a size outside 1 to 50
     */
    HeadToHeadOpponentsResponse getOpponents(Long groupId, UUID callerId, UUID userId, int page, int size);

    /** One member against one other player; {@code record} is {@code null} when they never met. */
    HeadToHeadPlayerResponse getPlayerAgainst(Long groupId, UUID callerId, UUID userId, UUID opponentId);

    /**
     * A member and their partner against every opposing pair, one page, most games first.
     *
     * @throws com.sportconnect.common.exception.BadRequestException a negative page or a size outside 1 to 50
     */
    HeadToHeadPairsResponse getPairs(Long groupId, UUID callerId, UUID userId, UUID partnerId, int page, int size);

    /** A member and their partner against one opposing pair (the two opposing players in either order); {@code record} is {@code null} when they never met. */
    HeadToHeadPairResponse getPairAgainst(Long groupId, UUID callerId, UUID userId, UUID partnerId, UUID opposingA, UUID opposingB);
}
