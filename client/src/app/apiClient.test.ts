import { AxiosHeaders, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  attachAcceptLanguageHeader,
  attachAuthHeader,
  handleResponseError,
  isAccessTokenExpired,
  isDefiniteRefusal,
  refreshExpiredAccessToken,
  refreshSession,
} from './apiClient';
import { useAuthStore } from './authStore';
import { useLocaleStore } from './localeStore';

function fakeConfig(): InternalAxiosRequestConfig {
  return { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
}

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

function fakeRequest(url: string, extra?: Partial<RetryableConfig>): RetryableConfig {
  return { url, headers: new AxiosHeaders(), ...extra } as RetryableConfig;
}

function fake401(config: RetryableConfig): AxiosError {
  return {
    isAxiosError: true,
    response: { status: 401 },
    config,
  } as unknown as AxiosError;
}

const fixtureUser = {
  id: '1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: null,
  avatarUrl: null,
  roles: ['USER'],
};

function fakeRefreshResponse(accessToken: string) {
  return {
    data: {
      success: true,
      message: 'Token refreshed successfully',
      data: { accessToken, tokenType: 'Bearer', expiresIn: 3600, user: fixtureUser },
      timestamp: new Date().toISOString(),
    },
  };
}

describe('apiClient', () => {
  afterEach(() => {
    useAuthStore.getState().clearSession();
  });

  it('sends cookies on every request', () => {
    expect(apiClient.defaults.withCredentials).toBe(true);
  });

  it('is proxied through /api', () => {
    expect(apiClient.defaults.baseURL).toBe('/api');
  });
});

describe('attachAuthHeader', () => {
  afterEach(() => {
    useAuthStore.getState().clearSession();
  });

  it('attaches Authorization: Bearer when a token is present', () => {
    useAuthStore.setState({ accessToken: 'my-token' });

    const config = attachAuthHeader(fakeConfig());

    expect(config.headers.get('Authorization')).toBe('Bearer my-token');
  });

  it('leaves Authorization unset when there is no token', () => {
    useAuthStore.setState({ accessToken: null });

    const config = attachAuthHeader(fakeConfig());

    expect(config.headers.get('Authorization')).toBeUndefined();
  });
});

describe('attachAcceptLanguageHeader', () => {
  afterEach(() => {
    useLocaleStore.getState().setLocale('en');
  });

  it("sends Accept-Language from the store's current locale", () => {
    useLocaleStore.getState().setLocale('vi');

    const config = attachAcceptLanguageHeader(fakeConfig());

    expect(config.headers.get('Accept-Language')).toBe('vi');
  });

  it('defaults to en', () => {
    const config = attachAcceptLanguageHeader(fakeConfig());

    expect(config.headers.get('Accept-Language')).toBe('en');
  });
});

describe('handleResponseError', () => {
  afterEach(() => {
    useAuthStore.getState().clearSession();
    vi.restoreAllMocks();
  });

  it('retries the original request once after a silent refresh succeeds', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce(fakeRefreshResponse('new-token'));
    const requestSpy = vi
      .spyOn(apiClient, 'request')
      .mockResolvedValueOnce({ data: 'retried-response' } as never);
    const originalRequest = fakeRequest('/posts/feed');

    const result = await handleResponseError(fake401(originalRequest));

    expect(postSpy).toHaveBeenCalledWith('/auth/refresh');
    expect(useAuthStore.getState().accessToken).toBe('new-token');
    expect(useAuthStore.getState().user?.email).toBe('jordan@example.com');
    expect(originalRequest.headers.get('Authorization')).toBe('Bearer new-token');
    expect(requestSpy).toHaveBeenCalledWith(originalRequest);
    expect((result as unknown as { data: string }).data).toBe('retried-response');
  });

  it('marks the retried request so it is not retried a second time', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce(fakeRefreshResponse('new-token'));
    vi.spyOn(apiClient, 'request').mockResolvedValueOnce({ data: 'ok' } as never);
    const originalRequest = fakeRequest('/posts/feed');

    await handleResponseError(fake401(originalRequest));

    expect(originalRequest._retry).toBe(true);
  });

  it('does not retry a request that already carries _retry — prevents a retry loop', async () => {
    const postSpy = vi.spyOn(apiClient, 'post');
    const originalRequest = fakeRequest('/posts/feed', { _retry: true });

    await expect(handleResponseError(fake401(originalRequest))).rejects.toBeDefined();

    expect(postSpy).not.toHaveBeenCalled();
  });

  it('clears the session and rejects with the original error when the refresh itself fails', async () => {
    useAuthStore.setState({ user: fixtureUser, accessToken: 'stale-token' });
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 401 },
    });
    const originalRequest = fakeRequest('/posts/feed');
    const error = fake401(originalRequest);

    await expect(handleResponseError(error)).rejects.toBe(error);

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('does not attempt a refresh for a 401 from /auth/refresh itself (no recursive refresh)', async () => {
    const postSpy = vi.spyOn(apiClient, 'post');
    const originalRequest = fakeRequest('/auth/refresh');

    await expect(handleResponseError(fake401(originalRequest))).rejects.toBeDefined();

    expect(postSpy).not.toHaveBeenCalled();
  });

  it('keeps the session when the refresh fails with a 503 (Keycloak unreachable says nothing about the session)', async () => {
    useAuthStore.setState({ user: fixtureUser, accessToken: 'stale-token' });
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 503 },
    });
    const error = fake401(fakeRequest('/posts/feed'));

    await expect(handleResponseError(error)).rejects.toBe(error);

    expect(useAuthStore.getState().user).not.toBeNull();
    expect(useAuthStore.getState().accessToken).toBe('stale-token');
  });

  it('keeps the session when the refresh gets no response at all (network failure)', async () => {
    useAuthStore.setState({ user: fixtureUser, accessToken: 'stale-token' });
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('network error'));
    const error = fake401(fakeRequest('/posts/feed'));

    await expect(handleResponseError(error)).rejects.toBe(error);

    expect(useAuthStore.getState().user).not.toBeNull();
  });

  it.each(['/auth/callback', '/auth/reactivate', '/auth/reactivate/cancel'])(
    'does not attempt a refresh for a 401 from %s (a bad code or ticket, not an expired session)',
    async (url) => {
      const postSpy = vi.spyOn(apiClient, 'post');
      const originalRequest = fakeRequest(url);

      await expect(handleResponseError(fake401(originalRequest))).rejects.toBeDefined();

      expect(postSpy).not.toHaveBeenCalled();
    },
  );

  it('passes through non-401 errors unchanged', async () => {
    const originalRequest = fakeRequest('/posts/feed');
    const error = {
      isAxiosError: true,
      response: { status: 500 },
      config: originalRequest,
    } as unknown as AxiosError;

    await expect(handleResponseError(error)).rejects.toBe(error);
  });

  it('dedupes concurrent 401s into a single /auth/refresh call', async () => {
    let resolveRefresh!: (value: ReturnType<typeof fakeRefreshResponse>) => void;
    const pendingRefresh = new Promise<ReturnType<typeof fakeRefreshResponse>>((resolve) => {
      resolveRefresh = resolve;
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockReturnValueOnce(pendingRefresh as never);
    const requestSpy = vi.spyOn(apiClient, 'request').mockResolvedValue({ data: 'ok' } as never);

    const requestA = fakeRequest('/posts/feed');
    const requestB = fakeRequest('/groups');

    const resultA = handleResponseError(fake401(requestA));
    const resultB = handleResponseError(fake401(requestB));

    resolveRefresh(fakeRefreshResponse('shared-token'));
    await Promise.all([resultA, resultB]);

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(requestSpy).toHaveBeenCalledTimes(2);
    expect(useAuthStore.getState().accessToken).toBe('shared-token');
  });
});

