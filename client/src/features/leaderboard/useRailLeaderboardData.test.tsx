import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import type { LeaderboardEntry } from '@/shared/types/leaderboard';
import { board, entry, PAIRS_SCHEMA } from './leaderboardTestData';
import { useRailLeaderboardData } from './useRailLeaderboardData';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

const many = (count: number): LeaderboardEntry[] =>
  Array.from({ length: count }, (_, index) =>
    entry(index + 1, null, [[`u${index + 1}`, `Player ${index + 1}`]]),
  );

function route(options: {
  profile?: { countryId: number | null; regionId: number | null };
  group?: unknown;
  region?: unknown;
  country?: unknown;
  schema?: unknown;
}) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/users/me')
      return ok({ id: 'me', ...(options.profile ?? { countryId: 1, regionId: 101 }) });
    if (url === '/sports/1/result-schema') return ok(options.schema ?? null);
    if (url === '/sessions/group/7/leaderboard') return ok(options.group ?? board());
    if (url === '/leaderboards/regions/101') return ok(options.region ?? board());
    if (url === '/leaderboards/countries/1') return ok(options.country ?? board());
    throw new Error('unexpected ' + url);
  });
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useRailLeaderboardData', () => {
  beforeEach(() => useAuthStore.setState({ user: { id: 'me' } as never }));
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null });
  });

  it("reads the group's board inside a group", async () => {
    const get = route({});
    const { result } = renderHook(() => useRailLeaderboardData({ groupId: 7, sportId: 1 }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.status).toBe('filled'));
    expect(result.current.scope).toEqual({ type: 'group', groupId: 7 });
    expect(get).toHaveBeenCalledWith('/sessions/group/7/leaderboard', expect.anything());
    expect(get).not.toHaveBeenCalledWith('/leaderboards/regions/101', expect.anything());
  });

  it("reads the sport's region board outside a group, and the country's when I have no region", async () => {
    route({});
    const region = renderHook(() => useRailLeaderboardData({ sportId: 1 }), { wrapper });
    await waitFor(() => expect(region.result.current.status).toBe('filled'));
    expect(region.result.current.scope).toEqual({ type: 'region', regionId: 101, sportId: 1 });
    vi.restoreAllMocks();
    route({ profile: { countryId: 1, regionId: null } });
    const country = renderHook(() => useRailLeaderboardData({ sportId: 1 }), { wrapper });
    await waitFor(() => expect(country.result.current.status).toBe('filled'));
    expect(country.result.current.scope).toEqual({ type: 'country', countryId: 1, sportId: 1 });
  });

  it('keeps the first ten rows; my row is pinned when I am outside them, even on the first page', async () => {
    const meEntry = entry(14, 15, [['me', 'Me']]);
    route({ group: board([...many(12)], { me: meEntry }) });
    const { result } = renderHook(() => useRailLeaderboardData({ groupId: 7 }), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('filled'));
    expect(result.current.rows).toHaveLength(10);
    expect(result.current.pinned?.rank).toBe(14);
  });

  it('pins nothing when I am among the ten', async () => {
    const rows = many(12);
    rows[3] = entry(4, 4, [['me', 'Me']]);
    route({ group: board(rows, { me: rows[3] }) });
    const { result } = renderHook(() => useRailLeaderboardData({ groupId: 7 }), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('filled'));
    expect(result.current.pinned).toBeNull();
    expect(result.current.isMine(result.current.rows[3])).toBe(true);
  });

  it('a board never built, or with no entry, is empty', async () => {
    route({ group: board([], { rankedAt: null, sort: [], total: 0 }) });
    const { result } = renderHook(() => useRailLeaderboardData({ groupId: 7 }), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('empty'));
  });

  it("CLIENT-SESSION-71: reads the pair board of a sport whose schema says PARTNER, and waits for the schema first", async () => {
    const get = route({ schema: PAIRS_SCHEMA });
    const { result } = renderHook(() => useRailLeaderboardData({ groupId: 7, sportId: 1 }), {
      wrapper,
    });
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('filled'));
    expect(get).toHaveBeenCalledWith(
      '/sessions/group/7/leaderboard',
      expect.objectContaining({ params: expect.objectContaining({ kind: 'PARTNER' }) }),
    );
    expect(get).not.toHaveBeenCalledWith(
      '/sessions/group/7/leaderboard',
      expect.objectContaining({ params: expect.objectContaining({ kind: 'SINGLE' }) }),
    );
  });

  it('a board with a null build time is empty even when it lists entries', async () => {
    route({ group: board(many(3), { rankedAt: null }) });
    const { result } = renderHook(() => useRailLeaderboardData({ groupId: 7 }), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('empty'));
  });

  it('says what is missing: no sport, or no place', async () => {
    route({ profile: { countryId: null, regionId: null } });
    const noSport = renderHook(() => useRailLeaderboardData({}), { wrapper });
    expect(noSport.result.current.status).toBe('noSport');
    const noPlace = renderHook(() => useRailLeaderboardData({ sportId: 1 }), { wrapper });
    await waitFor(() => expect(noPlace.result.current.status).toBe('noPlace'));
  });

  it('is loading while my profile loads, and error when the read fails', async () => {
    route({});
    const loading = renderHook(() => useRailLeaderboardData({ sportId: 1 }), { wrapper });
    expect(loading.result.current.status).toBe('loading');
    vi.restoreAllMocks();
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    const failed = renderHook(() => useRailLeaderboardData({ groupId: 7 }), { wrapper });
    await waitFor(() => expect(failed.result.current.status).toBe('error'));
  });
});
