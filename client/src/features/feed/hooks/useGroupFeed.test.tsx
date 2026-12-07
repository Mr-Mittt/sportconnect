import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import type { CursorPage, Post } from '../types';
import { useGroupFeed } from './useGroupFeed';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const post = (id: string): Post => ({
  id,
  userId: 'user-1',
  userFullName: 'Jordan Lee',
  userAvatarUrl: null,
  postType: 'GROUP_POST',
  groupId: 42,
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
});

function cursor(ids: string[], hasMore: boolean): CursorPage<Post> {
  return {
    content: ids.map(post),
    topId: ids.length ? ids[0] : null,
    bottomId: ids.length ? ids[ids.length - 1] : null,
    hasMore,
  };
}

const respond = (data: CursorPage<Post>) => ({
  data: { success: true, message: '', data, timestamp: '' },
});

describe('useGroupFeed', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('does not fetch while groupId is undefined', () => {
    const spy = vi.spyOn(apiClient, 'get');
    renderHook(() => useGroupFeed(undefined), { wrapper });
    expect(spy).not.toHaveBeenCalled();
  });

  it('fetches GET /posts/group/{groupId} with no cursor once groupId is provided (B10/FEED-17)', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(respond(cursor([], false)));

    const { result } = renderHook(() => useGroupFeed(42), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.get).toHaveBeenCalledWith('/posts/group/42', { params: { size: 20 } });
  });

  it('load more sends the top and bottom id across all loaded pages, and stops when the server says no more', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(respond(cursor(['9', '8'], true)))
      .mockResolvedValueOnce(respond(cursor(['10', '7'], false)));

    const { result } = renderHook(() => useGroupFeed(42), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(getSpy).toHaveBeenLastCalledWith('/posts/group/42', { params: { size: 20, topId: '9', bottomId: '8' } });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });
});
