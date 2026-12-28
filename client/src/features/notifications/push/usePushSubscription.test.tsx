import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/authStore';
import { useLocaleStore } from '@/app/localeStore';
import type { User } from '@/features/auth/types';
import * as pushApi from './pushApi';
import { usePushSubscription } from './usePushSubscription';

vi.mock('./pushApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./pushApi')>()),
  fetchPushPublicKey: vi.fn(),
  registerPushSubscription: vi.fn(),
  unregisterPushSubscription: vi.fn(),
}));

const api = vi.mocked(pushApi);
// base64url of the bytes 1, 2, 3, 4
const KEY = 'AQIDBA';
const OTHER_KEY = 'BQYHCA';

function bytes(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

function fakeSubscription(
  endpoint = 'https://fcm.googleapis.com/a',
  key: ArrayBuffer | null = bytes(1, 2, 3, 4),
) {
  return {
    endpoint,
    options: { applicationServerKey: key },
    toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}
type FakeSubscription = ReturnType<typeof fakeSubscription>;

interface Fakes {
  pushManager: { getSubscription: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> };
  requestPermission: ReturnType<typeof vi.fn>;
}

function installBrowser(
  options: {
    existing?: FakeSubscription | null;
    permission?: NotificationPermission;
    registered?: boolean;
  } = {},
): Fakes {
  const pushManager = {
    getSubscription: vi.fn().mockResolvedValue(options.existing ?? null),
    subscribe: vi
      .fn()
      .mockImplementation(async () => fakeSubscription('https://fcm.googleapis.com/new')),
  };
  const registration = { pushManager };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: vi
        .fn()
        .mockResolvedValue(options.registered === false ? undefined : registration),
      ready: Promise.resolve(registration),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
  const requestPermission = vi.fn().mockResolvedValue('granted');
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: options.permission ?? 'default', requestPermission });
  return { pushManager, requestPermission };
}

