package com.sportconnect.feedback.api.service;

import com.sportconnect.feedback.api.dto.FeedbackAdminResponse;
import com.sportconnect.feedback.api.dto.FeedbackCreatedResponse;
import com.sportconnect.feedback.api.dto.SubmitFeedbackRequest;
import java.util.UUID;
import org.springframework.data.domain.Page;

/** The feedback module's contract (FEEDBACK-1). */
public interface FeedbackService {

    /**
     * Stores one feedback message of an active user.
     *
     * <p>Flow: refuse a deactivated or unprovisioned caller (401), trim the message and refuse an empty one
     * ({@code FEEDBACK_MESSAGE_REQUIRED}, 400) or one over 2000 characters ({@code FEEDBACK_MESSAGE_TOO_LONG}, 400), truncate the
     * page path to 200, refuse a sixth message inside a rolling hour ({@code FEEDBACK_RATE_LIMITED}, 429, with the seconds until
     * the oldest of the five frees), then save. Two simultaneous submits can both pass the count (accepted: one extra row).
     */
    FeedbackCreatedResponse submit(UUID userId, SubmitFeedbackRequest request);

    /**
     * One page of all feedback, newest first (ties by id), for an admin. Size defaults to 20 and is capped at 50. Sender names come
     * from one batch lookup per page, deactivated senders included. The caller's ADMIN role is checked by the controller.
     */
    Page<FeedbackAdminResponse> listForAdmin(int page, Integer size);
}
