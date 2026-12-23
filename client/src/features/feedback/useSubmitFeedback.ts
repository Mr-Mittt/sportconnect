import { useMutation } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getErrorMessage } from '@/shared/lib/apiError';
import type { FeedbackCreated, SubmitFeedbackPayload } from './types';

async function submitFeedback(payload: SubmitFeedbackPayload): Promise<FeedbackCreated> {
  const response = await apiClient.post('/feedback', payload);
  return response.data.data as FeedbackCreated;
}

/**
 * Wraps `POST /api/feedback` (FEEDBACK-1). The message is trimmed here too, so the server never sees the padding the
 * counter already ignored. A failure stays in the dialog (`errorDisplay: 'inline'`): `errorMessage` is the localized line
 * from `errors:codes` (`FEEDBACK_MESSAGE_REQUIRED`, `FEEDBACK_MESSAGE_TOO_LONG`, `FEEDBACK_RATE_LIMITED` with the wait in
 * seconds), and the typed text is not touched. `isSuccess` flips the dialog to its thank-you state; `reset` clears both.
 */
export function useSubmitFeedback(): {
  submit: (payload: SubmitFeedbackPayload) => void;
  isPending: boolean;
  isSuccess: boolean;
  errorMessage: string | null;
  reset: () => void;
} {
  const mutation = useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: (payload: SubmitFeedbackPayload) =>
      submitFeedback({ ...payload, message: payload.message.trim() }),
  });
  return {
    submit: mutation.mutate,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    errorMessage: mutation.error ? getErrorMessage(mutation.error) : null,
    reset: mutation.reset,
  };
}
