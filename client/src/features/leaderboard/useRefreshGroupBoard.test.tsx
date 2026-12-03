import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { leaderboardKeys } from './leaderboardKeys';
import { useRefreshAvailableAt, useRefreshGroupBoard } from './useRefreshGroupBoard';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('useRefreshGroupBoard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('posts the refresh, remembers nextRefreshAt and reads the group boards again', async () => {
    const { client, wrapper } = setup();
    const next = '2030-01-01T10:00:00Z';
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue(ok({ rankedAt: '2030-01-01T09:00:00Z', nextRefreshAt: next }));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(
      () => ({ refresh: useRefreshGroupBoard(7), at: useRefreshAvailableAt(7) }),
      { wrapper },
    );
    expect(result.current.at).toBeNull();
    await act(async () => {
      await result.current.refresh.mutateAsync();
    });
    expect(post).toHaveBeenCalledWith('/sessions/group/7/leaderboard/refresh');
    await waitFor(() => expect(result.current.at).toBe(Date.parse(next)));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leaderboardKeys.group(7) });
  });

  it('a 429 cooldown remembers when the next refresh is accepted, from retryAfterSeconds', async () => {
    const { wrapper } = setup();
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: {
          status: 429,
          data: {
            message: 'x',
            errorCode: 'SESSION_RANKING_COOLDOWN',
            errorParams: { retryAfterSeconds: 120 },
          },
        },
      }),
    );
    const before = Date.now();
    const { result } = renderHook(
      () => ({ refresh: useRefreshGroupBoard(7), at: useRefreshAvailableAt(7) }),
      { wrapper },
    );
    await act(async () => {
      await result.current.refresh.mutateAsync().catch(() => undefined);
    });
    await waitFor(() => expect(result.current.at).not.toBeNull());
    const at = result.current.at ?? 0;
    expect(at).toBeGreaterThanOrEqual(before + 120_000);
    expect(at).toBeLessThan(before + 125_000);
  });

  it('another refusal remembers no time', async () => {
    const { wrapper } = setup();
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: { status: 409, data: { message: 'x', errorCode: 'SESSION_RANKING_IN_PROGRESS' } },
      }),
    );
    const { result } = renderHook(
      () => ({ refresh: useRefreshGroupBoard(7), at: useRefreshAvailableAt(7) }),
      { wrapper },
    );
    await act(async () => {
      await result.current.refresh.mutateAsync().catch(() => undefined);
    });
    expect(result.current.at).toBeNull();
  });
});
