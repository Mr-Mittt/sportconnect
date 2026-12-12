import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import {
  useChangeFundTreasurer,
  useCreateFundTask,
  useFundHistory,
  useFundTasks,
  useFundTaskStep,
  useGroupFund,
  useUpdateFundTask,
  useUpdateGroupFund,
} from './hooks';
import { fundKeys } from './queryKeys';
import type { GroupFundState } from './types';

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

function fund(overrides: Partial<GroupFundState> = {}): GroupFundState {
  return {
    setUp: true,
    enabled: true,
    treasurerId: 't1',
    treasurerName: 'Tina',
    currency: 'VND',
    openingBalance: 0,
    balance: 5000,
    ownerOrAdmin: true,
    treasurer: false,
    ...overrides,
  };
}

function setup<T>(useHook: () => T) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, ...renderHook(useHook, { wrapper }) };
}

describe('group fund hooks (CLIENT-GROUP-FUND-1)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('useGroupFund reads GET /groups/{id}/fund', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(fund()));
    const { result } = setup(() => useGroupFund(7, true));

    await waitFor(() => expect(result.current.data?.balance).toBe(5000));
    expect(getSpy).toHaveBeenCalledWith('/groups/7/fund');
  });

  it('useGroupFund does not fetch while disabled or with no group', () => {
    const getSpy = vi.spyOn(apiClient, 'get');
    setup(() => useGroupFund(7, false));
    setup(() => useGroupFund(undefined, true));

    expect(getSpy).not.toHaveBeenCalled();
  });

  it('useUpdateGroupFund sends the body as given and puts the answer straight into the state cache', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(fund({ enabled: false })));
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(fund({ enabled: true })));
    const { result, queryClient } = setup(() => ({ read: useGroupFund(7, true), update: useUpdateGroupFund() }));
    await waitFor(() => expect(result.current.read.data?.enabled).toBe(false));

    act(() => result.current.update.mutate({ groupId: 7, payload: { enabled: true, treasurerId: 't1', openingBalance: 100 } }));

    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/groups/7/fund', { enabled: true, treasurerId: 't1', openingBalance: 100 }));
    await waitFor(() => expect(queryClient.getQueryData<GroupFundState>(fundKeys.state(7))?.enabled).toBe(true));
  });

  it('useChangeFundTreasurer puts to /fund/treasurer and takes the new state into the cache', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(fund({ treasurerId: 't2', treasurerName: 'Tom' })));
    const { result, queryClient } = setup(() => useChangeFundTreasurer());

    act(() => result.current.mutate({ groupId: 7, payload: { treasurerId: 't2' } }));

    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/groups/7/fund/treasurer', { treasurerId: 't2' }));
    await waitFor(() => expect(queryClient.getQueryData<GroupFundState>(fundKeys.state(7))?.treasurerName).toBe('Tom'));
  });
});

describe('group fund task hooks (CLIENT-GROUP-FUND-2)', () => {
  beforeEach(() => vi.restoreAllMocks());

  const emptyPage = (last = true, number = 0) => apiResponse({ content: [], totalPages: 2, totalElements: 0, number, size: 20, first: number === 0, last, numberOfElements: 0, empty: true });

  it('useFundTasks asks for one side and the sorted statuses, and pages on', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(emptyPage(false));
    const { result } = setup(() => useFundTasks(7, 'author', ['OPEN', 'DONE'], true));

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/groups/7/fund/tasks', { params: { as: 'author', status: 'DONE,OPEN', page: 0, size: 20 } });
    act(() => void result.current.fetchNextPage());
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/groups/7/fund/tasks', { params: { as: 'author', status: 'DONE,OPEN', page: 1, size: 20 } }));
  });

  it('useFundTasks asks for nothing with no status ticked or while disabled', () => {
    const getSpy = vi.spyOn(apiClient, 'get');
    setup(() => useFundTasks(7, 'assignee', [], true));
    setup(() => useFundTasks(7, 'assignee', ['OPEN'], false));

    expect(getSpy).not.toHaveBeenCalled();
  });

  it('useFundHistory reads GET /fund/history only while enabled', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(emptyPage());
    setup(() => useFundHistory(7, false));
    expect(getSpy).not.toHaveBeenCalled();

    setup(() => useFundHistory(7, true));
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/groups/7/fund/history', { params: { page: 0, size: 20 } }));
  });

  it.each([
    ['inflows', 'inflows', { assigneeIds: ['a'], amount: 5 }],
    ['outflow', 'outflows', { amount: 5 }],
    ['contribution', 'contributions', { amount: 5 }],
    ['expense', 'expenses', { amount: 5, message: 'm' }],
  ] as const)('useCreateFundTask posts a %s to /fund/%s and refreshes the lists, the history and the balance', async (type, path, payload) => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({}));
    const { result, queryClient } = setup(() => useCreateFundTask(7));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => result.current.mutate({ type, payload } as never));

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith(`/groups/7/fund/${path}`, payload));
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(3));
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([fundKeys.tasks(7), fundKeys.history(7), fundKeys.state(7)]);
  });

  it('useFundTaskStep posts the comment, and a remind posts no body', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({}));
    const { result } = setup(() => useFundTaskStep(7));

    act(() => result.current.mutate({ taskId: 3, step: 'reject', comment: 'why' }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/groups/7/fund/tasks/3/reject', { comment: 'why' }));
    act(() => result.current.mutate({ taskId: 3, step: 'remind' }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/groups/7/fund/tasks/3/remind', undefined));
  });

  it('useFundTaskStep reloads the lists even when the step lost a race (409)', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('409'));
    const { result, queryClient } = setup(() => useFundTaskStep(7));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => result.current.mutate({ taskId: 3, step: 'verify' }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: fundKeys.tasks(7) });
  });

  it('useUpdateFundTask puts the amount and message to /fund/tasks/{id}', async () => {
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse({}));
    const { result } = setup(() => useUpdateFundTask(7));

    act(() => result.current.mutate({ taskId: 3, payload: { amount: 9, message: 'x' } }));

    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/groups/7/fund/tasks/3', { amount: 9, message: 'x' }));
  });
});
