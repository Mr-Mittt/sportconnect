import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { sessionConfigKeys } from './queryKeys';
import type { GroupSessionSettings } from './types';
import { useGroupStatsResetSetting } from './useGroupStatsResetSetting';

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

const GROUP = { id: 7, createdAt: '2026-06-04T20:00:00Z', timezone: 'Asia/Ho_Chi_Minh' };
const READY = { groupId: 7, resetDate: null, targetDate: null, resetState: 'READY' as const };

function settings(overrides: Partial<GroupSessionSettings> = {}): GroupSessionSettings {
  return { groupId: 7, enabled: true, mode: 'WEEKLY', cancelledSessions: 0, statisticsEnabled: true, statsReset: READY, ...overrides };
}

function setup(group: typeof GROUP | undefined = GROUP) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useGroupStatsResetSetting(group, true), { wrapper });
  return { queryClient, ...view };
}

describe('useGroupStatsResetSetting (CLIENT-SESSION-82)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T20:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reads the reset from the settings answer: null when the sport has no statistics, undefined while loading', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings({ statsReset: null })));
    const { result } = setup();
    expect(result.current.reset).toBeUndefined();
    await waitFor(() => expect(result.current.reset).toBeNull());
  });

  it("takes the date limits in the group's own timezone: the creation day and today", async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    const { result } = setup();
    // 2026-06-04 20:00 UTC is already the 5th in Ho Chi Minh; 2026-12-18 20:00 UTC is already the 19th there
    expect(result.current.minDate).toBe('2026-06-05');
    expect(result.current.maxDate).toBe('2026-12-19');
  });

  it('a set sends the date, puts the answer into the settings cache and refreshes the statistics, the board and the feed', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    const pending = { groupId: 7, resetDate: null, targetDate: '2026-12-10', resetState: 'PENDING' as const };
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(pending));
    const { result, queryClient } = setup();
    await waitFor(() => expect(result.current.reset).toEqual(READY));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => result.current.onSet('2026-12-10'));

    await waitFor(() => expect(result.current.reset).toEqual(pending));
    expect(put).toHaveBeenCalledWith('/sessions/group/7/stats-reset', { resetDate: '2026-12-10' });
    expect(queryClient.getQueryData<GroupSessionSettings>(sessionConfigKeys.settings(7))?.statsReset).toEqual(pending);
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(['groupStatistics', 'leaderboard', 'feed']));
  });

  it('a clear sends null', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(READY));
    const { result } = setup();
    await waitFor(() => expect(result.current.reset).toBeDefined());

    act(() => result.current.onSet(null));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/sessions/group/7/stats-reset', { resetDate: null }));
  });

  it('a coded refusal is shown as the localized line and nothing changes in the cache', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    vi.spyOn(apiClient, 'put').mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: { status: 409, data: { message: 'x', errorCode: 'SESSION_GROUP_RESET_IN_PROGRESS' } },
      }),
    );
    const { result } = setup();
    await waitFor(() => expect(result.current.reset).toEqual(READY));

    act(() => result.current.onSet('2026-12-10'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorText).toBe('The group’s numbers are being rebuilt. Try again later.');
    expect(result.current.reset).toEqual(READY);
  });

  it('Refresh reads the settings again', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    const { result } = setup();
    await waitFor(() => expect(result.current.reset).toBeDefined());
    const before = get.mock.calls.length;

    act(() => result.current.onRefresh());

    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(before));
  });
});
