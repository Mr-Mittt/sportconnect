import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import { useOpenGroupFromNotification } from './useOpenGroupFromNotification';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

function groupsResponse(groups: Array<{ id: number; sportId: number }>) {
  return { data: { success: true, message: '', data: { content: groups }, timestamp: '' } };
}

describe('useOpenGroupFromNotification', () => {
  beforeEach(() => {
    navigate.mockReset();
    vi.restoreAllMocks();
    useGroupsPageStore.setState({ selectedGroupId: null, selectedGroupSportId: null, activeGroupTab: 'posts', activeSport: null });
  });

  it('selects the group with its sport, opens the Fund tab and goes to /groups', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(groupsResponse([{ id: 5, sportId: 1 }, { id: 77, sportId: 2 }]));
    const { result } = renderHook(() => useOpenGroupFromNotification('user-1'), { wrapper });

    await act(() => result.current(77, 'fund'));

    expect(get).toHaveBeenCalledWith('/groups/user/user-1');
    const state = useGroupsPageStore.getState();
    expect(state.selectedGroupId).toBe(77);
    expect(state.selectedGroupSportId).toBe(2);
    expect(state.activeGroupTab).toBe('fund');
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/groups');
  });

  // CLIENT-GROUP-NOTIF-1: no group at all (an invitation addressed to the user, a declined request): the "All" view, no groups request.
  it('a null group clears the selection and goes to /groups without asking for the groups list', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(groupsResponse([]));
    useGroupsPageStore.setState({ selectedGroupId: 5, selectedGroupSportId: 1, activeGroupTab: 'members' });
    const { result } = renderHook(() => useOpenGroupFromNotification('user-1'), { wrapper });

    await act(() => result.current(null, 'posts'));

    expect(get).not.toHaveBeenCalled();
    expect(useGroupsPageStore.getState().selectedGroupId).toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/groups');
  });

  it('a group the user no longer has clears the group that was open before', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(groupsResponse([{ id: 5, sportId: 1 }]));
    useGroupsPageStore.setState({ selectedGroupId: 5, selectedGroupSportId: 1, activeGroupTab: 'members' });
    const { result } = renderHook(() => useOpenGroupFromNotification('user-1'), { wrapper });

    await act(() => result.current(77, 'members'));

    expect(useGroupsPageStore.getState().selectedGroupId).toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/groups');
  });

  it('a group the user no longer has still lands on /groups, with nothing selected', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(groupsResponse([{ id: 5, sportId: 1 }]));
    const { result } = renderHook(() => useOpenGroupFromNotification('user-1'), { wrapper });

    await act(() => result.current(77, 'fund'));

    expect(useGroupsPageStore.getState().selectedGroupId).toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/groups');
  });

  it('a groups list that cannot be read still lands on /groups', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useOpenGroupFromNotification('user-1'), { wrapper });

    await act(() => result.current(77, 'fund'));

    expect(useGroupsPageStore.getState().selectedGroupId).toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/groups');
  });
});
