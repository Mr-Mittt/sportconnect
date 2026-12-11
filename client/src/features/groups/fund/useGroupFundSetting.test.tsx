import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { fundState, FUND_TEST_MEMBERS } from './fundTestData';
import { useGroupFundSetting } from './useGroupFundSetting';

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

function membersPage() {
  return apiResponse({ content: FUND_TEST_MEMBERS, totalPages: 1, totalElements: 4, number: 0, size: 100 });
}

function codedError(errorCode: string) {
  return { isAxiosError: true, response: { data: { success: false, message: 'x', errorCode }, status: 409 } };
}

function setup(membersEnabled = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useGroupFundSetting(7, true, membersEnabled), { wrapper });
}

function mockReads(fund = fundState()) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/groups/7/fund') return apiResponse(fund) as never;
    if (url === '/groups/7/members') return membersPage() as never;
    throw new Error(`unexpected GET ${url}`);
  });
}

describe('useGroupFundSetting (CLIENT-GROUP-FUND-1)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('reads the state and the members, and the members only while the Settings tab asks for them', async () => {
    const get = mockReads();
    const { result } = setup(false);

    await waitFor(() => expect(result.current.fund?.treasurerName).toBe('Tina Tran'));
    expect(get).not.toHaveBeenCalledWith('/groups/7/members', expect.anything());
    expect(result.current.members).toEqual([]);

    const open = setup(true);
    await waitFor(() => expect(open.result.current.members).toHaveLength(4));
  });

  it('the first enable sends the Treasurer and leaves the balance out when none was typed', async () => {
    mockReads(fundState({ setUp: false, enabled: false }));
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(fundState()));
    const { result } = setup();
    await waitFor(() => expect(result.current.fund).toBeDefined());

    act(() => result.current.onEnableFirstTime('user-tina'));

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0]).toEqual(['/groups/7/fund', { enabled: true, treasurerId: 'user-tina' }]);
    expect('openingBalance' in (put.mock.calls[0][1] as object)).toBe(false);
  });

  it('the first enable sends the balance when one was typed, zero included', async () => {
    mockReads(fundState({ setUp: false, enabled: false }));
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(fundState()));
    const { result } = setup();
    await waitFor(() => expect(result.current.fund).toBeDefined());

    act(() => result.current.onEnableFirstTime('user-tina', 0));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/groups/7/fund', { enabled: true, treasurerId: 'user-tina', openingBalance: 0 }));
  });

  it('a later switch sends only the switch, and runs the success callback after the server accepted it', async () => {
    mockReads();
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(fundState({ enabled: false })));
    const onSuccess = vi.fn();
    const { result } = setup();
    await waitFor(() => expect(result.current.fund).toBeDefined());

    act(() => result.current.onSetEnabled(false, onSuccess));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(put).toHaveBeenCalledWith('/groups/7/fund', { enabled: false });
    await waitFor(() => expect(result.current.fund?.enabled).toBe(false));
  });

  it('does not run the success callback when the server refused', async () => {
    mockReads();
    vi.spyOn(apiClient, 'put').mockRejectedValue(codedError('GROUP_ADMIN_REQUIRED'));
    const onSuccess = vi.fn();
    const { result } = setup();
    await waitFor(() => expect(result.current.fund).toBeDefined());

    act(() => result.current.onSetEnabled(false, onSuccess));

    await waitFor(() => expect(result.current.switchFailed).toBe(true));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.switchErrorText).toBe('Only the group owner or an admin can do this.');
  });

  it('a failed Treasurer change shows only on the change, never on the switch, and reset forgets it', async () => {
    mockReads();
    vi.spyOn(apiClient, 'put').mockRejectedValue(codedError('GROUP_MEMBER_NOT_FOUND'));
    const { result } = setup();
    await waitFor(() => expect(result.current.fund).toBeDefined());

    act(() => result.current.onChangeTreasurer('user-gone'));

    await waitFor(() => expect(result.current.changeFailed).toBe(true));
    expect(result.current.changeErrorText).toBe("That person isn't a member of this group.");
    expect(result.current.switchFailed).toBe(false);

    act(() => result.current.resetChange());
    await waitFor(() => expect(result.current.changeFailed).toBe(false));
  });

  it('a Treasurer change puts to /fund/treasurer', async () => {
    mockReads();
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(fundState({ treasurerName: 'Adam Admin' })));
    const { result } = setup();
    await waitFor(() => expect(result.current.fund).toBeDefined());

    act(() => result.current.onChangeTreasurer('user-admin'));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/groups/7/fund/treasurer', { treasurerId: 'user-admin' }));
    await waitFor(() => expect(result.current.fund?.treasurerName).toBe('Adam Admin'));
  });
});
