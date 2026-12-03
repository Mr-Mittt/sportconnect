package com.sportconnect.session.api.service;

import com.sportconnect.session.api.dto.CreateSeasonRequest;
import com.sportconnect.session.api.dto.FittingSeasonResponse;
import com.sportconnect.session.api.dto.GroupMemberStatisticsResponse;
import com.sportconnect.session.api.dto.GroupStatisticsResponse;
import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse;
import com.sportconnect.session.api.dto.LeaderboardRefreshResponse;
import com.sportconnect.session.api.dto.LeaderboardResponse;
import com.sportconnect.session.api.dto.SeasonDefaultsResponse;
import com.sportconnect.session.api.dto.SeasonLinkedSessionResponse;
import com.sportconnect.session.api.dto.SeasonLinksRequest;
import com.sportconnect.session.api.dto.SeasonResponse;
import com.sportconnect.session.api.dto.SeasonStatus;
import com.sportconnect.session.api.dto.UpdateSeasonRequest;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * SESSION-55: a group's seasons, periods of up to 31 days with their own statistics and board. Reads are for any member of an
 * active group; every write is for its owner and admins ({@code canManageMembers}). A missing or inactive group is
 * 404 {@code GROUP_NOT_FOUND}, a non-member 403 {@code SESSION_GROUP_MEMBER_REQUIRED}, a plain member on a write 403
 * {@code SESSION_GROUP_ADMIN_REQUIRED}, a season that is not this group's 404 {@code SESSION_SEASON_NOT_FOUND}. A change and the
 * group post that announces it are one transaction.
 */
public interface GroupSeasonService {

    /** What the create form pre-fills (the group's effective stat list and ranking rule, its timezone, today in it). Owner or admin. */
    SeasonDefaultsResponse getDefaults(Long groupId, UUID callerId);

    /**
     * Creates a season. Order of the refusals: permission, then the dates (400 {@code SESSION_SEASON_DATES_INVALID},
     * {@code SESSION_SEASON_START_IN_PAST}, {@code SESSION_SEASON_TOO_LONG}), the group's timezone (409
     * {@code SESSION_SEASON_TIMEZONE_MISSING}), the stat list and rule, then, under a lock on the group, the limit of two open
     * seasons (409 {@code SESSION_SEASON_LIMIT}) and the overlap with any season that is not cancelled (409
     * {@code SESSION_SEASON_OVERLAP}). Writes the season, its anchor post and the "created" announcement.
     */
    SeasonResponse create(Long groupId, UUID callerId, CreateSeasonRequest request);

    /** Edits a {@code SCHEDULED} season (409 {@code SESSION_SEASON_NOT_EDITABLE} otherwise, before any field); the same checks as create. */
    SeasonResponse update(Long groupId, Long seasonId, UUID callerId, UpdateSeasonRequest request);

    /** Cancels a {@code SCHEDULED} or {@code ONGOING} season (409 {@code SESSION_SEASON_NOT_CANCELLABLE} otherwise); it stays readable. */
    SeasonResponse cancel(Long groupId, Long seasonId, UUID callerId);

    /**
     * Finalises a {@code COMPLETED} season at once, without waiting for the guard (owner or admin; 409 {@code SESSION_SEASON_NOT_FINALISABLE}
     * otherwise): the sessions the engine has not counted yet are counted straight into the season (the engine still counts them into the players'
     * and the group's own rows later), then the season is {@code FINALISED}, frozen, and the group is told. Idempotent: a season the status job
     * finalised a moment ago answers 409 as any season that is no longer completed.
     */
    SeasonResponse finalise(Long groupId, Long seasonId, UUID callerId);

    /** One season with the like state of its anchor. Any member. */
    SeasonResponse get(Long groupId, Long seasonId, UUID callerId);

    /** The group's seasons, newest start first, optionally narrowed to some statuses (none = all). Any member. */
    Page<SeasonResponse> list(Long groupId, UUID callerId, Set<SeasonStatus> statuses, Pageable pageable);

    /**
     * SESSION-92: the sessions <b>in the season</b>, newest start first, a page of {@code pageable} (the caller's page and size; the order is fixed),
     * each with its end time, status and whether the season counted it. A MANUAL season lists the sessions linked to it (a linked session cancelled
     * later stays, as the owner's own decision); an AUTO season lists the group's sessions that end in its window with a status of scheduled,
     * ongoing or completed, except the ones the owner unlinked. Any member.
     */
    Page<SeasonLinkedSessionResponse> getLinks(Long groupId, Long seasonId, UUID callerId, Pageable pageable);

