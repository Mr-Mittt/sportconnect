import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '../queryKeys';
import type { CursorPage, Post } from '../types';
import { usePersonalFeed } from './usePersonalFeed';

function wrapperFor(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const fixturePost: Post = {
  id: '1',
  userId: 'user-1',
  userFullName: 'Jordan Lee',
  userAvatarUrl: null,
  postType: 'USER_FEED',
  groupId: null,
  content: 'hello',
  latitude: null,
  longitude: null,
  locationName: null,
  sportId: 1,
  visibility: 'public',
  media: [],
  hashtags: [],
  previewComments: [],
  likeCount: 0,
  commentCount: 0,
  shareCount: 0,
  isLikedByCurrentUser: false,
  createdAt: '2026-07-13T09:00:00Z',
  updatedAt: '2026-07-13T09:00:00Z',
  broadcastEndTime: null,
};

const post = (id: string): Post => ({ ...fixturePost, id });

function cursor(ids: string[], hasMore: boolean): CursorPage<Post> {
  return {
    content: ids.map(post),
    topId: ids.length ? ids[0] : null,
    bottomId: ids.length ? ids[ids.length - 1] : null,
    hasMore,
  };
}

const respond = (data: CursorPage<Post>) => ({
  data: { success: true, message: 'Feed retrieved successfully', data, timestamp: '' },
});

describe('usePersonalFeed', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('asks for the newest page with no cursor and no sport', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce(respond(cursor(['9', '8'], true)));

    const { result } = renderHook(() => usePersonalFeed(), { wrapper: wrapperFor(newClient()) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/posts/feed', { params: { size: 20 } });
    expect(result.current.data?.pages[0].content.map((p) => p.id)).toEqual(['9', '8']);
    expect(result.current.hasNextPage).toBe(true);
  });

  it('reports no next page when the server says there is no more', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(respond(cursor(['1'], false)));

    const { result } = renderHook(() => usePersonalFeed(), { wrapper: wrapperFor(newClient()) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('sends the sport to the server and keeps one cache per sport', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(respond(cursor(['9'], false)));
    const queryClient = newClient();

    const { result } = renderHook(() => usePersonalFeed(5), { wrapper: wrapperFor(queryClient) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/posts/feed', { params: { size: 20, sportId: 5 } });
    expect(queryClient.getQueryData(feedKeys.personalFeed(5))).toBeDefined();
    expect(queryClient.getQueryData(feedKeys.personalFeed(null))).toBeUndefined();
  });

  it('sends the community to the server (B9) and keeps one cache per community; none sends nothing', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(respond(cursor(['9'], false)));
    const queryClient = newClient();

    const { result } = renderHook(() => usePersonalFeed(null, true, { countryId: 1, regionId: 7 }), { wrapper: wrapperFor(queryClient) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/posts/feed', { params: { size: 20, countryId: 1, regionId: 7 } });
    expect(queryClient.getQueryData(feedKeys.personalFeed(null, 1, 7))).toBeDefined();
    expect(queryClient.getQueryData(feedKeys.personalFeed(null))).toBeUndefined();
  });

  it('a country alone sends only the country', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(respond(cursor(['9'], false)));

    const { result } = renderHook(() => usePersonalFeed(5, true, { countryId: 1, regionId: null }), { wrapper: wrapperFor(newClient()) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getSpy).toHaveBeenCalledWith('/posts/feed', { params: { size: 20, sportId: 5, countryId: 1 } });
  });

  it('"load more" sends the largest and smallest id of every loaded page, then keeps going', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(respond(cursor(['123000481382400003', '123000481382400002'], true)))
      .mockResolvedValueOnce(respond(cursor(['123000481382400004', '123000481382400001'], false)));

    const { result } = renderHook(() => usePersonalFeed(), { wrapper: wrapperFor(newClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // `data` is read before the next fetch so the hook re-renders for it (TanStack tracks the fields a caller reads).
    expect(result.current.data?.pages).toHaveLength(1);
    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(getSpy).toHaveBeenLastCalledWith('/posts/feed', {
      params: { size: 20, topId: '123000481382400003', bottomId: '123000481382400002' },
    });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('does not fetch while disabled', () => {
    const getSpy = vi.spyOn(apiClient, 'get');

    renderHook(() => usePersonalFeed(null, false), { wrapper: wrapperFor(newClient()) });

    expect(getSpy).not.toHaveBeenCalled();
  });
});
