import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { sessionKeys } from '../queryKeys';
import type { SessionRecord } from '../resultTypes';
import type { ApiResponse } from '@/shared/types/api';

/**
 * CLIENT-GL-38, reshaped by CLIENT-SESSION-54 (SESSION-88): the session's records. The server has two lists, `GET
 * /sessions/{id}/records/ranked` (PREPARED, PROPOSED, VERIFIED) and `/records/normal`; both are fetched together and
 * merged here, oldest (lowest id) first, so every consumer keeps one list and one cache key (a change set's response,
 * which still returns every record, replaces it). A 403 (`SESSION_RECORD_NOT_ALLOWED`) is surfaced as `isError`; the
 * Result section hides itself then, the same way the Discussion section does for its own 403.
 */
export function useSessionRecords(sessionId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: sessionKeys.records(sessionId ?? -1),
    queryFn: async () => {
      const [ranked, normal] = await Promise.all([
        apiClient.get<ApiResponse<SessionRecord[]>>(`/sessions/${sessionId}/records/ranked`),
        apiClient.get<ApiResponse<SessionRecord[]>>(`/sessions/${sessionId}/records/normal`),
      ]);
      return [...ranked.data.data, ...normal.data.data].sort((a, b) => a.id - b.id);
    },
    enabled: enabled && sessionId !== undefined,
    // A 403 is final: don't retry it before the section can hide itself.
    retry: false,
  });
}
