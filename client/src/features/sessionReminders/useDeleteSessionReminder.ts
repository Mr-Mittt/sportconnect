import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { sessionReminderKeys } from './queryKeys';

/**
 * Wraps `DELETE /api/session-reminders/{id}` (SESSION-110). A reminder that is already gone answers
 * `SESSION_REMINDER_NOT_FOUND`; the list is refetched on success and on failure so the row leaves either way, and the global
 * toast reports a failure with the coded copy.
 */
export function useDeleteSessionReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (reminderId: number) => {
      await apiClient.delete(`/session-reminders/${reminderId}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: sessionReminderKeys.list() }),
  });
}
