package com.sportconnect.feedback.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.common.exception.UnauthorizedException;
import com.sportconnect.feedback.api.dto.FeedbackAdminResponse;
import com.sportconnect.feedback.api.dto.FeedbackCreatedResponse;
import com.sportconnect.feedback.api.dto.SubmitFeedbackRequest;
import com.sportconnect.feedback.api.service.FeedbackService;
import com.sportconnect.user.api.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Feedback (FEEDBACK-1). Authenticated by the default rule of {@code SecurityConfig}; both endpoints also refuse a deactivated or
 * unprovisioned caller explicitly through {@link UserService#getAccessState}, and the list needs the ADMIN role.
 */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
@Tag(name = "Feedback", description = "Send feedback; admins read it.")
public class FeedbackController {

    private final FeedbackService feedbackService;
    private final UserService userService;

    @Operation(summary = "Send feedback", description = "At most 5 per user per rolling hour (429 FEEDBACK_RATE_LIMITED).")
    @PostMapping("/feedback")
    public ResponseEntity<ApiResponse<FeedbackCreatedResponse>> submit(@Valid @RequestBody SubmitFeedbackRequest request,
                                                                        Authentication authentication) {
        UUID userId = requireActiveCaller(authentication);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Feedback sent", feedbackService.submit(userId, request)));
    }

    @Operation(summary = "List all feedback (admin)", description = "Newest first; size 20 by default, at most 50.")
    @GetMapping("/admin/feedback")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<FeedbackAdminResponse>>> list(@RequestParam(defaultValue = "0") int page,
                                                                          @RequestParam(required = false) Integer size,
                                                                          Authentication authentication) {
        requireActiveCaller(authentication);
        return ResponseEntity.ok(ApiResponse.success("Feedback retrieved", feedbackService.listForAdmin(page, size)));
    }

    private UUID requireActiveCaller(Authentication authentication) {
        UUID userId = SecurityUtils.extractUserId(authentication);
        boolean active = userId != null && userService.getAccessState(userId).map(state -> state.isActive()).orElse(false);
        if (!active) {
            throw new UnauthorizedException("Account is deactivated");
        }
        return userId;
    }
}
