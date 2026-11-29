import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { sessionConfigKeys } from './queryKeys';
import type { GroupSessionSettings } from './types';
import { useGroupStatisticsSetting } from './useGroupStatisticsSetting';

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

function settings(overrides: Partial<GroupSessionSettings> = {}): GroupSessionSettings {
  return { groupId: 7, enabled: true, mode: 'WEEKLY', cancelledSessions: 0, statisticsEnabled: false, ...overrides };
}

function setup(enabled = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => useGroupStatisticsSetting(7, enabled), { wrapper });
  return { queryClient, ...view };
}

describe('useGroupStatisticsSetting (CLIENT-SESSION-60)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('reads the switch from the group settings answer', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings({ statisticsEnabled: true })));
    const { result } = setup();

    await waitFor(() => expect(result.current.statisticsEnabled).toBe(true));
  });

  it('passes null through (the group sport has statistics off) and stays undefined while loading', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings({ statisticsEnabled: null })));
    const { result } = setup();

    expect(result.current.statisticsEnabled).toBeUndefined();
    await waitFor(() => expect(result.current.statisticsEnabled).toBeNull());
  });

  it('does not fetch while the Settings tab is closed', () => {
    const getSpy = vi.spyOn(apiClient, 'get');
    setup(false);

    expect(getSpy).not.toHaveBeenCalled();
  });

  it('saves only the switch, and puts the answer straight into the settings cache', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(settings({ statisticsEnabled: true })));
    const { result, queryClient } = setup();
    await waitFor(() => expect(result.current.statisticsEnabled).toBe(false));

    act(() => result.current.onSet(true));

    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/sessions/group/7/settings', { statisticsEnabled: true }));
    await waitFor(() => expect(queryClient.getQueryData<GroupSessionSettings>(sessionConfigKeys.settings(7))?.statisticsEnabled).toBe(true));
  });

  it('a failed save keeps the old state and shows the coded line for a known error code', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings({ statisticsEnabled: true })));
    vi.spyOn(apiClient, 'put').mockRejectedValue({
      isAxiosError: true,
      response: {
        data: { success: false, message: 'not available', errorCode: 'SESSION_GROUP_STATISTICS_NOT_AVAILABLE' },
        status: 409,
      },
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.statisticsEnabled).toBe(true));

    act(() => result.current.onSet(false));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorText).toBe('Statistics are not available for this group’s sport.');
    expect(result.current.statisticsEnabled).toBe(true);
  });

  it('has no coded line for a failure without a known code (the section shows its own line)', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(apiResponse(settings()));
    vi.spyOn(apiClient, 'put').mockRejectedValue(new Error('network'));
    const { result } = setup();
    await waitFor(() => expect(result.current.statisticsEnabled).toBe(false));

    act(() => result.current.onSet(true));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorText).toBeUndefined();
  });
});
