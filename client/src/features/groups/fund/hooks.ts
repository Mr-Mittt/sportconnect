import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PageResponse } from '@/features/feed/types';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import { fundKeys } from './queryKeys';
import type {
  ChangeFundTreasurerPayload,
  CreateAmountPayload,
  CreateExpensePayload,
  CreateInflowsPayload,
  FundHistoryEntry,
  FundTask,
  FundTaskSide,
  FundTaskStatus,
  GroupFundState,
  UpdateFundPaymentInfoPayload,
  UpdateGroupFundPayload,
  UpdateTaskPayload,
} from './types';

/**
 * CLIENT-GROUP-FUND-1: `GET /api/groups/{groupId}/fund` (any member). The Groups page reads it for the selected group even while the Fund
 * tab is closed, because the state decides whether the tab shows at all (`isFundTabVisible`).
 */
export function useGroupFund(groupId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: fundKeys.state(groupId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund`);
      return response.data.data;
    },
    enabled: enabled && groupId !== undefined,
  });
}

interface UpdateFundVariables {
  groupId: number;
  payload: UpdateGroupFundPayload;
}

/** `PUT /api/groups/{groupId}/fund` (owner or admin). The answer is the new state, so it goes straight into the cache. */
export function useUpdateGroupFund() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ groupId, payload }: UpdateFundVariables) => {
      const response = await apiClient.put<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund`, payload);
      return response.data.data;
    },
    onSuccess: (state, { groupId }) => {
      queryClient.setQueryData(fundKeys.state(groupId), state);
    },
  });
}

/** CLIENT-GROUP-FUND-6 (B37): every payment-details write answers the new fund state, which goes straight into the cache. */
function useFundPaymentMutation<V>(groupId: number, send: (variables: V) => Promise<GroupFundState>) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: send,
    onSuccess: (state) => {
      queryClient.setQueryData(fundKeys.state(groupId), state);
    },
  });
}

/** `PUT /fund/payment-info` (the Treasurer only): the bank name, account number, holder and note. */
export function useSetFundPaymentInfo(groupId: number) {
  return useFundPaymentMutation(groupId, async (payload: UpdateFundPaymentInfoPayload) => {
    const response = await apiClient.put<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund/payment-info`, payload);
    return response.data.data;
  });
}

/** `PUT /fund/payment-info/qr` (the Treasurer only): attaches a confirmed `GROUP_FUND_QR` picture; the previous one is released by the server. */
export function useSetFundPaymentQr(groupId: number) {
  return useFundPaymentMutation(groupId, async (mediaId: string) => {
    const response = await apiClient.put<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund/payment-info/qr`, { mediaId });
    return response.data.data;
  });
}

/** `DELETE /fund/payment-info/qr` (the Treasurer only). */
export function useRemoveFundPaymentQr(groupId: number) {
  return useFundPaymentMutation<void>(groupId, async () => {
    const response = await apiClient.delete<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund/payment-info/qr`);
    return response.data.data;
  });
}

interface ChangeTreasurerVariables {
  groupId: number;
  payload: ChangeFundTreasurerPayload;
}

/** `PUT /api/groups/{groupId}/fund/treasurer` (owner or admin): the open tasks move to the new Treasurer on the server; the answer is the new state. */
export function useChangeFundTreasurer() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ groupId, payload }: ChangeTreasurerVariables) => {
      const response = await apiClient.put<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund/treasurer`, payload);
      return response.data.data;
    },
    onSuccess: (state, { groupId }) => {
      queryClient.setQueryData(fundKeys.state(groupId), state);
    },
  });
}

// ---- CLIENT-GROUP-FUND-2: tasks, history and the actions on them -------------------------------------------------------

const TASKS_PAGE_SIZE = 20;
const HISTORY_PAGE_SIZE = 20;

/** `GET /fund/tasks?as=&status=`: the caller's own tasks on one side (assignee = "your tasks", author = "your requests"), newest first, paged. */
export function useFundTasks(groupId: number | undefined, side: FundTaskSide, statuses: readonly FundTaskStatus[], enabled: boolean) {
  const statusKey = [...statuses].sort().join(',');
  return useInfiniteQuery({
    queryKey: fundKeys.taskList(groupId ?? -1, side, statusKey),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<PageResponse<FundTask>>>(`/groups/${groupId}/fund/tasks`, {
        params: { as: side, status: statusKey, page: pageParam, size: TASKS_PAGE_SIZE },
      });
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.number + 1),
    enabled: enabled && groupId !== undefined && statuses.length > 0,
  });
}

/** `GET /fund/history`: the entries that moved money, newest first, paged ("Load more"). Read only while the history dialog is open. */
export function useFundHistory(groupId: number | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: fundKeys.history(groupId ?? -1),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<PageResponse<FundHistoryEntry>>>(`/groups/${groupId}/fund/history`, {
        params: { page: pageParam, size: HISTORY_PAGE_SIZE },
      });
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.number + 1),
    enabled: enabled && groupId !== undefined,
  });
}

/**
 * After any write: the task lists, the history and the balance (the state) are all stale, because a verify moves the money and a step changes what
 * the other lists show.
 */
function useRefreshFund(groupId: number) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: fundKeys.tasks(groupId) }),
      queryClient.invalidateQueries({ queryKey: fundKeys.history(groupId) }),
      queryClient.invalidateQueries({ queryKey: fundKeys.state(groupId) }),
    ]);
}

export type FundCreate =
  | { type: 'inflows'; payload: CreateInflowsPayload }
  | { type: 'outflow'; payload: CreateAmountPayload }
  | { type: 'contribution'; payload: CreateAmountPayload }
  | { type: 'expense'; payload: CreateExpensePayload };

const CREATE_PATH = { inflows: 'inflows', outflow: 'outflows', contribution: 'contributions', expense: 'expenses' } as const;

/** The four creations behind the Fund tab's buttons; the error stays in the dialog (`errorDisplay: 'inline'`). */
export function useCreateFundTask(groupId: number) {
  const refresh = useRefreshFund(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (create: FundCreate) => {
      const response = await apiClient.post<ApiResponse<unknown>>(`/groups/${groupId}/fund/${CREATE_PATH[create.type]}`, create.payload);
      return response.data.data;
    },
    onSuccess: () => refresh(),
  });
}

export type FundTaskStep = 'done' | 'decline' | 'verify' | 'reject' | 'cancel' | 'remind';

/** One step on one task (`POST /fund/tasks/{id}/{step}`); `comment` is the optional reason the other party reads. */
export function useFundTaskStep(groupId: number) {
  const refresh = useRefreshFund(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ taskId, step, comment }: { taskId: number; step: FundTaskStep; comment?: string }) => {
      const body = step === 'remind' ? undefined : { comment: comment ?? null };
      const response = await apiClient.post<ApiResponse<FundTask>>(`/groups/${groupId}/fund/tasks/${taskId}/${step}`, body);
      return response.data.data;
    },
    // A lost race (409) also means the lists are stale: reload them so the row shows what really happened.
    onSettled: () => refresh(),
  });
}

/** `PUT /fund/tasks/{id}`: the author's edit of the amount and message (allowed only before the other person answered). */
export function useUpdateFundTask(groupId: number) {
  const refresh = useRefreshFund(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ taskId, payload }: { taskId: number; payload: UpdateTaskPayload }) => {
      const response = await apiClient.put<ApiResponse<FundTask>>(`/groups/${groupId}/fund/tasks/${taskId}`, payload);
      return response.data.data;
    },
    onSettled: () => refresh(),
  });
}
