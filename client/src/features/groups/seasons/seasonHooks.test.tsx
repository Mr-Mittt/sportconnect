import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '@/features/feed/queryKeys';
import { fittingSeasonKeys, seasonKeys } from './seasonKeys';
import {
  useCancelSeason,
  useCreateSeason,
  useFinaliseSeason,
  useFittingSeasons,
  useSeason,
  useSeasonDefaults,
  useSeasonSessions,
  useSeasons,
  useUpdateSeason,
  useUpdateSeasonLinks,
} from './seasonHooks';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const page = (content: unknown[], last = true, number = 0) => ({
  content,
  totalElements: content.length,
  totalPages: 1,
  number,
  size: 20,
  first: number === 0,
  last,
  numberOfElements: content.length,
  empty: content.length === 0,
});

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('season hooks', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the seasons with a repeatable status filter, and nothing while disabled or without a group', async () => {
    const { wrapper } = setup();
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(page([{ id: 1 }, { id: 2 }])));
    const { result } = renderHook(() => useSeasons(7, ['SCHEDULED', 'ONGOING'], true), { wrapper });
    await waitFor(() => expect(result.current.seasons).toHaveLength(2));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons', {
      params: { status: ['SCHEDULED', 'ONGOING'], page: 0, size: 20 },
    });
    renderHook(() => useSeasons(7, [], false), { wrapper });
    renderHook(() => useSeasons(undefined, [], true), { wrapper });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('an empty filter sends no status, and the next page is asked while the last one is not', async () => {
    const { wrapper } = setup();
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(page([{ id: 1 }], false)))
      .mockResolvedValueOnce(ok(page([{ id: 2 }], true, 1)));
    const { result } = renderHook(() => useSeasons(7, [], true), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons', {
      params: { page: 0, size: 20 },
    });
    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() =>
      expect(result.current.seasons.map((season: { id: number }) => season.id)).toEqual([1, 2]),
    );
    expect(result.current.hasNextPage).toBe(false);
  });

  it('reads one season and the defaults, each only when asked', async () => {
    const { wrapper } = setup();
    const get = vi
      .spyOn(apiClient, 'get')
      .mockImplementation(
        async (url: string) =>
          (url.endsWith('/defaults') ? ok({ today: '2026-12-02' }) : ok({ id: 5 })) as never,
      );
    const one = renderHook(() => useSeason(7, 5), { wrapper });
    const defaults = renderHook(() => useSeasonDefaults(7, true), { wrapper });
    await waitFor(() => expect(one.result.current.data).toEqual({ id: 5 }));
    await waitFor(() => expect(defaults.result.current.data).toEqual({ today: '2026-12-02' }));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons/5');
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons/defaults');
    renderHook(() => useSeason(7, null), { wrapper });
    renderHook(() => useSeasonDefaults(7, false), { wrapper });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('create, update and cancel call their endpoints and refresh the seasons and the group feed', async () => {
    const { client, wrapper } = setup();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ id: 9 }));
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(ok({ id: 9 }));
    const invalidate = vi.spyOn(client, 'invalidateQueries');

    const create = renderHook(() => useCreateSeason(7), { wrapper });
    await act(async () => {
      await create.result.current.mutateAsync({
        name: 'December',
        startDate: '2026-12-02',
        endDate: '2026-12-31',
      });
    });
    expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons', {
      name: 'December',
      startDate: '2026-12-02',
      endDate: '2026-12-31',
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seasonKeys.all(7) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: feedKeys.groupFeed(7) });

    const update = renderHook(() => useUpdateSeason(7), { wrapper });
    await act(async () => {
      await update.result.current.mutateAsync({ seasonId: 9, payload: { name: 'Dec' } });
    });
    expect(put).toHaveBeenCalledWith('/sessions/group/7/seasons/9', { name: 'Dec' });

    const cancel = renderHook(() => useCancelSeason(7), { wrapper });
    await act(async () => {
      await cancel.result.current.mutateAsync(9);
    });
    expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons/9/cancel');
  });

  it('the list key follows the status filter whatever its order', () => {
    expect(seasonKeys.list(7, ['ONGOING', 'SCHEDULED'])).toEqual(
      seasonKeys.list(7, ['SCHEDULED', 'ONGOING']),
    );
    expect(seasonKeys.list(7, [])).not.toEqual(seasonKeys.list(7, ['SCHEDULED']));
  });

  describe('CLIENT-SESSION-67: the sessions in a season, the fitting read, the link call and finalise', () => {
    afterEach(() => vi.restoreAllMocks());

    it('useSeasonSessions reads a page of 20 and Load more reads the next', async () => {
      const get = vi.spyOn(apiClient, 'get').mockImplementation(async (_url: string, config?: { params?: { page?: number } }) => {
        const number = config?.params?.page ?? 0;
        return ok(page([{ sessionId: number + 1 }], number === 1, number)) as never;
      });
      const { wrapper } = setup();
      const { result } = renderHook(() => useSeasonSessions(7, 4, true), { wrapper });
      await waitFor(() => expect(result.current.sessions).toHaveLength(1));
      expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons/4/sessions', { params: { page: 0, size: 20 } });
      expect(result.current.hasNextPage).toBe(true);
      await act(async () => {
        await result.current.fetchNextPage();
      });
      await waitFor(() => expect(result.current.sessions).toHaveLength(2));
      expect(result.current.hasNextPage).toBe(false);
    });

    it('useSeasonSessions asks nothing while it is not enabled or no season is open', () => {
      const get = vi.spyOn(apiClient, 'get');
      const { wrapper } = setup();
      renderHook(() => useSeasonSessions(7, null, true), { wrapper });
      renderHook(() => useSeasonSessions(7, 4, false), { wrapper });
      expect(get).not.toHaveBeenCalled();
    });

    it('useFittingSeasons reads the session\'s season and is not asked for a session that is not enabled', async () => {
      const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok([{ seasonId: 1 }]) as never);
      const { wrapper } = setup();
      const { result } = renderHook(() => useFittingSeasons(40, true), { wrapper });
      await waitFor(() => expect(result.current.data).toEqual([{ seasonId: 1 }]));
      expect(get).toHaveBeenCalledWith('/sessions/40/seasons/fitting');
      get.mockClear();
      renderHook(() => useFittingSeasons(41, false), { wrapper });
      expect(get).not.toHaveBeenCalled();
    });

    it('useUpdateSeasonLinks sends the ids and refreshes the season, its sessions and every fitting read', async () => {
      const put = vi.spyOn(apiClient, 'put').mockResolvedValue(ok(page([])) as never);
      const { client, wrapper } = setup();
      const invalidate = vi.spyOn(client, 'invalidateQueries');
      const { result } = renderHook(() => useUpdateSeasonLinks(7), { wrapper });
      await act(async () => {
        await result.current.mutateAsync({ seasonId: 4, payload: { add: [1], remove: [2] } });
      });
      expect(put).toHaveBeenCalledWith('/sessions/group/7/seasons/4/sessions', { add: [1], remove: [2] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: seasonKeys.all(7) });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: fittingSeasonKeys.all() });
    });

    it('useFinaliseSeason posts to finalise and refreshes the seasons and the feed', async () => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ id: 4, status: 'FINALISED' }) as never);
      const { client, wrapper } = setup();
      const invalidate = vi.spyOn(client, 'invalidateQueries');
      const { result } = renderHook(() => useFinaliseSeason(7), { wrapper });
      await act(async () => {
        await result.current.mutateAsync(4);
      });
      expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons/4/finalise');
      expect(invalidate).toHaveBeenCalledWith({ queryKey: seasonKeys.all(7) });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: feedKeys.groupFeed(7) });
    });
  });
});
