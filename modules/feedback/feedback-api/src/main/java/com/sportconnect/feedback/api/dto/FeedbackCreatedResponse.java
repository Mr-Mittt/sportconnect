package com.sportconnect.feedback.api.dto;

import java.util.UUID;

/** The answer to a submit: the id of the stored feedback. */
public record FeedbackCreatedResponse(UUID id) {
}
