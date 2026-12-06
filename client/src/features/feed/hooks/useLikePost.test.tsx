import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { act, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { usePostErrorDialogStore } from '@/app/postErrorDialogStore';
import * as errorToast from '@/shared/lib/errorToast';
import { feedKeys } from '../queryKeys';
import type { PageResponse, Post } from '../types';
import { useLikePost } from './useLikePost';

const fixturePost: Post = {
  id: '7',
  userId: 'user-1',
  userFullName: 'Jordan Lee',
  userAvatarUrl: null,
  postType: 'USER_FEED',
  groupId: null,
  content: 'hello',
  latitude: null,
  longitude: null,
  locationName: null,
  sportId: null,
  visibility: 'public',
  media: [],
  hashtags: [],
  previewComments: [],
  likeCount: 3,
  commentCount: 0,
  shareCount: 0,
  isLikedByCurrentUser: false,
  createdAt: '2026-07-13T09:00:00Z',
  updatedAt: '2026-07-13T09:00:00Z',
  broadcastEndTime: null,
};

function seedPersonalFeedCache(queryClient: QueryClient, post: Post) {
  const page: PageResponse<Post> = {
    content: [post],
    totalPages: 1,
    totalElements: 1,
    number: 0,
    size: 20,
    first: true,
    last: true,
    numberOfElements: 1,
    empty: false,
  };
  queryClient.setQueryData(feedKeys.personalFeed(), { pages: [page], pageParams: [0] });
}

describe('useLikePost', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('FEED-14: two Snowflake ids that differ only in the last digit are told apart', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const first = { ...fixturePost, id: '123000481382400000' };
    const second = { ...fixturePost, id: '123000481382400001' };
    const page: PageResponse<Post> = {
      content: [second, first],
      totalPages: 1,
      totalElements: 2,
      number: 0,
      size: 20,
      first: true,
      last: true,
      numberOfElements: 2,
      empty: false,
    };
    queryClient.setQueryData(feedKeys.personalFeed(), { pages: [page], pageParams: [0] });
    function wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: { success: true, message: '', data: null, timestamp: '' },
    });

    const { result } = renderHook(() => useLikePost(), { wrapper });
    act(() => {
      result.current.mutate('123000481382400001');
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.post).toHaveBeenCalledWith('/posts/123000481382400001/like');
    const cached = queryClient.getQueryData<{ pages: PageResponse<Post>[] }>(feedKeys.personalFeed());
    expect(cached?.pages[0].content.map((post) => [post.id, post.isLikedByCurrentUser])).toEqual([
      ['123000481382400001', true],
      ['123000481382400000', false],
    ]);
  });

  it('calls POST /posts/{postId}/like and invalidates feed queries on success', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    function wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: { success: true, message: 'Post liked successfully', data: null, timestamp: '' },
    });

    const { result } = renderHook(() => useLikePost(), { wrapper });

    act(() => {
      result.current.mutate('7');
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.post).toHaveBeenCalledWith('/posts/7/like');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: feedKeys.all });
  });

  it('optimistically flips isLikedByCurrentUser and increments likeCount before the request resolves', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    seedPersonalFeedCache(queryClient, fixturePost);
    function wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    let resolveRequest!: () => void;
    vi.spyOn(apiClient, 'post').mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRequest = () =>
          resolve({ data: { success: true, message: '', data: null, timestamp: '' } });
      }),
    );

    const { result } = renderHook(() => useLikePost(), { wrapper });

    act(() => {
      result.current.mutate('7');
    });

    await waitFor(() => {
      const cached = queryClient.getQueryData<{ pages: PageResponse<Post>[] }>(
        feedKeys.personalFeed(),
      );
      expect(cached?.pages[0].content[0]).toMatchObject({
        isLikedByCurrentUser: true,
        likeCount: 4,
      });
    });

    resolveRequest();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('still likes successfully when a non-infinite feedKeys query is cached (e.g. userGroups after visiting Groups)', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    seedPersonalFeedCache(queryClient, fixturePost);
    // Page<T>-shaped, not InfiniteData — same shape useUserGroups/usePublicGroups/
    // useJoinRequests cache under the same feedKeys.all prefix.
    queryClient.setQueryData(feedKeys.userGroups('user-1'), {
      content: [],
      totalPages: 0,
      totalElements: 0,
      number: 0,
      size: 20,
      first: true,
      last: true,
      numberOfElements: 0,
      empty: true,
    });
    function wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: { success: true, message: 'Post liked successfully', data: null, timestamp: '' },
    });

    const { result } = renderHook(() => useLikePost(), { wrapper });

    act(() => {
      result.current.mutate('7');
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.post).toHaveBeenCalledWith('/posts/7/like');
  });

  it('does not touch a same-numbered cached comment when liking a post (Post/Comment ids are independent sequences and can collide)', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    seedPersonalFeedCache(queryClient, fixturePost); // fixturePost.id === 7
    const collidingComment = {
      id: 7, // same numeric id as fixturePost, on purpose
      postId: 99,
      userId: 'user-2',
      userFullName: 'Sam',
      userAvatarUrl: null,
      content: 'nice post',
      parentCommentId: null,
      likeCount: 2,
      replyCount: 0,
      isLikedByCurrentUser: false,
      replies: [],
      createdAt: '2026-07-13T09:00:00Z',
      updatedAt: '2026-07-13T09:00:00Z',
    };
    const commentsPage = {
      content: [collidingComment],
      totalPages: 1,
      totalElements: 1,
      number: 0,
      size: 20,
      first: true,
      last: true,
      numberOfElements: 1,
      empty: false,
    };
    queryClient.setQueryData(feedKeys.comments('99'), { pages: [commentsPage], pageParams: [0] });
    function wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: { success: true, message: 'Post liked successfully', data: null, timestamp: '' },
    });

    const { result } = renderHook(() => useLikePost(), { wrapper });

    act(() => {
      result.current.mutate('7');
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const cachedComments = queryClient.getQueryData<{ pages: (typeof commentsPage)[] }>(
      feedKeys.comments('99'),
    );
    expect(cachedComments?.pages[0].content[0]).toMatchObject({
      isLikedByCurrentUser: false,
      likeCount: 2,
    });
  });

  it('rolls back the optimistic update if the request fails', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    seedPersonalFeedCache(queryClient, fixturePost);
    function wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('network error'));

    const { result } = renderHook(() => useLikePost(), { wrapper });

    act(() => {
      result.current.mutate('7');
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const cached = queryClient.getQueryData<{ pages: PageResponse<Post>[] }>(
      feedKeys.personalFeed(),
    );
    expect(cached?.pages[0].content[0]).toMatchObject({
      isLikedByCurrentUser: false,
      likeCount: 3,
    });
  });

  describe('failure reporting (CLIENT-ERR-6)', () => {
    function failWith(status: number, errorCode: string) {
      const error = new AxiosError('failed', 'ERR_BAD_REQUEST');
      error.response = { status, data: { success: false, message: 'x', errorCode } } as AxiosResponse;
      vi.spyOn(apiClient, 'post').mockRejectedValueOnce(error);
      return error;
    }

    async function run() {
      const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
      seedPersonalFeedCache(queryClient, fixturePost);
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      );
      const { result } = renderHook(() => useLikePost(), { wrapper });
      act(() => result.current.mutate('7'));
      await waitFor(() => expect(result.current.isError).toBe(true));
    }

    it('is silent on 409 POST_ALREADY_LIKED (no toast, no pop-up)', async () => {
      const toast = vi.spyOn(errorToast, 'showErrorToast').mockImplementation(() => {});
      usePostErrorDialogStore.setState({ error: null });
      failWith(409, 'POST_ALREADY_LIKED');
      await run();
      expect(toast).not.toHaveBeenCalled();
      expect(usePostErrorDialogStore.getState().error).toBeNull();
    });

    it('opens the error pop-up, not a toast, on 404 POST_NOT_FOUND', async () => {
      const toast = vi.spyOn(errorToast, 'showErrorToast').mockImplementation(() => {});
      usePostErrorDialogStore.setState({ error: null });
      const error = failWith(404, 'POST_NOT_FOUND');
      await run();
      expect(toast).not.toHaveBeenCalled();
      expect(usePostErrorDialogStore.getState().error).toBe(error);
    });
  });
});
