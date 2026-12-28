package com.sportconnect.notification.controller;

import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.notification.api.service.PushSubscriptionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** NTF-10: the browser's web push subscription (see {@link PushSubscriptionService}). Every call needs a signed-in user. */
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
@Tag(name = "Web push", description = "A browser's push subscription: the VAPID public key, register, remove.")
public class PushSubscriptionController {

    private final PushSubscriptionService pushSubscriptionService;

    /** The shape of {@code PushSubscription.toJSON()}: the endpoint and its two keys (base64url), plus the UI language. */
    public record PushSubscriptionRequest(
            @NotBlank @Size(max = 1000) String endpoint,
            @NotNull @Valid Keys keys,
            @Size(max = 10) String locale) {

        public record Keys(
                @NotBlank @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9_\\-+/]+={0,2}$") String p256dh,
                @NotBlank @Size(max = 255) @Pattern(regexp = "^[A-Za-z0-9_\\-+/]+={0,2}$") String auth) {
        }
    }

    @Operation(summary = "The VAPID public key a browser subscribes with",
            description = "503 PUSH_NOT_CONFIGURED when web push is not set up on this server.")
    @GetMapping("/push/public-key")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Map<String, String>>> getPublicKey() {
        return ResponseEntity.ok(ApiResponse.success("Public key retrieved successfully",
                Map.of("publicKey", pushSubscriptionService.getPublicKey())));
    }

    @Operation(summary = "Register or refresh the caller's browser push subscription",
            description = "Idempotent by endpoint. 400 PUSH_ENDPOINT_NOT_ALLOWED for a host that is not a known push service; "
                    + "503 PUSH_NOT_CONFIGURED when web push is off.")
    @PutMapping("/push-subscriptions")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> register(
            @AuthenticationPrincipal String userIdStr, @Valid @RequestBody PushSubscriptionRequest request) {
        pushSubscriptionService.register(UUID.fromString(userIdStr), request.endpoint(),
                request.keys().p256dh(), request.keys().auth(), request.locale());
        return ResponseEntity.ok(ApiResponse.success("Push subscription saved", null));
    }

    @Operation(summary = "Remove the caller's push subscription for an endpoint",
            description = "Idempotent: an unknown endpoint, or another user's, changes nothing.")
    @DeleteMapping("/push-subscriptions")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> unregister(
            @AuthenticationPrincipal String userIdStr, @RequestParam("endpoint") String endpoint) {
        pushSubscriptionService.unregister(UUID.fromString(userIdStr), endpoint);
        return ResponseEntity.ok(ApiResponse.success("Push subscription removed", null));
    }
}
