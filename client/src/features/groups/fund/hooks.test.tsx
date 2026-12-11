import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useChangeFundTreasurer, useGroupFund, useUpdateGroupFund } from './hooks';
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
