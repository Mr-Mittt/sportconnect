import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { sessionKeys } from '../queryKeys';
import type { RankingRequestBody, SessionRecord } from '../resultTypes';
import type { ApiResponse } from '@/shared/types/api';

/** Replaces one record in the cached list with the server's fresh copy. */
function useReplaceRecord() {
  const queryClient = useQueryClient();
  return (sessionId: number, record: SessionRecord) => {
    queryClient.setQueryData<SessionRecord[]>(sessionKeys.records(sessionId), (list) =>
      list === undefined ? list : list.map((item) => (item.id === record.id ? record : item)),
    );
  };
}

/**
 * CLIENT-SESSION-54 (SESSION-88): `POST /sessions/{id}/records/{recordId}/ranking-request`. A named player proposes a NORMAL game
 * as a ranked one, sending the game as the confirmation dialog shows it (players read-only, the score editable): the server
 * saves it and returns the record as PROPOSED. A refusal (`SESSION_RECORD_RANKING_*`) is shown inside the dialog.
 */
export function useRequestRanking() {
  const replace = useReplaceRecord();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ sessionId, recordId, body }: { sessionId: number; recordId: number; body: RankingRequestBody }) => {
      const response = await apiClient.post<ApiResponse<SessionRecord>>(
        `/sessions/${sessionId}/records/${recordId}/ranking-request`,
        body,
      );
      return response.data.data;
    },
    onSuccess: (record, { sessionId }) => replace(sessionId, record),
  });
}

/**
 * CLIENT-SESSION-54 (SESSION-72, SESSION-88): `POST /sessions/{id}/records/{recordId}/verify`. A named player confirms a
 * PREPARED or PROPOSED game (no valid score needed); the last confirmation makes it VERIFIED. Returns the fresh record.
 */
export function useVerifyRecord() {
  const replace = useReplaceRecord();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ sessionId, recordId }: { sessionId: number; recordId: number }) => {
      const response = await apiClient.post<ApiResponse<SessionRecord>>(`/sessions/${sessionId}/records/${recordId}/verify`);
      return response.data.data;
    },
    onSuccess: (record, { sessionId }) => replace(sessionId, record),
  });
}
