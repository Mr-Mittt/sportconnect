package com.sportconnect.session.api.service;

import com.sportconnect.session.api.dto.RankingRuleRequest;
import com.sportconnect.session.api.dto.RankingRuleResponse;

import java.util.List;
import java.util.UUID;

/**
 * SESSION-54 — the server-only ranking rules of the leaderboards (admin only; the controller gates the role). A rule is data:
 * an ordered list of sort keys that names catalog stats, never a class. A change makes the sport's boards (or the country's)
 * rebuild whole at the next ranking run.
 */
public interface RankingRuleService {

    /**
     * Creates or replaces the rule of a sport, scope and kind, and marks the boards it covers for a full rebuild.
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException the sport does not exist
     * @throws com.sportconnect.common.exception.BadRequestException       a coded 400 ({@code SESSION_RANKING_SORT_INVALID},
     *                                                                     {@code SESSION_RANKING_KIND_INVALID},
     *                                                                     {@code SESSION_RANKING_SCOPE_INVALID},
     *                                                                     {@code SESSION_RANKING_MIN_GAMES_INVALID})
     * @throws com.sportconnect.common.exception.ConflictException         409 {@code SESSION_RANKING_STATISTICS_NOT_CONFIGURED}: the
     *                                                                     sport's result schema collects nothing
     */
    RankingRuleResponse save(UUID adminId, Long sportId, RankingRuleRequest request);

    /** Every rule of the sport, the sport default first. */
    List<RankingRuleResponse> list(Long sportId);

    /**
     * SESSION-90: the sport's default ranking rules (the SPORT scope only), one per board kind that has one, for any signed-in user. A
     * country's or a group's own rule is never returned (a country rule never applies to a group board, 2026-11-26; a group's own are
     * read by {@link #listGroupRules}). The rules are returned as the admin set them, not narrowed by any group's stat list.
     *
     * @throws com.sportconnect.common.exception.NotFoundException 404 {@code SPORT_NOT_FOUND}: the sport is missing or its statistics
     *                                                             switch is off
     */
    List<RankingRuleResponse> listSportDefaultRules(Long sportId);

    /** Removes a rule (the boards it covered fall back to a broader rule, or lose that kind of board) and marks them for a rebuild. */
    void delete(Long sportId, String scopeType, Long scopeId, String kind);

    /** Marks every board of the sport for a full rebuild and asks the ranking worker to run now. */
    void rebuild(Long sportId);

    /** Asks the ranking worker to rank every dirty board now (the nightly pass, on demand). */
    void runNow();

    /**
     * A group's own sort list for one board kind (group owner or admin; the sport is the group's, the request's scope is ignored).
     * 403 {@code SESSION_GROUP_MEMBER_REQUIRED} / {@code SESSION_GROUP_ADMIN_REQUIRED}; the same coded 400s as an admin rule.
     */
    RankingRuleResponse saveGroupRule(UUID callerId, Long groupId, RankingRuleRequest request);

    /** The group's own rules (any member). A kind with none follows the sport's rule. */
    List<RankingRuleResponse> listGroupRules(UUID callerId, Long groupId);

    /** Removes the group's own rule of a kind (owner or admin): the board goes back to the sport's rule. 404 when there is none. */
    void deleteGroupRule(UUID callerId, Long groupId, String kind);
}
