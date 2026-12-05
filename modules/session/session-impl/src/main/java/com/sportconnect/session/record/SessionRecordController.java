package com.sportconnect.session.record;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.session.api.dto.RecordChangeSetRequest;
import com.sportconnect.session.api.dto.RecordChangeSetResponse;
import com.sportconnect.session.api.dto.RecordRankingRequest;
import com.sportconnect.session.api.dto.SessionRecordDto;
import com.sportconnect.session.api.dto.SessionRecordPlayerDto;
import com.sportconnect.session.api.service.SessionRecordService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * SESSION-50: the results (games) recorded in a session. Same auth convention as
 * {@code SessionController}: {@code @PreAuthorize("hasRole('USER')")} plus
 * {@code SecurityUtils.extractUserId(authentication)}.
 */
@RestController
@RequestMapping("/api/sessions/{sessionId}/records")
@RequiredArgsConstructor
@Tag(name = "Session records", description = "Results (games) recorded in a session.")
public class SessionRecordController {

    private final SessionRecordService sessionRecordService;

    @Operation(summary = "List a session's ranked games",
            description = "SESSION-88: every record that is a ranked game or waiting to become one (status PREPARED, PROPOSED or "
                    + "VERIFIED), oldest first. Replaces the single list of all records. A group session's records are open to its "
                    + "group members, a standalone session's to its JOINED participants.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Records returned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "SESSION_RECORD_NOT_ALLOWED"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SESSION_NOT_FOUND")
    })
    @GetMapping("/ranked")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<SessionRecordDto>>> getRankedRecords(
            @PathVariable Long sessionId, Authentication authentication) {
        List<SessionRecordDto> records = sessionRecordService.getRankedRecords(
                sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Ranked records retrieved successfully", records));
    }

    @Operation(summary = "List a session's normal games",
            description = "SESSION-88: the records with status NORMAL, oldest first. Same access as the ranked list.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Records returned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "SESSION_RECORD_NOT_ALLOWED"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SESSION_NOT_FOUND")
    })
    @GetMapping("/normal")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<SessionRecordDto>>> getNormalRecords(
            @PathVariable Long sessionId, Authentication authentication) {
        List<SessionRecordDto> records = sessionRecordService.getNormalRecords(
                sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Normal records retrieved successfully", records));
    }

    @Operation(summary = "List who a session's games can name",
            description = "SESSION-94: the JOINED players in join order and, in a group session, every other member of the group. "
                    + "selectable is false for a deactivated member who has not joined (listed for their name). Same access as the "
                    + "record lists. Not paginated: a group has at most 500 members.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Players returned"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "SESSION_RECORD_NOT_ALLOWED"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SESSION_NOT_FOUND")
    })
    @GetMapping("/players")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<SessionRecordPlayerDto>>> getRecordPlayers(
            @PathVariable Long sessionId, Authentication authentication) {
        List<SessionRecordPlayerDto> players = sessionRecordService.getRecordPlayers(
                sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Record players retrieved successfully", players));
    }

    @Operation(summary = "Apply a change set to a session's result records",
            description = "Adds, updates and deletes in one transaction (at most 50 operations, 64 KB). "
                    + "Only while the session is SCHEDULED, ONGOING or COMPLETED (SESSION-72) and no later than 24 hours after it "
                    + "ended. Concurrency never errors: the later request wins, an update of a deleted "
                    + "record restores it under a new id, deleting a gone record does nothing. A bad "
                    + "record is refused alone (status REJECTED with its errorCode) and the valid ones are stored; "
                    + "a malformed request is refused whole.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Applied; per-operation results (a REJECTED one carries errorCode and errorParams) and the fresh records"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "SESSION_RECORD_INVALID (malformed request: a missing or repeated ref or id, over 50 operations)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "SESSION_RECORD_NOT_ALLOWED"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SESSION_NOT_FOUND"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "SESSION_RECORD_NOT_LOGGABLE or SESSION_RECORD_WINDOW_CLOSED"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "413", description = "SESSION_RECORD_TOO_LARGE (request over 64 KB)")
    })
    @PostMapping("/changes")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<RecordChangeSetResponse>> applyChanges(
            @PathVariable Long sessionId, Authentication authentication,
            @RequestBody RecordChangeSetRequest request) {
        RecordChangeSetResponse response = sessionRecordService.applyChanges(
                sessionId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Records updated successfully", response));
    }

    @Operation(summary = "Propose a normal game as a ranking game",
            description = "SESSION-88: only a player named in the game, while the session is SCHEDULED, ONGOING or COMPLETED and no "
                    + "later than 24 hours after it ended. The body is the game as the proposer sees it ({ playerIds?, data }): it "
                    + "must name the same players on the same sides as the stored game and its score must make the game rankable. "
                    + "The submitted game is saved (the revision is raised only if it changed), the game becomes PROPOSED and "
                    + "counts as a normal game until every named player confirmed it, and every other active player named in it is "
                    + "told. Returns the record.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Proposed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "SESSION_RECORD_INVALID or SESSION_RECORD_TOO_LARGE"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "SESSION_RECORD_NOT_ALLOWED, SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER or SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SESSION_NOT_FOUND or SESSION_RECORD_NOT_FOUND"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "SESSION_RECORD_NOT_LOGGABLE, SESSION_RECORD_WINDOW_CLOSED, SESSION_RECORD_RANKING_NOT_AVAILABLE, SESSION_RECORD_RANKING_ALREADY_REQUESTED, SESSION_RECORD_RANKING_PLAYERS_CHANGED, SESSION_RECORD_PLAYER_NOT_JOINED, SESSION_RECORD_PLAYER_NOT_MEMBER or SESSION_RECORD_RANKING_NOT_RANKABLE (errorParams.reason)")
    })
    @PostMapping("/{recordId}/ranking-request")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionRecordDto>> requestRanking(
            @PathVariable Long sessionId, @PathVariable Long recordId, Authentication authentication,
            @RequestBody RecordRankingRequest request) {
        SessionRecordDto record = sessionRecordService.requestRanking(
                sessionId, recordId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Ranking game proposed", record));
    }

    @Operation(summary = "Confirm a proposed ranking game",
            description = "Only a player named in the record, in the same window as the proposal; the record must be PREPARED or "
                    + "PROPOSED, and may have no valid score yet (SESSION-88). Confirming again does nothing. The last confirmation of "
                    + "the current content makes it VERIFIED. Returns the record.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Confirmed (or already confirmed)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "SESSION_RECORD_NOT_ALLOWED or SESSION_RECORD_VERIFY_NOT_A_PLAYER"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "SESSION_NOT_FOUND or SESSION_RECORD_NOT_FOUND"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "SESSION_RECORD_NOT_LOGGABLE, SESSION_RECORD_WINDOW_CLOSED, SESSION_RECORD_RANKING_NOT_AVAILABLE or SESSION_RECORD_NOT_PROPOSED")
    })
    @PostMapping("/{recordId}/verify")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionRecordDto>> verify(
            @PathVariable Long sessionId, @PathVariable Long recordId, Authentication authentication) {
        SessionRecordDto record = sessionRecordService.verify(
                sessionId, recordId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Ranking game confirmed", record));
    }
}
