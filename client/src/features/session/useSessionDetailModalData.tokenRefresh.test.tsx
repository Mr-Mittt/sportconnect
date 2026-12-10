import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { makeSession } from './components/sessionListFixtures';
import { sessionKeys } from './queryKeys';
import { useSessionDetailModalData } from './useSessionDetailModalData';

/**
 * CLIENT-SESSION-81: the session read is public, so a stale token gets a 403 (never the 401 that starts the silent refresh)
 * and the modal showed "You don't have access" for good. Once a new token is held, a read that failed under the old one is
 * read again by itself; a failure under the same token is not retried (no loop on a real 403).
 */

const caller = {
  id: 'user-1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: null,
  avatarUrl: null,
  roles: ['ROLE_USER'],
};

const session = makeSession({ id: 41, groupId: 7, createdBy: 'someone-else' });

const forbidden = () =>
  new AxiosError('failed', '403', undefined, undefined, {
    status: 403,
    data: { success: false, message: 'x', errorCode: 'SESSION_GROUP_MEMBER_REQUIRED' },
  } as AxiosResponse);

/** The detail answers 403 for every call made while the held token is `old-token`, and the session once it is another. */
function mockServer() {
  const detailTokens: Array<string | null> = [];
  const control = { failParticipants: false };
  vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    let data: unknown = { content: [] };
    if (url === '/sports' || url === '/sports/profiles') data = [];
    else if (url.endsWith('/session-attribute-schema')) data = null;
    else if (url === `/sessions/${session.id}`) {
      const token = useAuthStore.getState().accessToken;
      detailTokens.push(token);
      if (token === 'old-token') throw forbidden();
      data = session;
    } else if (url === `/sessions/${session.id}/participants`) {
      if (control.failParticipants) throw forbidden();
      data = { content: [] };
    }
    return { data: { success: true, message: '', data, timestamp: '' } };
  });
  return { detailTokens, control };
}

function setup() {
  const { detailTokens, control } = mockServer();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useSessionDetailModalData(session.id), { wrapper });
  return { hook, detailTokens, control, queryClient };
}

beforeEach(() => {
  useAuthStore.setState({ user: caller, accessToken: 'old-token', isBootstrapping: false });
});

afterEach(() => vi.restoreAllMocks());

describe('useSessionDetailModalData after a token refresh (CLIENT-SESSION-81)', () => {
  it('reads the session again once a new token is held, and shows it with no error', async () => {
    const { hook, detailTokens } = setup();
    await waitFor(() => expect(hook.result.current.isSessionError).toBe(true));
    expect(hook.result.current.selectedSession).toBeUndefined();

    act(() => useAuthStore.setState({ accessToken: 'new-token' }));

    await waitFor(() => expect(hook.result.current.selectedSession?.id).toBe(session.id));
    expect(hook.result.current.isSessionError).toBe(false);
    expect(detailTokens).toEqual(['old-token', 'new-token']);
  });

  it('does not read again while the token is the same (a real 403 is not retried in a loop)', async () => {
    const { hook, detailTokens } = setup();
    await waitFor(() => expect(hook.result.current.isSessionError).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(detailTokens).toEqual(['old-token']);
  });

  it('does not read the session again when another read fails under the same token', async () => {
    const { hook, detailTokens, control, queryClient } = setup();
    await waitFor(() => expect(hook.result.current.isSessionError).toBe(true));
    control.failParticipants = true;
    await act(() => queryClient.invalidateQueries({ queryKey: sessionKeys.participants(session.id) }));
    await waitFor(() => expect(hook.result.current.isParticipantsError).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(detailTokens).toEqual(['old-token']);
  });
});
