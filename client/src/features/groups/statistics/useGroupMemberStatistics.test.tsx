import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { entry, memberStats, person } from './groupStatisticsTestData';
import {
  GROUP_MEMBER_STATISTICS_PAGE_SIZE,
  memberGroupKind,
  useGroupMemberStatistics,
} from './useGroupMemberStatistics';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

describe('useGroupMemberStatistics', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for the member of the group and reads the member, totals and asOf from the first page', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(memberStats()));
    const { result } = renderHook(() => useGroupMemberStatistics(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.stats).toBeDefined());
    expect(get).toHaveBeenCalledWith('/sessions/group/7/stats/members/u1', {
      params: { page: 0, size: GROUP_MEMBER_STATISTICS_PAGE_SIZE },
    });
    expect(result.current.stats?.member.fullName).toBe('Bao Nguyen');
    expect(result.current.stats?.totals.games).toBe(8);
    expect(result.current.kind).toBe('partners');
    expect(result.current.rows).toHaveLength(2);
    expect(result.current.total).toBe(2);
  });

  it('pages the partners until the list reaches its total', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(
        ok(memberStats({ partners: [entry('a', 'A', 5), entry('b', 'B', 4)], partnersTotal: 3 })),
      )
      .mockResolvedValueOnce(ok(memberStats({ partners: [entry('c', 'C', 2)], partnersTotal: 3 })));
    const { result } = renderHook(() => useGroupMemberStatistics(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(true);
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.rows).toHaveLength(3));
    expect(get).toHaveBeenLastCalledWith('/sessions/group/7/stats/members/u1', {
      params: { page: 1, size: GROUP_MEMBER_STATISTICS_PAGE_SIZE },
    });
    expect(result.current.hasNextPage).toBe(false);
  });

  it('reads pairs for a sport grouped by team, and has no list for a member with none', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      ok(
        memberStats({ partners: [], partnersTotal: 0, pairs: [entry('x', 'X', 4)], pairsTotal: 1 }),
      ),
    );
    const pairs = renderHook(() => useGroupMemberStatistics(7, 'u1'), { wrapper });
    await waitFor(() => expect(pairs.result.current.rows).toHaveLength(1));
    expect(pairs.result.current.kind).toBe('pairs');
    vi.restoreAllMocks();

    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      ok(memberStats({ partners: [], partnersTotal: 0, totals: {}, asOf: null })),
    );
    const none = renderHook(() => useGroupMemberStatistics(7, 'u2'), { wrapper });
    await waitFor(() => expect(none.result.current.stats).toBeDefined());
    expect(none.result.current.kind).toBeNull();
    expect(none.result.current.rows).toEqual([]);
    expect(none.result.current.hasNextPage).toBe(false);
  });

  it('sends nothing until both the group and the member are known', () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useGroupMemberStatistics(undefined, 'u1'), { wrapper });
    renderHook(() => useGroupMemberStatistics(7, undefined), { wrapper });
    expect(get).not.toHaveBeenCalled();
  });

  it('memberGroupKind is partners, pairs or null from the first page', () => {
    expect(memberGroupKind(undefined)).toBeNull();
    expect(memberGroupKind(memberStats())).toBe('partners');
    expect(
      memberGroupKind(
        memberStats({ partners: [], partnersTotal: 0, pairs: [entry('a', 'A', 1)], pairsTotal: 1 }),
      ),
    ).toBe('pairs');
    expect(memberGroupKind(memberStats({ partners: [], partnersTotal: 0 }))).toBeNull();
    void person;
  });
});
