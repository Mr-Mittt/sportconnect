package com.sportconnect.session.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.session.api.dto.CancelSessionRequest;
import com.sportconnect.session.api.dto.CreateSessionRequest;
import com.sportconnect.session.api.dto.GroupSessionHistoryDatesResponse;
import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.RejectParticipantRequest;
import com.sportconnect.session.api.dto.SetParticipantRequest;
import com.sportconnect.session.api.dto.SessionDiscoverDateCountsResponse;
import com.sportconnect.session.api.dto.SessionHistoryDatesResponse;
import com.sportconnect.session.api.dto.SessionParticipantResponse;
import com.sportconnect.session.api.dto.SessionResponse;
import com.sportconnect.session.api.dto.SessionShareResponse;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.ShareSessionRequest;
import com.sportconnect.session.api.dto.StartTimeFilter;
import com.sportconnect.session.api.dto.ThreadPersonResponse;
import com.sportconnect.session.api.dto.UpdateSessionRequest;
import com.sportconnect.session.api.service.SessionService;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Slf4j
@RestController
@RequestMapping("/api/sessions")
@RequiredArgsConstructor
@Tag(name = "Sessions", description = "Scheduled sports activities — group-recurring or standalone.")
public class SessionController {

    private final SessionService sessionService;

    /** SESSION-25 — the only status values {@code GET /discover} accepts (a caller-supplied
     * status outside this set is a BadRequestException). Matches {@code SessionServiceImpl
     * .DISCOVER_DEFAULT_STATUSES}, kept as its own copy here since it's a controller-layer
     * validation concern, not a service-layer default. */
    private static final Set<SessionStatus> DISCOVERABLE_STATUSES =
            Set.of(SessionStatus.PREPARING, SessionStatus.SCHEDULED, SessionStatus.ONGOING);

    /** Builds the un-coded 400 for a technical query-parameter validation failure (SESSION-45: the
     * client never produces these, so no error code - the English message is the generic answer)
     * and logs it so a bad caller can be investigated from the server log. */
    private static BadRequestException invalidRequest(String message) {
        log.warn("Rejected session request parameters: {}", message);
        return new BadRequestException(message);
    }

