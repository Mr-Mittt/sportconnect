import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { board, entry } from './leaderboardTestData';
import { LEADERBOARD_PAGE_SIZE, useLeaderboard } from './useLeaderboard';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

describe('useLeaderboard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the group board with no sportId and no cursor on the first page', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(board()));
    const { result } = renderHook(() => useLeaderboard({ type: 'group', groupId: 7 }, 'SINGLE'), {
      wrapper,
    });
    await waitFor(() => expect(result.current.board).toBeDefined());
    expect(get).toHaveBeenCalledWith('/sessions/group/7/leaderboard', {
      params: { kind: 'SINGLE', size: LEADERBOARD_PAGE_SIZE },
    });
    expect(result.current.entries).toHaveLength(3);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('reads a region and a country board with the sport', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(board()));
    renderHook(() => useLeaderboard({ type: 'region', regionId: 101, sportId: 1 }, 'PARTNER'), {
      wrapper,
    });
    renderHook(() => useLeaderboard({ type: 'country', countryId: 1, sportId: 2 }, 'SINGLE'), {
      wrapper,
    });
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(get).toHaveBeenCalledWith('/leaderboards/regions/101', {
      params: { sportId: 1, kind: 'PARTNER', size: LEADERBOARD_PAGE_SIZE },
    });
    expect(get).toHaveBeenCalledWith('/leaderboards/countries/1', {
      params: { sportId: 2, kind: 'SINGLE', size: LEADERBOARD_PAGE_SIZE },
    });
  });

  it('pages by cursor: the next request sends the previous nextCursor, even from a short page', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(board([entry(1, 1, [['a', 'A']])], { nextCursor: 37 })))
      .mockResolvedValueOnce(ok(board([entry(2, 2, [['b', 'B']])], { nextCursor: null })));
    const { result } = renderHook(() => useLeaderboard({ type: 'group', groupId: 7 }, 'SINGLE'), {
      wrapper,
    });
    await waitFor(() => expect(result.current.entries).toHaveLength(1));
    expect(result.current.hasNextPage).toBe(true);
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.entries).toHaveLength(2));
    expect(get).toHaveBeenLastCalledWith('/sessions/group/7/leaderboard', {
      params: { kind: 'SINGLE', size: LEADERBOARD_PAGE_SIZE, cursor: 37 },
    });
    expect(result.current.hasNextPage).toBe(false);
  });

  it('sends nothing without a scope or while disabled, and does not retry a refusal', async () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useLeaderboard(undefined, 'SINGLE'), { wrapper });
    renderHook(() => useLeaderboard({ type: 'group', groupId: 7 }, 'SINGLE', false), { wrapper });
    expect(get).not.toHaveBeenCalled();
    get.mockRejectedValue(new Error('refused'));
    const { result } = renderHook(() => useLeaderboard({ type: 'group', groupId: 7 }, 'SINGLE'), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps each kind in its own cache entry', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(board()));
    const { result, rerender } = renderHook(
      ({ kind }: { kind: 'SINGLE' | 'PARTNER' }) =>
        useLeaderboard({ type: 'group', groupId: 7 }, kind),
      { wrapper, initialProps: { kind: 'SINGLE' as 'SINGLE' | 'PARTNER' } },
    );
    await waitFor(() => expect(result.current.board).toBeDefined());
    rerender({ kind: 'PARTNER' });
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });
});
