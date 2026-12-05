import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { sessionKeys } from '../queryKeys';
import type { SessionRecordPlayer } from '../resultTypes';
import type { ApiResponse } from '@/shared/types/api';

/**
 * CLIENT-SESSION-75 (SESSION-94): who the session's games can name, `GET /sessions/{id}/records/players`: the joined players in
 * join order and, in a group session, the group's other members. Under `sessionKeys.all`, so a join, leave, approval or
 * rejection refetches it. Same gate as the records (a 403 hides the Result section).
 */
export function useSessionRecordPlayers(sessionId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: sessionKeys.recordPlayers(sessionId ?? -1),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<SessionRecordPlayer[]>>(`/sessions/${sessionId}/records/players`)).data.data,
    enabled: enabled && sessionId !== undefined,
    retry: false,
  });
}
