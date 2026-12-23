package com.sportconnect.feedback.api.dto;

/**
 * One feedback message. The length rules are the service's (coded errors), so a missing message is the same coded error as an empty one.
 *
 * @param message  the free text; trimmed, then 1 to 2000 characters
 * @param pagePath the client route the user was on; stored as text only, truncated to 200, never used as a link
 */
public record SubmitFeedbackRequest(String message, String pagePath) {
}