const user = { id: 'user-1' } as User;

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user, accessToken: 't' });
  api.fetchPushPublicKey.mockResolvedValue(KEY);
  api.registerPushSubscription.mockResolvedValue(undefined);
  api.unregisterPushSubscription.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('usePushSubscription', () => {
  it('is off when the browser can push and nothing was subscribed', async () => {
    installBrowser();
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('off'));
  });

  it('is unsupported where no service worker is registered (the dev server)', async () => {
    installBrowser({ registered: false });
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('unsupported'));
    expect(api.fetchPushPublicKey).not.toHaveBeenCalled();
  });

  it('is unavailable when the server has no keys', async () => {
    installBrowser();
    api.fetchPushPublicKey.mockRejectedValue(new Error('503'));
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });

  it('is denied when the browser blocks notifications', async () => {
    installBrowser({ permission: 'denied' });
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('denied'));
  });

  it('enable asks permission, subscribes with the server key and registers with the language', async () => {
    const fakes = installBrowser();
    useLocaleStore.getState().setLocale('vi');
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(fakes.requestPermission).toHaveBeenCalledTimes(1);
    const subscribeArgs = fakes.pushManager.subscribe.mock.calls[0]![0] as {
      userVisibleOnly: boolean;
      applicationServerKey: Uint8Array;
    };
    expect(subscribeArgs.userVisibleOnly).toBe(true);
    expect(Array.from(subscribeArgs.applicationServerKey)).toEqual([1, 2, 3, 4]);
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
    expect(api.registerPushSubscription.mock.calls[0]![1]).toBe('vi');
    expect(result.current.status).toBe('on');
    expect(localStorage.getItem('push-opt-in-user')).toBe('user-1');
  });

  it('enable stops at a refused permission and subscribes nothing', async () => {
    const fakes = installBrowser();
    fakes.requestPermission.mockResolvedValue('denied');
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(fakes.pushManager.subscribe).not.toHaveBeenCalled();
    expect(result.current.status).toBe('denied');
  });

  it('a server refusal removes the browser subscription again and shows an error', async () => {
    const fakes = installBrowser();
    const created = fakeSubscription('https://fcm.googleapis.com/new');
    fakes.pushManager.subscribe.mockResolvedValue(created);
    api.registerPushSubscription.mockRejectedValue(new Error('400'));
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('off'));

    await act(() => result.current.enable());

    expect(created.unsubscribe).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('off');
    expect(result.current.errorMessage).toBe(
      'Couldn’t change notifications on this device. Try again.',
    );
    expect(localStorage.getItem('push-opt-in-user')).toBeNull();
  });

  it('disable unregisters on the server, drops the browser subscription and forgets the opt-in', async () => {
    const existing = fakeSubscription();
    installBrowser({ existing, permission: 'granted' });
    localStorage.setItem('push-opt-in-user', 'user-1');
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('on'));

    await act(() => result.current.disable());

    expect(api.unregisterPushSubscription).toHaveBeenCalledWith('https://fcm.googleapis.com/a');
    expect(existing.unsubscribe).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('push-opt-in-user')).toBeNull();
    expect(result.current.status).toBe('off');
  });

  it('re-registers silently on load, with the current language, for the account that opted in', async () => {
    installBrowser({ existing: fakeSubscription(), permission: 'granted' });
    localStorage.setItem('push-opt-in-user', 'user-1');
    renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(api.registerPushSubscription).toHaveBeenCalledTimes(1));
    expect(api.registerPushSubscription.mock.calls[0]![1]).toBe('en');
  });

  it('registers again when the language changes, and not otherwise', async () => {
    installBrowser({ existing: fakeSubscription(), permission: 'granted' });
    localStorage.setItem('push-opt-in-user', 'user-1');
    const { rerender } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(api.registerPushSubscription).toHaveBeenCalledTimes(1));

    rerender();
    expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);

    act(() => useLocaleStore.getState().setLocale('vi'));
    await waitFor(() => expect(api.registerPushSubscription).toHaveBeenCalledTimes(2));
    expect(api.registerPushSubscription.mock.calls[1]![1]).toBe('vi');
  });

  it('does not register a subscription another account made on this browser', async () => {
    installBrowser({ existing: fakeSubscription(), permission: 'granted' });
    localStorage.setItem('push-opt-in-user', 'someone-else');
    const { result } = renderHook(() => usePushSubscription(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('off'));
    expect(api.registerPushSubscription).not.toHaveBeenCalled();
  });

  it('replaces a subscription made with another public key', async () => {
    const stale = fakeSubscription('https://fcm.googleapis.com/stale', bytes(9, 9, 9));
    const fakes = installBrowser({ existing: stale, permission: 'granted' });
    localStorage.setItem('push-opt-in-user', 'user-1');
    api.fetchPushPublicKey.mockResolvedValue(OTHER_KEY);
    renderHook(() => usePushSubscription(), { wrapper });

    await waitFor(() => expect(api.registerPushSubscription).toHaveBeenCalledTimes(1));
    expect(stale.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fakes.pushManager.subscribe).toHaveBeenCalledTimes(1);
    expect(api.registerPushSubscription.mock.calls[0]![0]).not.toBe(stale);
  });

  it('release removes the subscription and gives up waiting for a server that does not answer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const existing = fakeSubscription();
      installBrowser({ existing, permission: 'granted' });
      localStorage.setItem('push-opt-in-user', 'user-1');
      api.unregisterPushSubscription.mockReturnValue(new Promise(() => undefined));
      const { result } = renderHook(() => usePushSubscription(), { wrapper });
      await waitFor(() => expect(result.current.status).toBe('on'));

      let finished = false;
      const release = result.current.release().then(() => {
        finished = true;
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2900);
      });
      expect(finished).toBe(false);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      await release;
      expect(finished).toBe(true);
      expect(api.unregisterPushSubscription).toHaveBeenCalledWith('https://fcm.googleapis.com/a');
    } finally {
      vi.useRealTimers();
    }
  });
});
