package com.sportconnect.session.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse;
import com.sportconnect.session.api.service.HeadToHeadService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * SESSION-76: a group's head-to-head, the four reads of one member's row (SESSION-87). Members only. The season's four are on the season
 * controller, under {@code /api/sessions/group/{groupId}/seasons/{seasonId}/h2h}.
 */
@RestController
@RequestMapping("/api/sessions/group/{groupId}/h2h/members/{userId}")
@RequiredArgsConstructor
@Tag(name = "Head-to-head", description = "A member against the other players and pairs of their group, from every counted game of one or two players a side.")
public class HeadToHeadController {

    private final HeadToHeadService headToHeadService;

    @Operation(summary = "A member against every opponent",
            description = "Every opponent the member has faced in the group's games of one or two players a side, with the member's wins, losses (and draws), "
                    + "one page (page from 0, size 1 to 50), most games first. Any member of the group may read it; the member may have left or been deactivated "
                    + "and is still shown. A member with no counted game gets an empty list.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Opponents returned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member of the group, or no such group (SESSION_GROUP_MEMBER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SPORT_NOT_FOUND"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The group has no sport (SESSION_SPORT_REQUIRED), or a bad page or size")
    })
    @GetMapping("/opponents")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<HeadToHeadOpponentsResponse>> opponents(
            @PathVariable Long groupId, @PathVariable UUID userId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Head-to-head opponents retrieved successfully",
                headToHeadService.getOpponents(groupId, SecurityUtils.extractUserId(authentication), userId, page, size)));
    }

    @Operation(summary = "A member against one player",
            description = "The member's wins, losses (and draws) against one other player over all the group's games of one or two players a side; "
                    + "record is null when they never met. Members only; same errors as the opponents list.")
    @GetMapping("/opponents/{opponentId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<HeadToHeadPlayerResponse>> player(
            @PathVariable Long groupId, @PathVariable UUID userId, @PathVariable UUID opponentId, Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Head-to-head against the player retrieved successfully",
                headToHeadService.getPlayerAgainst(groupId, SecurityUtils.extractUserId(authentication), userId, opponentId)));
    }

    @Operation(summary = "A member and their partner against every opposing pair",
            description = "Doubles only: every opposing pair the member and this partner have played, one page, most games first. capped is true when the member's "
                    + "row holds its limit of 1,000 pair entries, so the oldest may be missing. Members only; same errors as the opponents list.")
    @GetMapping("/partners/{partnerId}/pairs")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<HeadToHeadPairsResponse>> pairs(
            @PathVariable Long groupId, @PathVariable UUID userId, @PathVariable UUID partnerId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Head-to-head pairs retrieved successfully",
                headToHeadService.getPairs(groupId, SecurityUtils.extractUserId(authentication), userId, partnerId, page, size)));
    }

    @Operation(summary = "A member and their partner against one opposing pair",
            description = "Doubles only: the result of the member and partner against the pair of the two players given (either order); record is null when they "
                    + "never met it. Members only; same errors as the opponents list.")
    @GetMapping("/partners/{partnerId}/pairs/{opposingA}/{opposingB}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<HeadToHeadPairResponse>> pair(
            @PathVariable Long groupId, @PathVariable UUID userId, @PathVariable UUID partnerId,
            @PathVariable UUID opposingA, @PathVariable UUID opposingB, Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Head-to-head against the pair retrieved successfully",
                headToHeadService.getPairAgainst(groupId, SecurityUtils.extractUserId(authentication), userId, partnerId, opposingA, opposingB)));
    }
}
