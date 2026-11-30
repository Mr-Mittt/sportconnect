import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { groupStats, member } from './groupStatisticsTestData';
import { GROUP_STATISTICS_PAGE_SIZE, useGroupStatistics } from './useGroupStatistics';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

describe('useGroupStatistics', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for the first page of the group (no sportId) and reads columns, asOf and the total from it', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(groupStats()));
    const { result } = renderHook(() => useGroupStatistics(7, true), { wrapper });
    await waitFor(() => expect(result.current.stats).toBeDefined());
    expect(get).toHaveBeenCalledWith('/sessions/group/7/stats', {
      params: { page: 0, size: GROUP_STATISTICS_PAGE_SIZE },
    });
    expect(result.current.stats?.columns).toContain('winRate');
    expect(result.current.stats?.asOf).toBe('2026-11-24T05:31:00Z');
    expect(result.current.rows).toHaveLength(2);
    expect(result.current.total).toBe(2);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('follows the pages until the last one, concatenating the members in order', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(
        ok(groupStats([member('a', 'A', 9, 5)], {}, { number: 0, last: false, totalElements: 2 })),
      )
      .mockResolvedValueOnce(
        ok(groupStats([member('b', 'B', 8, 4)], {}, { number: 1, last: true, totalElements: 2 })),
      );
    const { result } = renderHook(() => useGroupStatistics(7, true), { wrapper });
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(result.current.hasNextPage).toBe(true);
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(get).toHaveBeenLastCalledWith('/sessions/group/7/stats', {
      params: { page: 1, size: GROUP_STATISTICS_PAGE_SIZE },
    });
    expect(result.current.rows.map((row) => row.member.fullName)).toEqual(['A', 'B']);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('sends nothing while disabled or without a group, and does not retry a refusal', async () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useGroupStatistics(7, false), { wrapper });
    renderHook(() => useGroupStatistics(undefined, true), { wrapper });
    expect(get).not.toHaveBeenCalled();
    get.mockRejectedValue(new Error('refused'));
    const { result } = renderHook(() => useGroupStatistics(7, true), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
  });
});
