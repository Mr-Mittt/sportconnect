import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import type { SuggestedGroup } from '@/features/feed/types';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import type { SuggestedGroupsQuery } from './useSuggestedGroupsData';
import { useSuggestedGroupsData } from './useSuggestedGroupsData';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function group(id: number): SuggestedGroup {
  return { id, sportId: 5, groupName: `Group ${id}`, avatarUrl: null, memberCount: 2, countryId: 1, regionId: 101, broadcastContent: null };
}

function page(number: number, last: boolean, content: SuggestedGroup[]) {
  return {
    data: {
      success: true,
      message: '',
      timestamp: '',
      data: { content, totalPages: 2, totalElements: 12, number, size: 10, first: number === 0, last, numberOfElements: content.length, empty: content.length === 0 },
    },
  };
}

const badminton = { id: 5, key: 'badminton' as const, name: 'Badminton', iconUrl: null };
const everywhere: SuggestedGroupsQuery = { sportKeys: [], keyword: '', countryId: null, regionId: null };

describe('useSuggestedGroupsData', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useSportCatalogStore.setState({ sports: [badminton], byKey: new Map([['badminton', badminton]]), byId: new Map([[5, badminton]]) });
  });

  it("sends the sports' ids, the keyword and the place, and nothing for what is empty", async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(page(0, true, [group(1)]));
    const filtered = renderHook(
      () => useSuggestedGroupsData({ sportKeys: ['badminton'], keyword: 'smash', countryId: null, regionId: 101 }, true),
      { wrapper },
    );
    await waitFor(() => expect(filtered.result.current.groups).toHaveLength(1));
    expect(get).toHaveBeenLastCalledWith('/groups/suggested', { params: { keyword: 'smash', sportIds: [5], regionId: 101, page: 0, size: 10 } });

    const bare = renderHook(() => useSuggestedGroupsData(everywhere, true), { wrapper });
    await waitFor(() => expect(bare.result.current.groups).toHaveLength(1));
    expect(get).toHaveBeenLastCalledWith('/groups/suggested', { params: { page: 0, size: 10 } });
  });

  it('waits for a sport to be in the catalog instead of sending an unfiltered request', async () => {
    useSportCatalogStore.setState({ sports: [], byKey: new Map(), byId: new Map() });
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(page(0, true, [group(1)]));
    const { result } = renderHook(() => useSuggestedGroupsData({ ...everywhere, sportKeys: ['badminton'] }, true), { wrapper });
    expect(result.current.isLoading).toBe(true);
    expect(get).not.toHaveBeenCalled();

    act(() => useSportCatalogStore.setState({ sports: [badminton], byKey: new Map([['badminton', badminton]]), byId: new Map([[5, badminton]]) }));
    await waitFor(() => expect(result.current.groups).toHaveLength(1));
    expect(get).toHaveBeenCalledExactlyOnceWith('/groups/suggested', { params: { sportIds: [5], page: 0, size: 10 } });
  });

  it('loads the next page on loadMore and shows a group that repeats across pages once, in its first position', async () => {
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(page(0, false, [group(1), group(2)]))
      .mockResolvedValueOnce(page(1, true, [group(2), group(3)]));
    const { result } = renderHook(() => useSuggestedGroupsData(everywhere, true), { wrapper });
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.groups.map((g) => g.id)).toEqual([1, 2, 3]));
    expect(result.current.hasMore).toBe(false);
  });

  it('a failed first load is isError (retry reloads); a failed later page keeps the groups and is isLoadMoreError, not isError', async () => {
    const get = vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('boom'));
    const first = renderHook(() => useSuggestedGroupsData(everywhere, true), { wrapper });
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(first.result.current.isLoadMoreError).toBe(false);
    get.mockResolvedValueOnce(page(0, true, [group(1)]));
    act(() => first.result.current.retry());
    await waitFor(() => expect(first.result.current.groups).toHaveLength(1));
    expect(first.result.current.isError).toBe(false);

    get.mockReset();
    get.mockResolvedValueOnce(page(0, false, [group(1)])).mockRejectedValueOnce(new Error('boom'));
    const later = renderHook(() => useSuggestedGroupsData(everywhere, true), { wrapper });
    await waitFor(() => expect(later.result.current.hasMore).toBe(true));
    act(() => later.result.current.loadMore());
    await waitFor(() => expect(later.result.current.isLoadMoreError).toBe(true));
    expect(later.result.current.isError).toBe(false);
    expect(later.result.current.groups.map((g) => g.id)).toEqual([1]);
  });

  it('does not load, and is not loading, while disabled', () => {
    const get = vi.spyOn(apiClient, 'get');
    const { result } = renderHook(() => useSuggestedGroupsData(everywhere, false), { wrapper });
    expect(get).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.groups).toEqual([]);
  });
});
