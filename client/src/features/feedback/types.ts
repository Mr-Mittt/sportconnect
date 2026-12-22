/** Mirrors the server's `SubmitFeedbackRequest` (FEEDBACK-1). */
export interface SubmitFeedbackPayload {
  message: string;
  /** The route the user was on (`location.pathname`); the server stores it as text and cuts it at 200 characters. */
  pagePath: string;
}

/** Mirrors the server's `FeedbackCreatedResponse` (`201`). */
export interface FeedbackCreated {
  id: string;
}

/** The server's message limit (`FeedbackServiceImpl.MAX_MESSAGE`), counted after trimming. */
export const FEEDBACK_MAX_LENGTH = 2000;
