package com.sportconnect.feedback.repository;

import java.time.Instant;
import java.util.UUID;

/** The columns the admin list uses; a reader selects only what it shows. */
public record FeedbackListRow(UUID id, UUID userId, String message, String pagePath, Instant createdAt) {
}