    /**
     * Links and unlinks sessions of a season while it is {@code SCHEDULED}, {@code ONGOING} or {@code COMPLETED} (SESSION-92: a season that has not
     * started takes edits too; 409 {@code SESSION_SEASON_LINKS_NOT_ALLOWED} for {@code FINALISED} and {@code CANCELLED}), both modes. <b>Adding</b>
     * must pass the adding gate (a session of this group whose <i>end time</i> is in the season's window and whose status is scheduled, ongoing or
     * completed; 400 {@code SESSION_SEASON_SESSION_INVALID} with {@code reason} {@code NOT_FOUND}, {@code NOT_IN_GROUP}, {@code CANCELLED},
     * {@code NOT_SCHEDULED} or {@code OUT_OF_RANGE}); on a MANUAL season it links, on an AUTO season it puts back a session that was unlinked
     * (anything else is a no-op). <b>Removing</b> takes the games the season had counted out at once; on a MANUAL season it deletes the link, on
     * an AUTO season it records the session as unlinked (it must be a session of the group ending in the window). A session the statistics
     * engine has already finished is counted at once when it is added back to a season that counts ({@code ONGOING} or {@code COMPLETED}); any
     * other is counted by the engine or the finalise sweep later. At most 20 ids per list. Returns the first page (20) of the list
     * {@link #getLinks} answers.
     */
    Page<SeasonLinkedSessionResponse> updateLinks(Long groupId, Long seasonId, UUID callerId, SeasonLinksRequest request);

    /**
     * SESSION-91, SESSION-92: the seasons this session can be added to or taken out of: the group's {@code SCHEDULED}, {@code ONGOING} or
     * {@code COMPLETED} seasons whose window holds the session's end time (at most one, seasons do not overlap), each with whether the session is
     * in it (a MANUAL season has it linked, an AUTO season has not unlinked it). 404 {@code SESSION_NOT_FOUND} for an unknown session; a session
     * with no group answers an empty list; then the member check (403 {@code SESSION_GROUP_MEMBER_REQUIRED}: any member reads, only an owner or
     * admin can change it); a cancelled session or a draft answers an empty list.
     */
    List<FittingSeasonResponse> getFittingSeasons(Long sessionId, UUID callerId);

    /** The season's members' statistics: the same list the group's endpoint answers, through the season's own stat list. Any member. */
    GroupStatisticsResponse getStatistics(Long groupId, Long seasonId, UUID callerId, Pageable pageable);

    /** One member's detail in the season: the same shape as the group's member detail. Any member. */
    GroupMemberStatisticsResponse getMemberStatistics(Long groupId, Long seasonId, UUID callerId, UUID memberId, int page, int size);

    /**
     * SESSION-76: the season's head-to-head, the four reads of {@link HeadToHeadService} over the season's own member rows
     * ({@code season_member_stats.h2h}): any member of the group (404 {@code SESSION_SEASON_NOT_FOUND}, then 403 {@code SESSION_GROUP_MEMBER_REQUIRED}).
     * A member with no row in the season gets an empty answer.
     */
    HeadToHeadOpponentsResponse getHeadToHeadOpponents(Long groupId, Long seasonId, UUID callerId, UUID userId, int page, int size);

    /** SESSION-76: one member against one player in the season; {@code record} is {@code null} when they never met. */
    HeadToHeadPlayerResponse getHeadToHeadPlayer(Long groupId, Long seasonId, UUID callerId, UUID userId, UUID opponentId);

    /** SESSION-76: a member and their partner against every opposing pair in the season, one page. */
    HeadToHeadPairsResponse getHeadToHeadPairs(Long groupId, Long seasonId, UUID callerId, UUID userId, UUID partnerId, int page, int size);

    /** SESSION-76: a member and their partner against one opposing pair in the season. */
    HeadToHeadPairResponse getHeadToHeadPair(Long groupId, Long seasonId, UUID callerId, UUID userId, UUID partnerId, UUID opposingA, UUID opposingB);

    /**
     * The season's leaderboard (SESSION-55 slice 3): the same board shape as the group's, ranked by the season's own rule over the season's own rows,
     * every entry carrying {@code initRank} (the rank it had on the group's board when the season started, for a season that inherits). Any member.
     */
    LeaderboardResponse getLeaderboard(Long groupId, Long seasonId, UUID callerId, String kind, Integer cursor, int size);

    /**
     * Builds the season's board now (owner or admin), once an hour (429 {@code SESSION_RANKING_COOLDOWN}; 409 {@code SESSION_RANKING_IN_PROGRESS}
     * while it is being built), keeping the previous ranks of the last nightly build.
     */
    LeaderboardRefreshResponse refreshLeaderboard(Long groupId, Long seasonId, UUID callerId);

    /** The season's discussion thread, gated like a session's (the season's group members). */
    Page<CommentResponse> getComments(Long groupId, Long seasonId, UUID callerId, Pageable pageable);

    CommentResponse createComment(Long groupId, Long seasonId, UUID callerId, CreateCommentRequest request);

    void likeComment(Long groupId, Long seasonId, Long commentId, UUID callerId);

    void unlikeComment(Long groupId, Long seasonId, Long commentId, UUID callerId);

    /** Likes the season itself (its anchor post). */
    void like(Long groupId, Long seasonId, UUID callerId);

    void unlike(Long groupId, Long seasonId, UUID callerId);
}
