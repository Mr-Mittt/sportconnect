import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useNotificationBellData } from './useNotificationBellData';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

function pageOf(content: unknown[]) {
  return {
    content,
    totalPages: 1,
    totalElements: content.length,
    number: 0,
    size: 10,
    first: true,
    last: true,
    numberOfElements: content.length,
    empty: content.length === 0,
  };
}

function notification(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    type: 'session.comment.created',
    entityType: 'SESSION',
    entityId: '42',
    actorIds: ['actor-1'],
    actorCount: 1,
    isRead: false,
    createdAt: '2026-08-18T09:00:00Z',
    updatedAt: '2026-08-18T09:00:00Z',
    actors: [{ id: 'actor-1', fullName: 'Alice Nguyen' }],
    entityTitle: 'Friday Pickup Game',
    ...overrides,
  };
}

describe('useNotificationBellData', () => {
  it('exposes the unread count without fetching the list while closed', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(3));
      throw new Error(`Unmocked GET ${url}`);
    });

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), vi.fn()), { wrapper });

    await waitFor(() => expect(result.current.unreadCount).toBe(3));
    expect(result.current.notifications).toEqual([]);
    expect(apiClient.get).not.toHaveBeenCalledWith('/notifications', expect.anything());
  });

  it('fetches the list once onOpenChange(true) is called', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') return Promise.resolve(apiResponse(pageOf([notification()])));
      throw new Error(`Unmocked GET ${url}`);
    });

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));

    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    expect(result.current.hasUnreadLoaded).toBe(true);
    expect(result.current.hasReadLoaded).toBe(false);
  });

  it('onSelect marks the notification read, closes the popover, and calls onViewSession with the numeric entityId for a SESSION entity — no navigation involved', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') return Promise.resolve(apiResponse(pageOf([notification({ id: 9, entityId: '42' })])));
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewSession = vi.fn();
    const onViewFriendRequests = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(onViewSession, onViewFriendRequests, vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/notifications/9/read'));
    expect(result.current.isOpen).toBe(false);
    expect(onViewSession).toHaveBeenCalledWith(42);
    expect(onViewFriendRequests).not.toHaveBeenCalled();
  });

  it('onSelect opens the session for a session.reminder.matched row (CLIENT-SESSION-84)', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 9, type: 'session.reminder.matched', entityId: '77' })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewSession = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(onViewSession, vi.fn(), vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    expect(onViewSession).toHaveBeenCalledWith(77);
  });

  it('onSelect calls onViewPost with the post id as a string, never as a number, for a POST notification (CLIENT-NOTIF-9)', async () => {
    // A Snowflake id: above Number.MAX_SAFE_INTEGER, so Number(...) would change it.
    const snowflake = '5551234567890123456';
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(
          apiResponse(pageOf([notification({ id: 9, type: 'post.like.created', entityType: 'POST', entityId: snowflake })])),
        );
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewSession = vi.fn();
    const onViewFriendRequests = vi.fn();
    const onViewPost = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(onViewSession, onViewFriendRequests, onViewPost, vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/notifications/9/read'));
    expect(result.current.isOpen).toBe(false);
    expect(onViewPost).toHaveBeenCalledWith(snowflake);
    expect(onViewSession).not.toHaveBeenCalled();
    expect(onViewFriendRequests).not.toHaveBeenCalled();
  });

  it('onSelect calls onViewFriendRequests with the entityId + kind "created", not onViewSession, for a created USER notification', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(
          apiResponse(
            pageOf([notification({ id: 9, type: 'user.friend_request.created', entityType: 'USER', entityId: 'hana-kim' })]),
          ),
        );
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewSession = vi.fn();
    const onViewFriendRequests = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(onViewSession, onViewFriendRequests, vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/notifications/9/read'));
    expect(result.current.isOpen).toBe(false);
    expect(onViewFriendRequests).toHaveBeenCalledWith('hana-kim', 'created');
    expect(onViewSession).not.toHaveBeenCalled();
  });

  it('onSelect passes kind "accepted" for an accepted USER notification', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(
          apiResponse(
            pageOf([notification({ id: 10, type: 'user.friend_request.accepted', entityType: 'USER', entityId: 'diego' })]),
          ),
        );
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewFriendRequests = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), onViewFriendRequests, vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    await waitFor(() => expect(onViewFriendRequests).toHaveBeenCalledWith('diego', 'accepted'));
  });

  it('does not call onViewSession or onViewFriendRequests for an entityType that is neither SESSION nor USER', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 9, entityType: 'POST', entityId: '7' })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewSession = vi.fn();
    const onViewFriendRequests = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(onViewSession, onViewFriendRequests, vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    expect(onViewSession).not.toHaveBeenCalled();
    expect(onViewFriendRequests).not.toHaveBeenCalled();
  });

  it('onMarkAllRead fires one PUT per currently-loaded unread id, skipping already-read ones', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(2));
      if (url === '/notifications') {
        return Promise.resolve(
          apiResponse(pageOf([notification({ id: 1 }), notification({ id: 2 }), notification({ id: 3, isRead: true })])),
        );
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(3));

    act(() => result.current.onMarkAllRead());

    await waitFor(() => {
      expect(put).toHaveBeenCalledWith('/notifications/1/read');
      expect(put).toHaveBeenCalledWith('/notifications/2/read');
    });
    expect(put).not.toHaveBeenCalledWith('/notifications/3/read');
  });

  it('hasReadLoaded is true once a loaded notification is read', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 1 }), notification({ id: 2, isRead: true })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));

    await waitFor(() => expect(result.current.notifications).toHaveLength(2));
    expect(result.current.hasReadLoaded).toBe(true);
    expect(result.current.hasUnreadLoaded).toBe(true);
  });

  it('onClearRead calls DELETE /notifications/read and the read rows leave the loaded list', async () => {
    let list = [notification({ id: 1 }), notification({ id: 2, isRead: true })];
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') return Promise.resolve(apiResponse(pageOf(list)));
      throw new Error(`Unmocked GET ${url}`);
    });
    const del = vi.spyOn(apiClient, 'delete').mockImplementation(() => {
      list = list.filter((n) => !n.isRead);
      return Promise.resolve(apiResponse(1));
    });

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(2));

    act(() => result.current.onClearRead());

    await waitFor(() => expect(del).toHaveBeenCalledWith('/notifications/read'));
    await waitFor(() => expect(result.current.notifications.map((n) => n.id)).toEqual([1]));
    expect(result.current.hasReadLoaded).toBe(false);
    expect(result.current.unreadCount).toBe(1);
  });

  it('isClearingRead is true while the delete runs and false after', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(0));
      if (url === '/notifications') return Promise.resolve(apiResponse(pageOf([notification({ id: 2, isRead: true })])));
      throw new Error(`Unmocked GET ${url}`);
    });
    let finish: (value: unknown) => void = () => {};
    vi.spyOn(apiClient, 'delete').mockImplementation(() => new Promise((resolve) => (finish = resolve)));

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), vi.fn()), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    expect(result.current.isClearingRead).toBe(false);

    act(() => result.current.onClearRead());
    await waitFor(() => expect(result.current.isClearingRead).toBe(true));

    await act(async () => finish(apiResponse(1)));
    await waitFor(() => expect(result.current.isClearingRead).toBe(false));
  });

  // CLIENT-GROUP-FUND-3: a group fund row opens that group's Fund tab; the notification is on the group, so it carries the group id.
  it.each([
    'group.fund.task.assigned',
    'group.fund.task.done',
    'group.fund.task.declined',
    'group.fund.task.rejected',
    'group.fund.task.reminded',
    'group.fund.task.transferred',
    'group.fund.treasurer.assigned',
  ])('clicking a %s row marks it read and asks to open the group on the Fund tab', async (type) => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 9, type, entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewSession = vi.fn();
    const onViewGroup = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(onViewSession, vi.fn(), vi.fn(), onViewGroup), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    expect(onViewGroup).toHaveBeenCalledExactlyOnceWith(77, 'fund');
    expect(onViewSession).not.toHaveBeenCalled();
    await waitFor(() => expect(put).toHaveBeenCalledWith('/notifications/9/read'));
    expect(result.current.isOpen).toBe(false);
  });

  // owner, 2026-12-13: the Fund tab's default filter hides settled and cancelled tasks, so these two do not navigate.
  it.each(['group.fund.task.verified', 'group.fund.task.cancelled'])('clicking a %s row only marks it read', async (type) => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 9, type, entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewGroup = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), onViewGroup), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    act(() => result.current.onSelect(result.current.notifications[0]!));

    expect(onViewGroup).not.toHaveBeenCalled();
    await waitFor(() => expect(put).toHaveBeenCalledWith('/notifications/9/read'));
    expect(result.current.isOpen).toBe(false);
  });

  // CLIENT-GROUP-NOTIF-1 (owner, 2026-12-17): where each join request and invitation row goes. The Members tab holds the join requests and the
  // sent and waiting invitations; an accepted request or invitation opens the group; an invitation addressed to the user and a declined request
  // (the requester is not a member) go to the "All" view, with no group.
  it.each([
    ['group.join_request.created', 77, 'members'],
    ['group.invitation.pending_approval', 77, 'members'],
    ['group.invitation.declined', 77, 'members'],
    ['group.invitation.declined_by_owner', 77, 'members'],
    ['group.join_request.approved', 77, 'posts'],
    ['group.invitation.accepted', 77, 'posts'],
    ['group.join_request.rejected', null, 'posts'],
    ['group.invitation.created', null, 'posts'],
  ])('clicking a %s row marks it read and asks to open group %j on %s', async (type, groupId, tab) => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 9, type, entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewGroup = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), onViewGroup), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    act(() => result.current.onSelect(result.current.notifications[0]!));

    expect(onViewGroup).toHaveBeenCalledExactlyOnceWith(groupId, tab);
    await waitFor(() => expect(put).toHaveBeenCalledWith('/notifications/9/read'));
    expect(result.current.isOpen).toBe(false);
  });

  it('a GROUP row of a type this build does not know only marks read', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url) => {
      if (url === '/notifications/unread-count') return Promise.resolve(apiResponse(1));
      if (url === '/notifications') {
        return Promise.resolve(apiResponse(pageOf([notification({ id: 9, type: 'group.something.new' as never, entityType: 'GROUP', entityId: '77' })])));
      }
      throw new Error(`Unmocked GET ${url}`);
    });
    vi.spyOn(apiClient, 'put').mockResolvedValue(apiResponse(null));
    const onViewGroup = vi.fn();

    const { result } = renderHook(() => useNotificationBellData(vi.fn(), vi.fn(), vi.fn(), onViewGroup), { wrapper });
    act(() => result.current.onOpenChange(true));
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    act(() => result.current.onSelect(result.current.notifications[0]!));

    expect(onViewGroup).not.toHaveBeenCalled();
  });
});
