import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { opponent, opponentsPage, pair, pairsPage } from './headToHeadTestData';
import {
  HEAD_TO_HEAD_PAGE_SIZE,
  useHeadToHeadOpponents,
  useHeadToHeadPairs,
} from './useHeadToHead';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

/** `count` opponents named O0, O1, ... with a win each. */
const many = (from: number, count: number) =>
  Array.from({ length: count }, (_, n) => opponent(`o${from + n}`, `O${from + n}`, 1, 0));

describe('useHeadToHeadOpponents', () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks for the member's opponents, 50 a page, and reads the group's all-time path", async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(opponentsPage(many(0, 3))));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/h2h/members/u1/opponents', {
      params: { page: 0, size: HEAD_TO_HEAD_PAGE_SIZE },
    });
    expect(result.current.items).toHaveLength(3);
    expect(result.current.total).toBe(3);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("with a season reads that season's path", async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(opponentsPage(many(0, 1))));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1', 5), { wrapper });
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons/5/h2h/members/u1/opponents', {
      params: { page: 0, size: HEAD_TO_HEAD_PAGE_SIZE },
    });
  });

  it('keeps fetching pages on its own until every opponent is in, then stops', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(opponentsPage(many(0, 50), { total: 120 })))
      .mockResolvedValueOnce(ok(opponentsPage(many(50, 50), { total: 120 })))
      .mockResolvedValueOnce(ok(opponentsPage(many(100, 20), { total: 120 })));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.items).toHaveLength(120);
    expect(result.current.total).toBe(120);
    expect(
      get.mock.calls.map((call) => (call[1] as { params: { page: number } }).params.page),
    ).toEqual([0, 1, 2]);
    expect(result.current.isCompleting).toBe(false);
  });

  it('is "completing", not complete, while later pages are still coming', async () => {
    let release: (value: unknown) => void = () => {};
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(opponentsPage(many(0, 50), { total: 60 })))
      .mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isCompleting).toBe(true));
    expect(result.current.isComplete).toBe(false);
    expect(result.current.items).toHaveLength(50);
    release(ok(opponentsPage(many(50, 10), { total: 60 })));
    await waitFor(() => expect(result.current.isComplete).toBe(true));
  });

  it('a later page that fails keeps what is loaded, stops fetching and lets the screen retry', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(opponentsPage(many(0, 50), { total: 60 })))
      .mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isPageError).toBe(true));
    expect(result.current.items).toHaveLength(50);
    expect(result.current.isError).toBe(false);
    expect(result.current.isComplete).toBe(false);
    const callsAfterFailure = get.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(get.mock.calls.length).toBe(callsAfterFailure); // no retry loop
    get.mockResolvedValueOnce(ok(opponentsPage(many(50, 10), { total: 60 })));
    result.current.loadRest();
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.items).toHaveLength(60);
  });

  it('a first page that fails is an error', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it('an empty answer is complete with no items (a member with no games is not an error)', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok(opponentsPage([])));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.total).toBe(0);
    expect(result.current.isError).toBe(false);
  });

  it('stays off without a member', () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useHeadToHeadOpponents(7, undefined), { wrapper });
    expect(get).not.toHaveBeenCalled();
  });

  it('pages by the total, even when a page holds fewer rows than asked (an opponent the lookup dropped)', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(opponentsPage(many(0, 49), { total: 55 })))
      .mockResolvedValueOnce(ok(opponentsPage(many(50, 5), { total: 55 })));
    const { result } = renderHook(() => useHeadToHeadOpponents(7, 'u1'), { wrapper });
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.items).toHaveLength(54);
  });
});

describe('useHeadToHeadPairs', () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks for the pairs of one partner and reads the group's and the season's paths", async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValue(ok(pairsPage([pair('a', 'A', 'b', 'B', 2, 1)])));
    const group = renderHook(() => useHeadToHeadPairs(7, 'u1', 'p1'), { wrapper });
    await waitFor(() => expect(group.result.current.isComplete).toBe(true));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/h2h/members/u1/partners/p1/pairs', {
      params: { page: 0, size: HEAD_TO_HEAD_PAGE_SIZE },
    });
    const season = renderHook(() => useHeadToHeadPairs(7, 'u1', 'p1', 5), { wrapper });
    await waitFor(() => expect(season.result.current.isComplete).toBe(true));
    expect(get).toHaveBeenCalledWith(
      '/sessions/group/7/seasons/5/h2h/members/u1/partners/p1/pairs',
      { params: { page: 0, size: HEAD_TO_HEAD_PAGE_SIZE } },
    );
  });

  it('is off until a partner is chosen', () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useHeadToHeadPairs(7, 'u1', undefined), { wrapper });
    expect(get).not.toHaveBeenCalled();
  });

  it('reads capped from the first page and keeps fetching to the end', async () => {
    const page = (from: number, count: number) =>
      Array.from({ length: count }, (_, n) => pair(`a${from + n}`, 'A', `b${from + n}`, 'B', 1, 0));
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(ok(pairsPage(page(0, 50), { total: 70, capped: true })))
      .mockResolvedValueOnce(ok(pairsPage(page(50, 20), { total: 70, capped: true })));
    const { result } = renderHook(() => useHeadToHeadPairs(7, 'u1', 'p1'), { wrapper });
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.items).toHaveLength(70);
    expect(result.current.capped).toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
