import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { act, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '../queryKeys';
import type { GroupInfo } from '../types';
import { useRemoveGroupPicture } from './useRemoveGroupPicture';
import { useSetGroupPicture } from './useSetGroupPicture';

const info: GroupInfo = {
  groupId: 7, groupName: 'G', isPrivate: false, description: null, avatarUrl: 'https://cdn/x.webp', coverUrl: null,
  rules: null, schedule: null, updatedAt: '2026-12-15T00:00:00Z',
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, invalidate, wrapper };
}

describe('group picture hooks', () => {
  beforeEach(() => vi.restoreAllMocks());

  it.each(['avatar', 'cover'] as const)('PUTs the mediaId to /groups/{id}/%s, caches the answer and refreshes the lists', async (kind) => {
    const { queryClient, invalidate, wrapper } = setup();
    vi.spyOn(apiClient, 'put').mockResolvedValueOnce({ data: { success: true, message: '', data: info, timestamp: '' } });
    const { result } = renderHook(() => useSetGroupPicture(), { wrapper });
    act(() => result.current.mutate({ groupId: 7, kind, mediaId: 'm-1' }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.put).toHaveBeenCalledWith(`/groups/7/${kind}`, { mediaId: 'm-1' });
    expect(queryClient.getQueryData(feedKeys.groupInfo(7))).toEqual(info);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: feedKeys.userGroupsAll() });
  });

  it.each(['avatar', 'cover'] as const)('DELETEs /groups/{id}/%s and caches the answer', async (kind) => {
    const { queryClient, invalidate, wrapper } = setup();
    vi.spyOn(apiClient, 'delete').mockResolvedValueOnce({ data: { success: true, message: '', data: { ...info, avatarUrl: null }, timestamp: '' } });
    const { result } = renderHook(() => useRemoveGroupPicture(), { wrapper });
    act(() => result.current.mutate({ groupId: 7, kind }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.delete).toHaveBeenCalledWith(`/groups/7/${kind}`);
    expect((queryClient.getQueryData(feedKeys.groupInfo(7)) as GroupInfo).avatarUrl).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: feedKeys.userGroupsAll() });
  });
});
