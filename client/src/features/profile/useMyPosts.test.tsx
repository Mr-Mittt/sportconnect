import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import type { CursorPage, Post } from '@/features/feed/types';
import { useMyPosts } from './useMyPosts';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const fixturePost: Post = {
  id: '1',
  userId: 'user-1',
  userFullName: 'Jordan Lee',
  userAvatarUrl: null,
  postType: 'USER_FEED',
  groupId: null,
  content: 'my own post',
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
  createdAt: '2026-08-26T09:00:00Z',
  updatedAt: '2026-08-26T09:00:00Z',
  broadcastEndTime: null,
};

function cursor(posts: Post[], hasMore: boolean): CursorPage<Post> {
  return {
    content: posts,
    topId: posts.length ? posts[0].id : null,
    bottomId: posts.length ? posts[posts.length - 1].id : null,
    hasMore,
  };
}

const respond = (data: CursorPage<Post>) => ({
  data: { success: true, message: '', data, timestamp: '' },
});

describe('useMyPosts', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('fetches the newest page of /posts/mine with no cursor and returns it in the native infinite-query shape (B10/FEED-17)', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(respond(cursor([fixturePost], false)));

    const { result } = renderHook(() => useMyPosts(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.get).toHaveBeenCalledWith('/posts/mine', { params: { size: 20 } });
    expect(result.current.data?.pages[0].content).toEqual([fixturePost]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('load more sends the top and bottom id across all loaded pages', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(respond(cursor([{ ...fixturePost, id: '9' }, { ...fixturePost, id: '8' }], true)))
      .mockResolvedValueOnce(respond(cursor([{ ...fixturePost, id: '10' }, { ...fixturePost, id: '7' }], false)));

    const { result } = renderHook(() => useMyPosts(), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(getSpy).toHaveBeenLastCalledWith('/posts/mine', { params: { size: 20, topId: '9', bottomId: '8' } });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
  });
});
