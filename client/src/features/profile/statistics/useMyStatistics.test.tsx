import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { group, player, split, stats } from './statisticsTestData';
import { groupKindOf, STATISTICS_PAGE_SIZE, useMyStatistics } from './useMyStatistics';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

describe('useMyStatistics', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for the sport and the first page, and reads totals, columns and asOf from it', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(stats()));
    const { result } = renderHook(() => useMyStatistics(1), { wrapper });
    await waitFor(() => expect(result.current.stats).toBeDefined());
    expect(get).toHaveBeenCalledWith('/stats/me', {
      params: { sportId: 1, page: 0, size: STATISTICS_PAGE_SIZE },
    });
    expect(result.current.stats?.columns).toContain('winRate');
    expect(result.current.stats?.asOf).toBe('2026-11-24T05:31:00Z');
    expect(result.current.kind).toBe('partners');
    expect(result.current.rows).toHaveLength(2);
    expect(result.current.total).toBe(2);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('pages the partners until the list reaches its total, concatenating the pages', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(
        ok(stats({ partners: [group('a', 'A', 5, 3), group('b', 'B', 4, 2)], partnersTotal: 3 })),
      )
      .mockResolvedValueOnce(ok(stats({ partners: [group('c', 'C', 2, 1)], partnersTotal: 3 })));
    const { result } = renderHook(() => useMyStatistics(1), { wrapper });
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(true);
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.rows).toHaveLength(3));
    expect(get).toHaveBeenLastCalledWith('/stats/me', {
      params: { sportId: 1, page: 1, size: STATISTICS_PAGE_SIZE },
    });
    expect(result.current.rows.map((row) => row.players[0].fullName)).toEqual(['A', 'B', 'C']);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('reads pairs for a sport whose grouping is a team', async () => {
    const pair = { players: [player('me', 'Me'), player('x', 'X')], values: split({ games: 3 }) };
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      ok(stats({ partners: [], partnersTotal: 0, pairs: [pair], pairsTotal: 1 })),
    );
    const { result } = renderHook(() => useMyStatistics(1), { wrapper });
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(result.current.kind).toBe('pairs');
    expect(result.current.total).toBe(1);
  });

  it('has no list for a sport with no grouping, and stops when a page comes back empty whatever the total says', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      ok(stats({ partners: [], partnersTotal: 0, pairs: [], pairsTotal: 0 })),
    );
    const none = renderHook(() => useMyStatistics(1), { wrapper });
    await waitFor(() => expect(none.result.current.stats).toBeDefined());
    expect(none.result.current.kind).toBeNull();
    expect(none.result.current.rows).toEqual([]);
    expect(none.result.current.hasNextPage).toBe(false);
    vi.restoreAllMocks();

    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(stats({ partners: [group('a', 'A', 5, 3)], partnersTotal: 9 })))
      .mockResolvedValueOnce(ok(stats({ partners: [], partnersTotal: 9 })));
    const shrunk = renderHook(() => useMyStatistics(1), { wrapper });
    await waitFor(() => expect(shrunk.result.current.hasNextPage).toBe(true));
    await shrunk.result.current.fetchNextPage();
    await waitFor(() => expect(shrunk.result.current.hasNextPage).toBe(false));
  });

  it('sends nothing until a sport is known', () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useMyStatistics(undefined), { wrapper });
    expect(get).not.toHaveBeenCalled();
  });

  it('surfaces a failed request as an error without retrying', async () => {
    const get = vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useMyStatistics(1), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('groupKindOf', () => {
  it('is partners, pairs or null from the first page', () => {
    expect(groupKindOf(undefined)).toBeNull();
    expect(groupKindOf(stats())).toBe('partners');
    expect(
      groupKindOf(
        stats({ partners: [], partnersTotal: 0, pairs: [group('a', 'A', 1, 1)], pairsTotal: 1 }),
      ),
    ).toBe('pairs');
    expect(groupKindOf(stats({ partners: [], partnersTotal: 0 }))).toBeNull();
  });
});
