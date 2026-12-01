import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { leaderboardKeys } from '@/features/leaderboard/leaderboardKeys';
import { sessionConfigKeys } from './queryKeys';
import {
  useDeleteGroupRankingRule,
  useGroupRankingRules,
  useSaveGroupRankingRule,
  useSportDefaultRankingRules,
} from './rankingHooks';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('ranking rule hooks', () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads the group's own rules, and nothing while disabled or without a group", async () => {
    const { wrapper } = setup();
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValue(ok([{ kind: 'SINGLE', sort: [], require: [] }]));
    const { result } = renderHook(() => useGroupRankingRules(7, true), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(get).toHaveBeenCalledWith('/sessions/group/7/leaderboard/rules');
    renderHook(() => useGroupRankingRules(7, false), { wrapper });
    renderHook(() => useGroupRankingRules(undefined, true), { wrapper });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("saving puts the rule, then reads the group's rules and boards again", async () => {
    const { client, wrapper } = setup();
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(ok({ kind: 'SINGLE' }));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useSaveGroupRankingRule(7), { wrapper });
    const payload = {
      kind: 'SINGLE' as const,
      sort: [{ key: 'wins', dir: 'DESC' as const }],
      require: [],
    };
    await act(async () => {
      await result.current.mutateAsync(payload);
    });
    expect(put).toHaveBeenCalledWith('/sessions/group/7/leaderboard/rules', payload);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionConfigKeys.rankingRules(7) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leaderboardKeys.group(7) });
  });

  it('removing deletes the rule of the kind (as a query param), then reads again', async () => {
    const { client, wrapper } = setup();
    const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: {} });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useDeleteGroupRankingRule(7), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('PARTNER');
    });
    expect(del).toHaveBeenCalledWith('/sessions/group/7/leaderboard/rules', {
      params: { kind: 'PARTNER' },
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionConfigKeys.rankingRules(7) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leaderboardKeys.group(7) });
  });

  it("reads a sport's default rules by sport (no group), and nothing while disabled or without a sport", async () => {
    const { wrapper } = setup();
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValue(
        ok([{ kind: 'SINGLE', sort: [{ key: 'wins', dir: 'DESC' }], require: [] }]),
      );
    const { result } = renderHook(() => useSportDefaultRankingRules(3, true), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(get).toHaveBeenCalledWith('/sessions/ranking/rules/3');
    renderHook(() => useSportDefaultRankingRules(3, false), { wrapper });
    renderHook(() => useSportDefaultRankingRules(null, true), { wrapper });
    renderHook(() => useSportDefaultRankingRules(undefined, true), { wrapper });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('a failed read (a sport with statistics off is 404) is an error state, not a thrown render', async () => {
    const { wrapper } = setup();
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('404'));
    const { result } = renderHook(() => useSportDefaultRankingRules(9, true), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