    @Operation(summary = "Create a session", description = "groupId omitted → standalone (any user). groupId set → any member of that group (SESSION-GROUP-1); the sport is the group's, audience decides who is notified.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Session created"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed (SESSION_SPORT_REQUIRED, SESSION_LOCATION_SPORT_MISMATCH, SESSION_FEE_AMOUNT_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member of the group (SESSION_GROUP_MEMBER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PostMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionResponse>> createSession(
            Authentication authentication,
            @Valid @RequestBody CreateSessionRequest request) {
        SessionResponse response = sessionService.createSession(SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Session created successfully", response));
    }

    @Operation(summary = "Get a session by id", description = "Includes the caller's own participation status (SESSION-9), if any. SESSION-40: gated by SessionDetailGate — visible if isPublic, or (standalone) the caller holds a JOINED/REQUESTED/INVITED participant row, or (group-linked) the caller is a group member. 404 if the session doesn't exist or its parent group is no longer active; 403 if it exists but isn't visible to the caller.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Session found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Session exists but isn't visible to the caller (SESSION-97: a signed-out caller sees only a public standalone session)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found, or its parent group is no longer active")
    })
    @GetMapping("/{sessionId}")
    public ResponseEntity<ApiResponse<SessionResponse>> getSession(
            @PathVariable Long sessionId,
            Authentication authentication) {
        SessionResponse response = sessionService.getSession(sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Session retrieved successfully", response));
    }

    @Operation(summary = "List a group's sessions", description = "SESSION-40: member-only regardless of the group's own public/private flag (widened 2026-09-22 from the previous private-group-only gate, which left a public group's sessions listable by any authenticated user). Every status, in the caller's own sort. SESSION-GROUP-12: the SESSION-GROUP-2 bucket parameter is gone; the group Sessions tab reads /today, /later, /history/dates and /history below.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Caller is not a member of this group (SESSION_GROUP_MEMBER_REQUIRED)")
    })
    @GetMapping("/group/{groupId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getGroupSessions(
            @PathVariable Long groupId,
            Authentication authentication,
            Pageable pageable) {
        Page<SessionResponse> response = sessionService.getGroupSessions(
                groupId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "A group's sessions playing today", description = "SESSION-GROUP-12: sessions whose playing time overlaps today in viewerZoneId (a session that started yesterday and ends today or tomorrow counts; one with no end ends at its start), filtered by the repeatable status (any of PREPARING, SCHEDULED, ONGOING, COMPLETED, CANCELLED; required). Order: ONGOING, SCHEDULED, PREPARING, COMPLETED, CANCELLED, then start; the caller's own sort is ignored; page size defaults to 50, at most 100. Members only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "status or viewerZoneId missing or invalid"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Caller is not a member of this group (SESSION_GROUP_MEMBER_REQUIRED)")
    })
    @GetMapping("/group/{groupId}/today")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getGroupTodaySessions(
            @PathVariable Long groupId,
            @RequestParam List<SessionStatus> status,
            @RequestParam String viewerZoneId,
            Authentication authentication,
            @PageableDefault(size = 50) Pageable pageable) {
        Page<SessionResponse> response = sessionService.getGroupTodaySessions(
                groupId, SecurityUtils.extractUserId(authentication), status, viewerZoneId, pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "A group's sessions from tomorrow on", description = "SESSION-GROUP-12: sessions starting from the start of tomorrow in viewerZoneId on, filtered by the repeatable status (PREPARING, SCHEDULED or CANCELLED; required), soonest start first; the caller's own sort is ignored. Members only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "status missing or outside PREPARING, SCHEDULED, CANCELLED, or viewerZoneId missing or invalid"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Caller is not a member of this group (SESSION_GROUP_MEMBER_REQUIRED)")
    })
    @GetMapping("/group/{groupId}/later")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getGroupLaterSessions(
            @PathVariable Long groupId,
            @RequestParam List<SessionStatus> status,
            @RequestParam String viewerZoneId,
            Authentication authentication,
            @PageableDefault(size = 20) Pageable pageable) {
        Page<SessionResponse> response = sessionService.getGroupLaterSessions(
                groupId, SecurityUtils.extractUserId(authentication), status, viewerZoneId, pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "The end dates of a group's finished sessions", description = "SESSION-GROUP-12: the distinct end dates (end = the end time, or the start when there is none; in viewerZoneId) of the group's COMPLETED and/or CANCELLED sessions (repeatable status, required), inside a window of days calendar days (default 30, at most 90) ending the day before before (omitted = today, so the first window ends yesterday; a later before is treated as today), newest first, each with its count. nextBefore is the window's first day: pass it as before for the window before. hasMore: a matching session ends before this window (the window itself may hold no date). Members only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Dates (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "status missing or outside COMPLETED, CANCELLED, days not positive, or viewerZoneId missing or invalid"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Caller is not a member of this group (SESSION_GROUP_MEMBER_REQUIRED)")
    })
    @GetMapping("/group/{groupId}/history/dates")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<GroupSessionHistoryDatesResponse>> getGroupHistoryDates(
            @PathVariable Long groupId,
            @RequestParam List<SessionStatus> status,
            @RequestParam(required = false) LocalDate before,
            @RequestParam(defaultValue = "30") int days,
            @RequestParam String viewerZoneId,
            Authentication authentication) {
        GroupSessionHistoryDatesResponse response = sessionService.getGroupHistoryDates(
                groupId, SecurityUtils.extractUserId(authentication), status, before, days, viewerZoneId);
        return ResponseEntity.ok(ApiResponse.success("History dates retrieved successfully", response));
    }

    @Operation(summary = "A group's finished sessions that ended on one date", description = "SESSION-GROUP-12: the group's COMPLETED and/or CANCELLED sessions (repeatable status, required) whose end (the end time, or the start when there is none) falls on date in viewerZoneId, newest end first; the caller's own sort is ignored. date must be before today (today's are in /today). Members only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "status missing or outside COMPLETED, CANCELLED, date not before today, or viewerZoneId missing or invalid"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Caller is not a member of this group (SESSION_GROUP_MEMBER_REQUIRED)")
    })
    @GetMapping("/group/{groupId}/history")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getGroupHistorySessions(
            @PathVariable Long groupId,
            @RequestParam LocalDate date,
            @RequestParam List<SessionStatus> status,
            @RequestParam String viewerZoneId,
            Authentication authentication,
            @PageableDefault(size = 20) Pageable pageable) {
        Page<SessionResponse> response = sessionService.getGroupHistorySessions(
                groupId, SecurityUtils.extractUserId(authentication), date, status, viewerZoneId, pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "List the caller's upcoming sessions", description = "SESSION-27 — replaces GET /api/sessions/mine. Standalone or group-linked sessions where the caller currently has a JOINED or INVITED participant row, status PREPARING/SCHEDULED/ONGOING. Optional date narrows to one calendar day. viewerZoneId (an IANA zone id, only valid alongside date) is the zone that day's boundaries are computed in — falls back to UTC when omitted. Sorted scheduledStart ASC with a PREPARING->SCHEDULED->ONGOING tiebreaker; the caller's own Pageable sort is ignored. SESSION-43: optional sportId narrows to that sport (omitted = all sports); plain equality, not gated on the caller's active sport profiles (these are sessions they already joined/were invited to); an unknown sportId yields an empty page.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "viewerZoneId given without date, or an invalid viewerZoneId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/upcoming")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getUpcomingSessions(
            Authentication authentication,
            @RequestParam(required = false) LocalDate date,
            @RequestParam(required = false) String viewerZoneId,
            @RequestParam(required = false) Long sportId,
            @PageableDefault(size = 20) Pageable pageable) {
        if (date == null && viewerZoneId != null) {
            throw invalidRequest("viewerZoneId is only valid alongside date");
        }
        Page<SessionResponse> response = sessionService.getUpcomingSessions(
                SecurityUtils.extractUserId(authentication), date, viewerZoneId, sportId, pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "List the caller's own pending join requests", description = "SESSION-42 — standalone or group-linked sessions where the caller currently holds a REQUESTED participant row, status PREPARING/SCHEDULED/ONGOING (same status set as /upcoming — a REQUESTED row isn't auto-cleared when a session starts). Sorted scheduledStart ASC with a PREPARING->SCHEDULED->ONGOING tiebreaker; the caller's own Pageable sort is ignored.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/requested")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getRequestedSessions(
            Authentication authentication,
            @PageableDefault(size = 20) Pageable pageable) {
        Page<SessionResponse> response = sessionService.getRequestedSessions(
                SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "List the caller's session history, or its distinct history dates", description = "SESSION-27/34/35 — exactly one of date or dateCount is required. date: paginated CANCELLED/COMPLETED sessions the caller was JOINED to, for that calendar day, scheduledStart DESC. dateCount: the last N distinct history dates (most-recent-first) with per-date counts; before (exclusive, only valid alongside dateCount) pages further back. viewerZoneId (an IANA zone id, valid alongside either date or dateCount) is the zone the day boundary/date bucketing is computed in — falls back to UTC when omitted. SESSION-43: sportId is required and restricts both shapes (the date list and the dateCount counts/hasMore/before cursor) to that sport; plain equality, not gated on the caller's active sport profiles; an unknown sportId yields an empty result.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions, or history dates (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "sportId missing, date/dateCount both given or neither, before without dateCount, dateCount <= 0, or an invalid viewerZoneId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/history")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<?>> getSessionHistory(
            Authentication authentication,
            @RequestParam(required = false) LocalDate date,
            @RequestParam(required = false) Integer dateCount,
            @RequestParam(required = false) LocalDate before,
            @RequestParam(required = false) String viewerZoneId,
            @RequestParam Long sportId,
            @PageableDefault(size = 20) Pageable pageable) {
        if ((date == null) == (dateCount == null)) {
            throw invalidRequest("Exactly one of date or dateCount is required");
        }
        if (dateCount == null && before != null) {
            throw invalidRequest("before is only valid alongside dateCount");
        }
        if (dateCount != null && dateCount <= 0) {
            throw invalidRequest("dateCount must be positive");
        }

        UUID userId = SecurityUtils.extractUserId(authentication);
        if (date != null) {
            Page<SessionResponse> response = sessionService.getSessionHistory(userId, date, viewerZoneId, sportId, pageable);
            return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
        }
        SessionHistoryDatesResponse response =
                sessionService.getSessionHistoryDates(userId, dateCount, before, viewerZoneId, sportId);
        return ResponseEntity.ok(ApiResponse.success("History dates retrieved successfully", response));
    }

    @Operation(summary = "Discover joinable standalone sessions", description = "SESSION-25/37: PREPARING/SCHEDULED (default; an explicit ONGOING is silently stripped, never a 400) standalone sessions gated to sports the caller holds an active profile for, excluding sessions the caller created or currently has joined. date is required; every other param below sportId is optional and AND-combined. date resolves to today's [now(), dayEnd) when it is today or in the past (silently clamped), or the full [dayStart, dayEnd) when it is a future day. startTimeFilter/startTime are independently optional — startTime alone defaults to AFTER_OR_EQUAL, startTimeFilter alone is a no-op. locationId accepts multiple values (repeated param), OR-combined — widened from a single-value exact match on 2026-09-22 for parity with /discover/counts. viewerZoneId (an IANA zone id) is the zone date's day boundary/floor and startTimeFilter/startTime's time-of-day comparison are evaluated in — falls back to UTC when omitted. Sorted scheduledStart ASC, then remaining open slots ASC, then createdAt ASC — the caller's own Pageable sort is ignored. Page size defaults to 10.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "date missing, negative minOpenSlots/maxFeeAmountVnd, a status outside PREPARING/SCHEDULED/ONGOING, or an invalid viewerZoneId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/discover")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> discoverSessions(
            Authentication authentication,
            @RequestParam(required = false) Long sportId,
            @RequestParam(required = false) String title,
            @RequestParam(required = false) List<Long> locationId,
            @RequestParam(required = false) Integer minOpenSlots,
            @RequestParam(required = false) FeeType feeType,
            @RequestParam(required = false) Long maxFeeAmountVnd,
            @RequestParam LocalDate date,
            @RequestParam(required = false) StartTimeFilter startTimeFilter,
            @RequestParam(required = false) LocalTime startTime,
            @RequestParam(required = false) String viewerZoneId,
            @RequestParam(required = false) List<SessionStatus> status,
            @PageableDefault(size = 10) Pageable pageable) {
        if (minOpenSlots != null && minOpenSlots < 0) {
            throw invalidRequest("minOpenSlots must be >= 0");
        }
        if (maxFeeAmountVnd != null && maxFeeAmountVnd < 0) {
            throw invalidRequest("maxFeeAmountVnd must be >= 0");
        }
        if (status != null && !DISCOVERABLE_STATUSES.containsAll(status)) {
            throw invalidRequest("status must be one of PREPARING, SCHEDULED, ONGOING");
        }

        Page<SessionResponse> response = sessionService.discoverSessions(
                SecurityUtils.extractUserId(authentication), sportId, title, locationId, minOpenSlots,
                feeType, maxFeeAmountVnd, date, startTimeFilter, startTime, viewerZoneId, status, pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    /** SESSION-39 — the max number of explicit {@code date} values {@code /discover/counts}
     * accepts in one call; also the size of its default today+7-days window (the default is
     * already the max this endpoint will ever return in one response). */
    private static final int MAX_DISCOVER_COUNT_DATES = 8;

    @Operation(summary = "Per-date counts of discoverable sessions", description = "SESSION-39: shares /discover's entire filter set except date and pagination — sportId, title, feeType, maxFeeAmountVnd, minOpenSlots, startTimeFilter+startTime, status, viewerZoneId all mean the same thing. locationId differs: multiple values accepted (repeated param), OR-combined, unlike /discover's single-value exact match. date accepts up to 8 specific dates (more is a 400); any given date before today is silently dropped. Omitted -> today + next 7 days (8 total). If every given date is in the past, returns an empty counts list. Every date in the effective window/list is present in the response, including ones with zero matching sessions.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Per-date counts (possibly an empty list)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "More than 8 date values, negative minOpenSlots/maxFeeAmountVnd, a status outside PREPARING/SCHEDULED/ONGOING, or an invalid viewerZoneId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/discover/counts")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionDiscoverDateCountsResponse>> getSessionDiscoverDateCounts(
            Authentication authentication,
            @RequestParam(required = false) Long sportId,
            @RequestParam(required = false) String title,
            @RequestParam(required = false) List<Long> locationId,
            @RequestParam(required = false) Integer minOpenSlots,
            @RequestParam(required = false) FeeType feeType,
            @RequestParam(required = false) Long maxFeeAmountVnd,
            @RequestParam(required = false) List<LocalDate> date,
            @RequestParam(required = false) StartTimeFilter startTimeFilter,
            @RequestParam(required = false) LocalTime startTime,
            @RequestParam(required = false) String viewerZoneId,
            @RequestParam(required = false) List<SessionStatus> status) {
        if (minOpenSlots != null && minOpenSlots < 0) {
            throw invalidRequest("minOpenSlots must be >= 0");
        }
        if (maxFeeAmountVnd != null && maxFeeAmountVnd < 0) {
            throw invalidRequest("maxFeeAmountVnd must be >= 0");
        }
        if (status != null && !DISCOVERABLE_STATUSES.containsAll(status)) {
            throw invalidRequest("status must be one of PREPARING, SCHEDULED, ONGOING");
        }
        if (date != null && date.size() > MAX_DISCOVER_COUNT_DATES) {
            throw invalidRequest("date accepts at most " + MAX_DISCOVER_COUNT_DATES + " values");
        }

        SessionDiscoverDateCountsResponse response = sessionService.getSessionDiscoverDateCounts(
                SecurityUtils.extractUserId(authentication), sportId, title, locationId, minOpenSlots,
                feeType, maxFeeAmountVnd, date, startTimeFilter, startTime, viewerZoneId, status);
        return ResponseEntity.ok(ApiResponse.success("Discover date counts retrieved successfully", response));
    }

    @Operation(summary = "List the caller's joined sessions", description = "Standalone or group-linked sessions the caller currently has a JOINED participant row for. Optional status narrows to one (e.g. ONGOING, COMPLETED); omitted returns every status in one page.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Sessions (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/joined")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<SessionResponse>>> getJoinedSessions(
            Authentication authentication,
            @RequestParam(required = false) SessionStatus status,
            Pageable pageable) {
        Page<SessionResponse> response = sessionService.getJoinedSessions(
                SecurityUtils.extractUserId(authentication), status, pageable);
        return ResponseEntity.ok(ApiResponse.success("Sessions retrieved successfully", response));
    }

    @Operation(summary = "Update a session", description = "Standalone → creator only. Group-linked → owner/admin only. Partial update, and only while the session is PREPARING (SESSION-46): every field except sport and group can change; any other status is 409 SESSION_NOT_PREPARING. Slots 0 and an empty feeNote clear. Leaving PREPARING is the explicit POST /schedule.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Session updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, or maleSlots + femaleSlots over the open slots (SESSION_GENDER_SLOTS_EXCEED_OPEN)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "The session is not PREPARING (SESSION_NOT_PREPARING)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the creator (standalone) / not the creator while a member, nor a group owner or admin (SESSION_CREATOR_REQUIRED, SESSION_GROUP_ADMIN_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @PutMapping("/{sessionId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionResponse>> updateSession(
            @PathVariable Long sessionId,
            Authentication authentication,
            @Valid @RequestBody UpdateSessionRequest request) {
        SessionResponse response = sessionService.updateSession(
                sessionId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Session updated successfully", response));
    }

    @Operation(summary = "Schedule a prepared session", description = "SESSION-46 — PREPARING → SCHEDULED. Same gating as update. Needs location, fee and duration.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Session scheduled"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Location, fee or duration missing (SESSION_NOT_READY, errorParams.missing lists them)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the creator / not a group owner or admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "The session is not PREPARING (SESSION_NOT_PREPARING)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @PostMapping("/{sessionId}/schedule")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionResponse>> scheduleSession(
            @PathVariable Long sessionId,
            Authentication authentication) {
        SessionResponse response = sessionService.scheduleSession(
                sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Session scheduled successfully", response));
    }

    @Operation(summary = "Cancel a session", description = "Same gating as update. Soft action — the row is kept with status=CANCELLED. Rejected if already completed or cancelled. A standalone session can be cancelled only while PREPARING or SCHEDULED and only while no user other than the host has JOINED (SESSION-114).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Session cancelled"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the creator / not a group owner or admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already completed or cancelled, or a standalone session that is ONGOING (SESSION_NOT_CANCELLABLE); or a standalone session another user has joined (SESSION_CANCEL_HAS_PARTICIPANTS)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @PostMapping("/{sessionId}/cancel")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionResponse>> cancelSession(
            @PathVariable Long sessionId,
            Authentication authentication,
            @Valid @RequestBody(required = false) CancelSessionRequest request) {
        SessionResponse response = sessionService.cancelSession(
                sessionId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Session cancelled successfully", response));
    }

    @Operation(summary = "Join a session", description = "Group-linked sessions require group membership; standalone is open.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Joined"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a group member (SESSION_GROUP_MEMBER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Session is cancelled (SESSION_CANCELLED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @PostMapping("/{sessionId}/join")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> joinSession(
            @PathVariable Long sessionId,
            Authentication authentication) {
        sessionService.joinSession(sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Joined session successfully", null));
    }

    @Operation(summary = "Share a session with friends", description = "SESSION-66 (CLIENT-SESSION-49): any user shares a public standalone session, in any status, with up to 50 of their friends; SESSION-GROUP-3: a member of the group shares a group session with up to 50 other members of the group instead. A share is not an invitation: no participant row is written, each friend decides for themself whether to ask to join. Anyone who is not a friend, friends already JOINED, REQUESTED or INVITED, deactivated friends and the caller's own id are silently skipped and counted.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Shared; the body says how many friends were notified and how many skipped"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The list is empty, over 50 or holds a null"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "A private session (SESSION_SHARE_NOT_ALLOWED), or a group session by a non-member (SESSION_GROUP_MEMBER_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found (SESSION_NOT_FOUND)")
    })
    @PostMapping("/{sessionId}/shares")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionShareResponse>> shareSession(
            @PathVariable Long sessionId,
            @Valid @RequestBody ShareSessionRequest request,
            Authentication authentication) {
        SessionShareResponse result = sessionService.shareSession(sessionId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.ok(ApiResponse.success("Session shared", result));
    }

    @Operation(summary = "Leave a session", description = "Also doubles as declining an INVITED row or cancelling the caller's own REQUESTED row (SESSION-9) — same endpoint, just a different button label client-side depending on the caller's current status.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Left / declined / cancelled"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The creator of a standalone session cannot leave (SESSION_CREATOR_CANNOT_LEAVE)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not currently a participant (SESSION_NOT_PARTICIPANT)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @DeleteMapping("/{sessionId}/leave")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> leaveSession(
            @PathVariable Long sessionId,
            Authentication authentication) {
        sessionService.leaveSession(sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Left session successfully", null));
    }

    @Operation(summary = "Put a group member in or out of a session", description = "SESSION-104: the owner or an admin of the session's group puts an active member of that group on the session's player list (IN, the member's own join) or takes them off it (OUT, the member's own leave, the 15-minute rule applies). Only a group session in SCHEDULED or PREPARING. No capacity or slot check.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Done"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "action missing"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Caller is not an active owner or admin of the session's group, or the session is standalone (SESSION_GROUP_ADMIN_REQUIRED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found (SESSION_NOT_FOUND)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Status not SCHEDULED/PREPARING (SESSION_PARTICIPANT_EDIT_NOT_ALLOWED); target not an active group member (SESSION_TARGET_NOT_GROUP_MEMBER); IN when already JOINED (SESSION_ALREADY_PARTICIPANT); OUT when not JOINED (SESSION_NOT_PARTICIPANT) or too late (SESSION_LEAVE_TOO_LATE)")
    })
    @PutMapping("/{sessionId}/participants/{userId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> setParticipant(
            @PathVariable Long sessionId,
            @PathVariable UUID userId,
            @Valid @RequestBody SetParticipantRequest request,
            Authentication authentication) {
        sessionService.setParticipant(sessionId, SecurityUtils.extractUserId(authentication), userId, request.getAction());
        return ResponseEntity.ok(ApiResponse.success("Participant updated", null));
    }

    @Operation(summary = "List a session's participants", description = "status omitted defaults to JOINED and stays public. Any other status (e.g. REQUESTED, the approval queue) requires creator/owner-admin gating.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Participants (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Not permitted to view a non-JOINED status"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "The caller may not open this session, e.g. a private one (SESSION_FORBIDDEN, SESSION-69)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found (SESSION_NOT_FOUND)")
    })
    @GetMapping("/{sessionId}/participants")
    public ResponseEntity<ApiResponse<Page<SessionParticipantResponse>>> getSessionParticipants(
            @PathVariable Long sessionId,
            Authentication authentication,
            @RequestParam(required = false) ParticipantStatus status,
            Pageable pageable) {
        Page<SessionParticipantResponse> response = sessionService.getSessionParticipants(
                sessionId, SecurityUtils.extractUserId(authentication), status, pageable);
        return ResponseEntity.ok(ApiResponse.success("Participants retrieved successfully", response));
    }

    @Operation(summary = "Approve a REQUESTED participant", description = "Same gating as cancelSession/updateSession. Rejected if the session is CANCELLED or the user has no REQUESTED row.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Approved"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the creator / not a group owner or admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found, or no pending request for this user (SESSION_JOIN_REQUEST_NOT_FOUND)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Session is cancelled (SESSION_CANCELLED)")
    })
    @PostMapping("/{sessionId}/participants/{userId}/approve")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> approveParticipant(
            @PathVariable Long sessionId,
            @PathVariable UUID userId,
            Authentication authentication) {
        sessionService.approveParticipant(sessionId, SecurityUtils.extractUserId(authentication), userId);
        return ResponseEntity.ok(ApiResponse.success("Participant approved successfully", null));
    }

    @Operation(summary = "Reject a REQUESTED participant", description = "Same gating/exceptions as approve. Optional reason persisted on the participant row.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Rejected"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the creator / not a group owner or admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found, or no pending request for this user (SESSION_JOIN_REQUEST_NOT_FOUND)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Session is cancelled (SESSION_CANCELLED)")
    })
    @PostMapping("/{sessionId}/participants/{userId}/reject")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> rejectParticipant(
            @PathVariable Long sessionId,
            @PathVariable UUID userId,
            Authentication authentication,
            @Valid @RequestBody(required = false) RejectParticipantRequest request) {
        sessionService.rejectParticipant(sessionId, SecurityUtils.extractUserId(authentication), userId, request);
        return ResponseEntity.ok(ApiResponse.success("Participant rejected successfully", null));
    }

    @Operation(summary = "List a session's comments", description = "SESSION-10/A17 — participant (JOINED/REQUESTED/INVITED) or, for a group-linked session, a group member. The underlying post is invisible via /api/posts/** — this is the only way to read a session's comment thread.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Comments (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @GetMapping("/{sessionId}/comments")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<CommentResponse>>> getSessionComments(
            @PathVariable Long sessionId,
            Authentication authentication,
            Pageable pageable) {
        Page<CommentResponse> response = sessionService.getSessionComments(
                sessionId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success("Comments retrieved successfully", response));
    }

    @Operation(summary = "Search the people who can see a session's thread", description = "SESSION-GL-64 — for tagging in comments. Participants (JOINED/REQUESTED/INVITED) and, for a group session, the group's members; same gating as getSessionComments. q matches the start of a first or last name word (accent- and case-insensitive); size defaults to 5, at most 20.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "People (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @GetMapping("/{sessionId}/thread-people")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<ThreadPersonResponse>>> searchThreadPeople(
            @PathVariable Long sessionId,
            @RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "size", required = false) Integer size,
            Authentication authentication) {
        List<ThreadPersonResponse> response = sessionService.searchThreadPeople(
                sessionId, SecurityUtils.extractUserId(authentication), query, size);
        return ResponseEntity.ok(ApiResponse.success("People retrieved successfully", response));
    }

    @Operation(summary = "Comment on a session", description = "Same gating as getSessionComments.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Comment created"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @PostMapping("/{sessionId}/comments")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<CommentResponse>> createSessionComment(
            @PathVariable Long sessionId,
            Authentication authentication,
            @Valid @RequestBody CreateCommentRequest request) {
        CommentResponse response = sessionService.createSessionComment(
                sessionId, SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Comment created successfully", response));
    }

    @Operation(summary = "Like a session comment", description = "Same gating as getSessionComments.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Liked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session or comment not found")
    })
    @PostMapping("/{sessionId}/comments/{commentId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> likeSessionComment(
            @PathVariable Long sessionId,
            @PathVariable Long commentId,
            Authentication authentication) {
        sessionService.likeSessionComment(sessionId, commentId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Comment liked successfully", null));
    }

    @Operation(summary = "Unlike a session comment", description = "Same gating as getSessionComments.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Unliked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session or comment not found")
    })
    @DeleteMapping("/{sessionId}/comments/{commentId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> unlikeSessionComment(
            @PathVariable Long sessionId,
            @PathVariable Long commentId,
            Authentication authentication) {
        sessionService.unlikeSessionComment(sessionId, commentId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Comment unliked successfully", null));
    }

    @Operation(summary = "Like a session", description = "Likes the session's own SESSION_POST anchor — same gating as getSessionComments (participant, or group member for a group-linked session). The underlying post is invisible via /api/posts/{postId}/like — this is the only way to like a session.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Liked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already liked (POST_ALREADY_LIKED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @PostMapping("/{sessionId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> likeSession(
            @PathVariable Long sessionId,
            Authentication authentication) {
        sessionService.likeSession(sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Session liked successfully", null));
    }

    @Operation(summary = "Unlike a session", description = "Same gating as likeSession.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Unliked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not currently liked (POST_NOT_LIKED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a participant or group member"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Session not found")
    })
    @DeleteMapping("/{sessionId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> unlikeSession(
            @PathVariable Long sessionId,
            Authentication authentication) {
        sessionService.unlikeSession(sessionId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Session unliked successfully", null));
    }
}
