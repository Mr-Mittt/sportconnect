package com.sportconnect.media.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.common.exception.UnauthorizedException;
import com.sportconnect.media.api.dto.MediaResponse;
import com.sportconnect.media.api.dto.UploadUrlRequest;
import com.sportconnect.media.api.dto.UploadUrlResponse;
import com.sportconnect.media.service.MediaUploadService;
import com.sportconnect.user.api.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Upload and confirm (MEDIA-1). Authenticated by the default rule of {@code SecurityConfig} (nothing here is public).
 *
 * <p>Both endpoints refuse a deactivated or unprovisioned caller explicitly, through {@link UserService#getAccessState} (the same
 * cached lookup the request filter uses), instead of relying on the filter alone. The service has no {@code UserService}
 * dependency, so there is no bean cycle with {@code UserServiceImpl} calling {@code MediaService}.
 */
@RestController
@RequestMapping("/api/media")
@RequiredArgsConstructor
@Tag(name = "Media", description = "Upload a picture: ask for an upload URL, PUT the file to it, then confirm.")
public class MediaController {

    private final MediaUploadService uploads;
    private final UserService userService;

    @Operation(summary = "Ask for an upload URL",
            description = "Returns a presigned PUT for one picture (JPEG, PNG or WebP, 5 MB at most). The caller's oldest unused uploads "
                    + "are dropped when they already hold the limit.")
    @PostMapping("/upload-url")
    public ResponseEntity<ApiResponse<UploadUrlResponse>> uploadUrl(@Valid @RequestBody UploadUrlRequest request,
                                                                     Authentication authentication) {
        UUID userId = requireActiveCaller(authentication);
        return ResponseEntity.ok(ApiResponse.success("Upload URL created", uploads.createUploadUrl(userId, request)));
    }

    @Operation(summary = "Confirm an upload",
            description = "Checks the uploaded file, re-encodes it to WebP and writes its variants. The same answer when repeated.")
    @PostMapping("/{mediaId}/confirm")
    public ResponseEntity<ApiResponse<MediaResponse>> confirm(@PathVariable UUID mediaId, Authentication authentication) {
        UUID userId = requireActiveCaller(authentication);
        return ResponseEntity.ok(ApiResponse.success("Picture confirmed", uploads.confirm(userId, mediaId)));
    }

    @Operation(summary = "Release an upload",
            description = "Drops one of the caller's own uploads that no post or profile uses yet (a picture removed before posting). "
                    + "An upload that is attached, or already released, is left as it is; the same answer when repeated.")
    @DeleteMapping("/{mediaId}")
    public ResponseEntity<ApiResponse<Void>> discard(@PathVariable UUID mediaId, Authentication authentication) {
        UUID userId = requireActiveCaller(authentication);
        uploads.discard(userId, mediaId);
        return ResponseEntity.ok(ApiResponse.success("Upload released", null));
    }

    private UUID requireActiveCaller(Authentication authentication) {
        UUID userId = SecurityUtils.extractUserId(authentication);
        boolean active = userService.getAccessState(userId).map(state -> state.isActive()).orElse(false);
        if (!active) {
            throw new UnauthorizedException("Account is deactivated");
        }
        return userId;
    }
}
