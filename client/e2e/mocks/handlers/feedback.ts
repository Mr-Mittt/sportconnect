import { http, HttpResponse, type HttpHandler } from 'msw';
import { apiError } from './auth.ts';

/** The message that makes the stand-in answer the rate limit (`429 FEEDBACK_RATE_LIMITED`, wait 600 s). */
export const mockRateLimitedFeedback = 'please rate limit me';

/**
 * CLIENT-FEEDBACK-1: stands in for FEEDBACK-1's `POST /api/feedback`. Same checks as the server: a blank message is
 * `400 FEEDBACK_MESSAGE_REQUIRED`, over 2000 characters `400 FEEDBACK_MESSAGE_TOO_LONG`, and the one trigger message
 * answers the rate limit (the real limit counts rows per user, which a stateless stand-in does not track).
 */
export const feedbackHandlers: HttpHandler[] = [
  http.post('/api/feedback', async ({ request }) => {
    const body = (await request.json()) as { message?: string; pagePath?: string };
    const message = (body.message ?? '').trim();
    if (message.length === 0) {
      return HttpResponse.json(
        apiError('Feedback message is required', 'FEEDBACK_MESSAGE_REQUIRED'),
        { status: 400 },
      );
    }
    if (message.length > 2000) {
      return HttpResponse.json(
        apiError('Feedback message is too long', 'FEEDBACK_MESSAGE_TOO_LONG', { max: 2000 }),
        {
          status: 400,
        },
      );
    }
    if (message === mockRateLimitedFeedback) {
      return HttpResponse.json(
        apiError('Too much feedback', 'FEEDBACK_RATE_LIMITED', { seconds: 600 }),
        { status: 429 },
      );
    }
    return HttpResponse.json(
      {
        success: true,
        message: 'Feedback sent',
        data: { id: crypto.randomUUID() },
        timestamp: new Date().toISOString(),
      },
      { status: 201 },
    );
  }),
];
