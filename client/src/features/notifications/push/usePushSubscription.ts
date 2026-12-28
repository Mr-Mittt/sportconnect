import { useQuery } from '@tanstack/react-query';
import i18next from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore } from '@/app/authStore';
import { useLocaleStore } from '@/app/localeStore';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import {
  fetchPushPublicKey,
  registerPushSubscription,
  unregisterPushSubscription,
  urlBase64ToUint8Array,
} from './pushApi';
import { clearPushOptIn, readPushOptIn, writePushOptIn } from './pushOptIn';
import { detectPushSupport } from './pushSupport';

/**
 * What the Notifications section of Account Settings shows. Each value means exactly one thing and is recomputed from the browser and the
 * server on every render, never stored:
 *  - `loading`: the service worker or the server's key is still being read.
 *  - `unsupported`: this browser cannot take a push, or no service worker is registered (the dev server and the e2e runs register none).
 *  - `unavailable`: the server has no VAPID keys (503 `PUSH_NOT_CONFIGURED`) or could not be asked.
 *  - `ios-install`: an iPhone or iPad tab: add the app to the Home Screen first.
 *  - `denied`: the user blocked notifications for this site; only the browser's own settings can change that.
 *  - `off` / `on`: this account has (or has not) subscribed this device.
 */
export type PushStatus =
  'loading' | 'unsupported' | 'unavailable' | 'ios-install' | 'denied' | 'off' | 'on';

export interface PushSubscriptionControl {
  status: PushStatus;
  /** An enable or disable is running: the switch is disabled so a double tap cannot start two. */
  isBusy: boolean;
  /** The localized reason the last enable failed, or `null`. */
  errorMessage: string | null;
  /** Asks for permission, subscribes the browser and registers the subscription with the server. */
  enable: () => Promise<void>;
  /** Removes the subscription from the server and the browser. */
  disable: () => Promise<void>;
  /** Sign-out: the same as `disable`, best-effort and bounded in time, so it never keeps a user from signing out. */
  release: () => Promise<void>;
}

/** How long `release` waits for the server before it gives up and lets the sign-out go on. */
const RELEASE_TIMEOUT_MS = 3000;

function sameKey(subscription: PushSubscription, publicKey: string): boolean {
  const current = subscription.options.applicationServerKey;
  if (current === null || current === undefined) return false;
  const have = new Uint8Array(current);
  const want = urlBase64ToUint8Array(publicKey);
  return have.length === want.length && have.every((byte, index) => byte === want[index]);
}

/**
 * CLIENT-PWA-2: this device's web-push subscription, for the signed-in account (NTF-10's API). Mounted once, in `AppShell`, because it
 * also keeps the registration current:
 *  - **Silent re-register.** When this account turned push on here and the browser still has the subscription, it is PUT again on app
 *    load and whenever the language changes (the server stores the language the push text is written in). A subscription made with
 *    another public key (the server's keys were replaced) is swapped for a new one.
 *  - **Opt-in per account** (`pushOptIn`): another account on the same browser is not registered silently.
 *  - **Sign-out** calls `release`.
 */
