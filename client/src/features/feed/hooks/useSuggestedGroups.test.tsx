import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import type { SuggestedGroup } from '../types';
import { useSuggestedGroups } from './useSuggestedGroups';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function page(number: number, last: boolean, content: SuggestedGroup[] = []) {
  return {
    data: {
      success: true,
      message: '',
      timestamp: '',
      data: {
        content,
        totalPages: 2,
        totalElements: 12,
        number,
        size: 10,
        first: number === 0,
        last,
        numberOfElements: content.length,
        empty: content.length === 0,
      },
    },
  };
}

describe('useSuggestedGroups', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('calls GET /groups/suggested with page 0 and size 10, and no sportId when none is given', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(page(0, true));
    const { result } = renderHook(() => useSuggestedGroups(undefined), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.get).toHaveBeenCalledWith('/groups/suggested', {
      params: { page: 0, size: 10 },
    });
  });

  it('sends the active sport id', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(page(0, true));
    const { result } = renderHook(() => useSuggestedGroups(5), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.get).toHaveBeenCalledWith('/groups/suggested', {
      params: { sportId: 5, page: 0, size: 10 },
    });
  });

  it('asks for the next page number only while the last page says there is more', async () => {
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(page(0, false))
      .mockResolvedValueOnce(page(1, true));
    const { result } = renderHook(() => useSuggestedGroups(undefined), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await result.current.fetchNextPage();
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(apiClient.get).toHaveBeenLastCalledWith('/groups/suggested', {
      params: { page: 1, size: 10 },
    });
    expect(result.current.hasNextPage).toBe(false);
  });

  it('does not call the API while disabled', () => {
    const get = vi.spyOn(apiClient, 'get');
    renderHook(() => useSuggestedGroups(undefined, false), { wrapper });
    expect(get).not.toHaveBeenCalled();
  });
});
