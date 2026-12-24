import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import { sessionReminderKeys } from './queryKeys';
import type { SessionReminder } from './types';

/** The most reminders a player can hold (SESSION-110 `SESSION_REMINDER_LIMIT_REACHED`). */
export const MAX_SESSION_REMINDERS = 10;

/**
 * Wraps `GET /api/session-reminders` (SESSION-110): the caller's own active reminders, oldest first. The list is capped at
 * {@link MAX_SESSION_REMINDERS} server-side, so it is never paged. `enabled` keeps it unfetched until the dialog opens.
 */
export function useSessionReminders(enabled: boolean) {
  return useQuery({
    queryKey: sessionReminderKeys.list(),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<SessionReminder[]>>('/session-reminders');
      return response.data.data;
    },
    enabled,
  });
}