export function usePushSubscription(): PushSubscriptionControl {
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const locale = useLocaleStore((state) => state.locale);

  const [support] = useState(detectPushSupport);
  // `undefined`: still looking. `null`: no service worker registered.
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null | undefined>(
    undefined,
  );
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    support === 'supported' ? Notification.permission : 'default',
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (support !== 'supported') return;
    let cancelled = false;
    void (async () => {
      try {
        if ((await navigator.serviceWorker.getRegistration()) === undefined) {
          if (!cancelled) setRegistration(null);
          return;
        }
        const ready = await navigator.serviceWorker.ready;
        const existing = await ready.pushManager.getSubscription();
        if (cancelled) return;
        setRegistration(ready);
        setSubscription(existing);
      } catch {
        if (!cancelled) setRegistration(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [support]);

  const keyQuery = useQuery({
    queryKey: ['notifications', 'push', 'public-key'],
    queryFn: fetchPushPublicKey,
    enabled: registration !== undefined && registration !== null,
    retry: false,
    staleTime: Infinity,
  });
  const publicKey = keyQuery.data ?? null;

  const optedIn = userId !== null && readPushOptIn() === userId;
  // The last registration the server confirmed (endpoint, language, account), so enabling does not register twice and a rerender never repeats a PUT.
  const registeredRef = useRef<string | null>(null);
  const swappedRef = useRef<string | null>(null);
  const registrationKey = (endpoint: string) => `${userId}|${locale}|${endpoint}`;

  // Silent re-register (see the hook's comment). Runs when the account, the language or the key changes, and once the worker is read.
  useEffect(() => {
    if (
      !registration ||
      publicKey === null ||
      subscription === null ||
      permission !== 'granted' ||
      !optedIn
    )
      return;
    let cancelled = false;
    void (async () => {
      try {
        let current = subscription;
        // A swap happens once per endpoint: a browser that reports no key on the new subscription must not be swapped for ever.
        if (swappedRef.current !== current.endpoint && !sameKey(current, publicKey)) {
          await current.unsubscribe();
          current = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
          swappedRef.current = current.endpoint;
          if (!cancelled) setSubscription(current);
        }
        if (registeredRef.current === registrationKey(current.endpoint)) return;
        await registerPushSubscription(current, locale);
        registeredRef.current = registrationKey(current.endpoint);
      } catch {
        // Invisible by design: the next load tries again, and a row the server could not refresh is dropped by it on the first 404 or 410.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registrationKey only reads userId and locale; userId is covered by optedIn.
  }, [registration, publicKey, subscription, permission, optedIn, locale]);

  const enable = useCallback(async () => {
    if (!registration || publicKey === null || userId === null) return;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') return;
      let current = await registration.pushManager.getSubscription();
      if (current !== null && !sameKey(current, publicKey)) {
        await current.unsubscribe();
        current = null;
      }
      const created =
        current ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      try {
        await registerPushSubscription(created, locale);
      } catch (error) {
        // The server refused it: leave no browser subscription behind that the server does not know.
        await created.unsubscribe().catch(() => undefined);
        throw error;
      }
      registeredRef.current = registrationKey(created.endpoint);
      writePushOptIn(userId);
      setSubscription(created);
    } catch (error) {
      setErrorMessage(
        getCodedErrorMessage(error) ?? i18next.t('accountSettings:push.error.generic'),
      );
    } finally {
      setIsBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registrationKey only reads userId and locale, both listed.
  }, [registration, publicKey, userId, locale]);

  /** Unregisters on the server (best effort), then drops the browser subscription, then forgets the opt-in. Never throws. */
  const remove = useCallback(async () => {
    const current =
      subscription ?? (await registration?.pushManager.getSubscription().catch(() => null)) ?? null;
    if (current !== null) {
      await unregisterPushSubscription(current.endpoint).catch(() => undefined);
      await current.unsubscribe().catch(() => undefined);
    }
    clearPushOptIn();
    registeredRef.current = null;
    setSubscription(null);
  }, [registration, subscription]);

  const disable = useCallback(async () => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      await remove();
    } finally {
      setIsBusy(false);
    }
  }, [remove]);

  const release = useCallback(async () => {
    await Promise.race([
      remove(),
      new Promise<void>((resolve) => setTimeout(resolve, RELEASE_TIMEOUT_MS)),
    ]);
  }, [remove]);

  let status: PushStatus;
  if (support === 'unsupported') status = 'unsupported';
  else if (support === 'ios-install') status = 'ios-install';
  else if (registration === undefined) status = 'loading';
  else if (registration === null) status = 'unsupported';
  else if (keyQuery.isError) status = 'unavailable';
  else if (publicKey === null) status = 'loading';
  else if (permission === 'denied') status = 'denied';
  else status = subscription !== null && permission === 'granted' && optedIn ? 'on' : 'off';

  return { status, isBusy, errorMessage, enable, disable, release };
}
