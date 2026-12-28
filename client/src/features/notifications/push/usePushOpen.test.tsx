import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { notificationKeys } from '../queryKeys';
import { pushOpenMessage, pushOpenUrl } from './pushOpenTarget';
import { usePushOpen } from './usePushOpen';

const target = {
  notificationId: 7,
  type: 'session.comment.created',
  entityType: 'SESSION',
  entityId: '42',
};

function handlers() {
  return {
    onViewSession: vi.fn(),
    onViewFriendRequests: vi.fn(),
    onViewPost: vi.fn(),
    onViewGroup: vi.fn(),
  };
}

let listeners: ((event: MessageEvent) => void)[] = [];

beforeEach(() => {
  listeners = [];
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      addEventListener: (_type: string, fn: (event: MessageEvent) => void) => listeners.push(fn),
      removeEventListener: (_type: string, fn: (event: MessageEvent) => void) => {
        listeners = listeners.filter((existing) => existing !== fn);
      },
    },
  });
  vi.spyOn(apiClient, 'put').mockResolvedValue({ data: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

function setup(initialUrl: string, h = handlers()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialUrl]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  const view = renderHook(
    () => {
      usePushOpen(h);
      return useLocation();
    },
    { wrapper },
  );
  return { h, queryClient, ...view };
}

describe('usePushOpen', () => {
  it('refetches the unread count and the list after a tap, so the bell badge is right when the row was never cached', async () => {
    const { queryClient } = setup(pushOpenUrl(target));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.unreadCount }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.list() });
  });

  it('refetches the count even when the mark-read request fails', async () => {
    vi.spyOn(apiClient, 'put').mockRejectedValue(new Error('offline'));
    const { queryClient } = setup(pushOpenUrl(target));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.unreadCount }));
  });

  it('opens the target of a URL the worker started the window on, marks it read, and removes the parameters', async () => {
    const { h, result } = setup(`${pushOpenUrl(target)}&keep=1`);
    await waitFor(() => expect(h.onViewSession).toHaveBeenCalledWith(42));
    expect(h.onViewSession).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/notifications/7/read'));
    await waitFor(() => expect(result.current.search).toBe('?keep=1'));
  });

  it('opens the target of a message from the worker (the window was already open)', async () => {
    const { h } = setup('/matches');
    expect(listeners).toHaveLength(1);
    act(() => listeners[0]!({ data: pushOpenMessage(target) } as MessageEvent));
    expect(h.onViewSession).toHaveBeenCalledWith(42);
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/notifications/7/read'));
  });

  it('ignores a message that is not a push-open one', () => {
    const { h } = setup('/matches');
    act(() => listeners[0]!({ data: { kind: 'something-else' } } as MessageEvent));
    expect(h.onViewSession).not.toHaveBeenCalled();
    expect(apiClient.put).not.toHaveBeenCalled();
  });

  it('does nothing on a URL without a target, and stops listening when unmounted', () => {
    const { h, unmount } = setup('/matches?session=3');
    expect(h.onViewSession).not.toHaveBeenCalled();
    unmount();
    expect(listeners).toHaveLength(0);
  });
});
