import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import { sessionReminderKeys } from './queryKeys';
import type { CreateSessionReminderPayload, SessionReminder } from './types';

/**
 * Wraps `POST /api/session-reminders` (SESSION-110). The form shows the coded failure itself (`SESSION_REMINDER_*`,
 * `errors:codes`), so the global toast stays off (`errorDisplay: 'inline'`). A success refreshes the list.
 */
export function useCreateSessionReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (payload: CreateSessionReminderPayload) => {
      const response = await apiClient.post<ApiResponse<SessionReminder>>(
        '/session-reminders',
        payload,
      );
      return response.data.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionReminderKeys.list() }),
  });
}
