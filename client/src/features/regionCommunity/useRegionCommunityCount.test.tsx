import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useRegionCommunityCount } from './useRegionCommunityCount';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient();
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const ok = (count: number) => ({ data: { success: true, message: '', data: { sportId: 7, regionId: 102, count }, timestamp: '' } });

describe('useRegionCommunityCount', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('does not fetch until both ids are known', () => {
    const spy = vi.spyOn(apiClient, 'get');
    renderHook(() => useRegionCommunityCount(null, 102), { wrapper });
    renderHook(() => useRegionCommunityCount(7, null), { wrapper });
    expect(spy).not.toHaveBeenCalled();
  });

  it('reads GET /sports/profiles/region-count with sportId and regionId', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce(ok(128));
    const { result } = renderHook(() => useRegionCommunityCount(7, 102), { wrapper });
    await waitFor(() => expect(result.current.data).toBe(128));
    expect(spy).toHaveBeenCalledWith('/sports/profiles/region-count', { params: { sportId: 7, regionId: 102 } });
  });

  it('asks again when the sport changes (live, never reused across sports)', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce(ok(128)).mockResolvedValueOnce(ok(57));
    const { result, rerender } = renderHook(({ sportId }) => useRegionCommunityCount(sportId, 102), {
      wrapper,
      initialProps: { sportId: 7 },
    });
    await waitFor(() => expect(result.current.data).toBe(128));
    rerender({ sportId: 8 });
    await waitFor(() => expect(result.current.data).toBe(57));
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('reports a failure without retrying', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useRegionCommunityCount(7, 102), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
