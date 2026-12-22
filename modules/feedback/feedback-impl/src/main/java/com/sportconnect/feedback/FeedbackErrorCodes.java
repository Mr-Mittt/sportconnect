package com.sportconnect.feedback;

/** The registered error codes of the feedback module ({@code documentation/md/ERROR_CODES.md}); the client owns the en/vi copy. */
public final class FeedbackErrorCodes {

    public static final String MESSAGE_REQUIRED = "FEEDBACK_MESSAGE_REQUIRED";
    public static final String MESSAGE_TOO_LONG = "FEEDBACK_MESSAGE_TOO_LONG";
    /** Five messages inside a rolling hour; {@code errorParams.seconds} is the wait until one frees. */
    public static final String RATE_LIMITED = "FEEDBACK_RATE_LIMITED";

    private FeedbackErrorCodes() {
    }
}
