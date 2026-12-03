import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { PAIRS_SCHEMA } from './leaderboardTestData';
import { useBoardKind } from './useBoardKind';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useBoardKind', () => {
  afterEach(() => vi.restoreAllMocks());

  it("starts on the sport's own kind once its schema is read, and is not ready before", async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok(PAIRS_SCHEMA) as never);
    const { result } = renderHook(() => useBoardKind(1), { wrapper });
    expect(result.current.isReady).toBe(false);
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.kind).toBe('PARTNER');
  });

  it('reads the member-facing result schema of the sport', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok(PAIRS_SCHEMA) as never);
    const { result } = renderHook(() => useBoardKind(7), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(get).toHaveBeenCalledWith('/sports/7/result-schema');
  });

  it('is Single for a sport with no schema, or one that fails to load, and ready either way', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok(null) as never);
    const none = renderHook(() => useBoardKind(1), { wrapper });
    await waitFor(() => expect(none.result.current.isReady).toBe(true));
    expect(none.result.current.kind).toBe('SINGLE');
    vi.restoreAllMocks();
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    const failed = renderHook(() => useBoardKind(2), { wrapper });
    await waitFor(() => expect(failed.result.current.isReady).toBe(true));
    expect(failed.result.current.kind).toBe('SINGLE');
  });

  it('a group with no sport is ready at once, as Single, and reads nothing', () => {
    const get = vi.spyOn(apiClient, 'get');
    const { result } = renderHook(() => useBoardKind(null), { wrapper });
    expect(result.current).toMatchObject({ kind: 'SINGLE', isReady: true });
    expect(get).not.toHaveBeenCalled();
  });

  it("a user's choice replaces the sport's", async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok(PAIRS_SCHEMA) as never);
    const { result } = renderHook(() => useBoardKind(1), { wrapper });
    await waitFor(() => expect(result.current.kind).toBe('PARTNER'));
    act(() => result.current.setKind('SINGLE'));
    expect(result.current.kind).toBe('SINGLE');
  });
});
