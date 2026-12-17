import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useDeclineJoinRequest } from './useDeclineJoinRequest';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('useDeclineJoinRequest (CLIENT-GROUP-NOTIF-2, group-impl B36)', () => {
  beforeEach(() => vi.restoreAllMocks());

  async function decline(variables: { requestId: number; reason?: string }) {
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue({ data: { success: true, message: '', data: null, timestamp: '' } });
    const { result } = renderHook(() => useDeclineJoinRequest(), { wrapper });
    act(() => result.current.mutate(variables));
    await waitFor(() => expect(put).toHaveBeenCalled());
    return put;
  }

  it('sends the trimmed reason as { reason }', async () => {
    const put = await decline({ requestId: 7, reason: '  The group is full \n' });
    expect(put).toHaveBeenCalledExactlyOnceWith('/groups/join-requests/7/decline', { reason: 'The group is full' });
  });

  it.each([[undefined], [''], ['   \n ']])('sends no body for the reason %j', async (reason) => {
    const put = await decline({ requestId: 7, reason });
    expect(put).toHaveBeenCalledExactlyOnceWith('/groups/join-requests/7/decline', undefined);
  });
});