describe('refreshSession (CLIENT-NOTIF-6)', () => {
  afterEach(() => {
    useAuthStore.getState().clearSession();
    vi.restoreAllMocks();
  });

  it('REST 401s, the notification socket and the chat socket asking together make one /auth/refresh call', async () => {
    let resolveRefresh!: (value: ReturnType<typeof fakeRefreshResponse>) => void;
    const pending = new Promise<ReturnType<typeof fakeRefreshResponse>>((resolve) => {
      resolveRefresh = resolve;
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockReturnValueOnce(pending as never);
    vi.spyOn(apiClient, 'request').mockResolvedValue({ data: 'ok' } as never);

    const rest = handleResponseError(fake401(fakeRequest('/posts/feed')));
    const notificationSocket = refreshSession();
    const chatSocket = refreshSession();
    resolveRefresh(fakeRefreshResponse('shared-token'));

    await Promise.all([rest, notificationSocket, chatSocket]);
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(await notificationSocket).toBe('shared-token');
    expect(await chatSocket).toBe('shared-token');
  });

  it('starts a new refresh once the previous one has settled', async () => {
    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce(fakeRefreshResponse('first'))
      .mockResolvedValueOnce(fakeRefreshResponse('second'));

    expect(await refreshSession()).toBe('first');
    expect(await refreshSession()).toBe('second');
    expect(postSpy).toHaveBeenCalledTimes(2);
  });

  it('a refusal ends the session for every waiting caller, with one call', async () => {
    useAuthStore.setState({ user: fixtureUser, accessToken: 'stale-token' });
    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 401 } });

    const results = await Promise.allSettled([refreshSession(), refreshSession()]);

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('does not sign the user out when a refusal arrives after the session was already renewed', async () => {
    // The worst case: this refresh started from "stale-token", something else (a login, another
    // refresh) renewed the session while it was in flight, then this one came back refused.
    useAuthStore.setState({ user: fixtureUser, accessToken: 'stale-token' });
    let rejectRefresh!: (reason: unknown) => void;
    const pending = new Promise((_, reject) => {
      rejectRefresh = reject;
    });
    vi.spyOn(apiClient, 'post').mockReturnValueOnce(pending as never);

    const refresh = refreshSession();
    useAuthStore.setState({ user: fixtureUser, accessToken: 'renewed-token' });
    rejectRefresh({ isAxiosError: true, response: { status: 401 } });

    await expect(refresh).rejects.toBeDefined();
    expect(useAuthStore.getState().accessToken).toBe('renewed-token');
    expect(useAuthStore.getState().user).not.toBeNull();
  });

  it('keeps the session on a 5xx and on no response', async () => {
    useAuthStore.setState({ user: fixtureUser, accessToken: 'stale-token' });
    vi.spyOn(apiClient, 'post')
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
      .mockRejectedValueOnce(new Error('network error'));

    await expect(refreshSession()).rejects.toBeDefined();
    await expect(refreshSession()).rejects.toBeDefined();

    expect(useAuthStore.getState().accessToken).toBe('stale-token');
  });
});

describe('isDefiniteRefusal', () => {
  it.each([
    [401, true],
    [403, true],
    [500, false],
    [503, false],
  ])('status %i -> %s', (status, expected) => {
    expect(isDefiniteRefusal({ isAxiosError: true, response: { status } })).toBe(expected);
  });

  it('is false when there was no response at all', () => {
    expect(isDefiniteRefusal(new Error('network error'))).toBe(false);
    expect(isDefiniteRefusal({ isAxiosError: true })).toBe(false);
  });
});

// CLIENT-SESSION-81: an expired token is renewed before the request leaves, because a public read answers 403, not 401, to it.
function jwtExpiring(inSeconds: number): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'none' })}.${encode({ exp: Math.floor(Date.now() / 1000) + inSeconds })}.sig`;
}

describe('refreshExpiredAccessToken (CLIENT-SESSION-81)', () => {
  afterEach(() => {
    useAuthStore.getState().clearSession();
    vi.restoreAllMocks();
  });

  it('reads the expiry of a JWT and never calls anything else expired', () => {
    expect(isAccessTokenExpired(jwtExpiring(-60))).toBe(true);
    expect(isAccessTokenExpired(jwtExpiring(2))).toBe(true);
    expect(isAccessTokenExpired(jwtExpiring(300))).toBe(false);
    expect(isAccessTokenExpired('not-a-jwt')).toBe(false);
    expect(isAccessTokenExpired('a.b.c')).toBe(false);
    expect(isAccessTokenExpired(null)).toBe(false);
  });

  it('refreshes first when the held token is expired, so the request leaves with the new one', async () => {
    const fresh = jwtExpiring(300);
    useAuthStore.getState().setSession(fixtureUser, jwtExpiring(-60));
    const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce(fakeRefreshResponse(fresh));
    const config = await refreshExpiredAccessToken(fakeRequest('/sessions/5'));
    expect(post).toHaveBeenCalledWith('/auth/refresh');
    expect(useAuthStore.getState().accessToken).toBe(fresh);
    expect(attachAuthHeader(config).headers.get('Authorization')).toBe(`Bearer ${fresh}`);
  });

  it('is wired into the client before the Authorization header is attached: a real request leaves with the renewed token', async () => {
    const fresh = jwtExpiring(300);
    useAuthStore.getState().setSession(fixtureUser, jwtExpiring(-60));
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce(fakeRefreshResponse(fresh));
    let sent: unknown = null;
    await apiClient.get('/sessions/5', {
      adapter: async (config) => {
        sent = config.headers.get('Authorization');
        return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
      },
    });
    expect(sent).toBe(`Bearer ${fresh}`);
  });

  it('does nothing for a live token, the refresh call itself, or when the refresh fails (the request goes on)', async () => {
    const post = vi.spyOn(apiClient, 'post');
    useAuthStore.getState().setSession(fixtureUser, jwtExpiring(300));
    await refreshExpiredAccessToken(fakeRequest('/sessions/5'));
    useAuthStore.getState().setSession(fixtureUser, jwtExpiring(-60));
    await refreshExpiredAccessToken(fakeRequest('/auth/refresh'));
    expect(post).not.toHaveBeenCalled();

    post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } });
    await expect(refreshExpiredAccessToken(fakeRequest('/sessions/5'))).resolves.toBeDefined();
    expect(post).toHaveBeenCalledTimes(1);
  });
});
