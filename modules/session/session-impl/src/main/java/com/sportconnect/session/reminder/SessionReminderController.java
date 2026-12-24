package com.sportconnect.session.reminder;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.session.api.dto.CreateSessionReminderRequest;
import com.sportconnect.session.api.dto.SessionReminderResponse;
import com.sportconnect.session.api.service.SessionReminderService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** SESSION-110 — the caller's own session reminders. Every method is the caller's own data; no other player's is reachable. */
@RestController
@RequestMapping("/api/session-reminders")
@RequiredArgsConstructor
@Tag(name = "Session reminders", description = "A player's reminders for a future session (a sport, a place, a date and a time rule).")
public class SessionReminderController {

    private final SessionReminderService reminderService;

    @Operation(summary = "Create a session reminder",
            description = "At most 10 active reminders (409 SESSION_REMINDER_LIMIT_REACHED). 400 with SESSION_REMINDER_TIME_INVALID, "
                    + "SESSION_REMINDER_DATE_PAST, SESSION_REMINDER_NO_SPORT_PROFILE, SESSION_REMINDER_NO_REGION or "
                    + "SESSION_LOCATION_SPORT_MISMATCH.")
    @PostMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<SessionReminderResponse>> create(
            Authentication authentication, @Valid @RequestBody CreateSessionReminderRequest request) {
        SessionReminderResponse response = reminderService.create(SecurityUtils.extractUserId(authentication), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success("Reminder created successfully", response));
    }

    @Operation(summary = "List my active session reminders", description = "Date today or later (app zone), soonest first.")
    @GetMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<SessionReminderResponse>>> list(Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Reminders retrieved successfully",
                reminderService.list(SecurityUtils.extractUserId(authentication))));
    }

    @Operation(summary = "Delete one of my session reminders", description = "Another player's id is a 404 SESSION_REMINDER_NOT_FOUND.")
    @DeleteMapping("/{reminderId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> delete(Authentication authentication, @PathVariable Long reminderId) {
        reminderService.delete(SecurityUtils.extractUserId(authentication), reminderId);
        return ResponseEntity.ok(ApiResponse.success("Reminder deleted successfully", null));
    }
}
