package com.sportconnect.feedback.api.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * One row of the admin list. {@code senderName} and {@code avatarUrl} come from the user summary (a deactivated sender keeps the
 * real name); both are null only when the sender's row is gone.
 */
public record FeedbackAdminResponse(
        UUID id,
        UUID userId,
        String senderName,
        String avatarUrl,
        String message,
        String pagePath,
        Instant createdAt) {
}
