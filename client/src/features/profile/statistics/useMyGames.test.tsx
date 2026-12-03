import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { game } from './statisticsTestData';
import { GAMES_PAGE_SIZE, useMyGames } from './useMyGames';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

describe('useMyGames', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for the first page without a cursor, then follows nextCursor until it is null', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok({ games: [game(30), game(29)], nextCursor: 29 }))
      .mockResolvedValueOnce(ok({ games: [game(28)], nextCursor: null }));
    const { result } = renderHook(() => useMyGames(1), { wrapper });
    await waitFor(() => expect(result.current.games).toHaveLength(2));
    expect(get).toHaveBeenCalledWith('/stats/me/games', {
      params: { sportId: 1, size: GAMES_PAGE_SIZE },
    });
    expect(result.current.hasNextPage).toBe(true);
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.games).toHaveLength(3));
    expect(get).toHaveBeenLastCalledWith('/stats/me/games', {
      params: { sportId: 1, size: GAMES_PAGE_SIZE, cursor: 29 },
    });
    expect(result.current.games.map((g) => g.recordId)).toEqual([30, 29, 28]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('keeps going after a short page that still has a cursor (a skipped pointer), and ends only on a null cursor', async () => {
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok({ games: [game(10)], nextCursor: 10 }))
      .mockResolvedValueOnce(ok({ games: [], nextCursor: 5 }))
      .mockResolvedValueOnce(ok({ games: [game(4)], nextCursor: null }));
    const { result } = renderHook(() => useMyGames(1), { wrapper });
    await waitFor(() => expect(result.current.games).toHaveLength(1));
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.games).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('sends nothing until a sport is known, and reports a failed request', async () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useMyGames(undefined), { wrapper });
    expect(get).not.toHaveBeenCalled();
    get.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useMyGames(1), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
