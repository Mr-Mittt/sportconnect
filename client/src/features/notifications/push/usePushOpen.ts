import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { NotificationType } from '../types';
import { notificationKeys } from '../queryKeys';
import { useMarkNotificationRead } from '../useMarkNotificationRead';
import {
  routeNotificationTarget,
  type NotificationRouteHandlers,
} from '../useNotificationBellData';
import {
  parsePushOpenMessage,
  readPushOpenTarget,
  stripPushOpenParams,
  type PushOpenTarget,
} from './pushOpenTarget';

/**
 * CLIENT-PWA-2: opens what a tapped web push is about, the way a bell click does (marks the notification read, then the same routing).
 * Two ways in, because the service worker cannot open a session modal through a URL:
 *  - a window the worker had to open starts on `/?pushOpen=…`: read once, then the parameters are removed (`replace`, so Back and a
 *    reload do not open it again). Signed out, the sign-in redirect drops the parameters: the tap opens the app and nothing more.
 *  - a window that was already open gets a `push-open` message from the worker.
 * Mounted once, in `AppShell` (the signed-in shell), with the same handlers the bell uses. The latest handlers are read through a ref so
 * the message listener is added once and never goes stale.
 */
export function usePushOpen(handlers: NotificationRouteHandlers): void {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const queryClient = useQueryClient();
  const markRead = useMarkNotificationRead();
  const markReadMutate = markRead.mutate;

  const open = useRef<(target: PushOpenTarget) => void>(() => undefined);
  // Declared before the two effects below, so they always see this render's handlers.
  useEffect(() => {
    open.current = (target) => {
      // The optimistic decrement only works for a row already in the cached list, and a tap usually opens a cold or resumed
      // app that has not loaded it (the socket was asleep), so the badge would stay stale: refetch the real count and list.
      markReadMutate(target.notificationId, {
        onSettled: () => {
          void queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
          void queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
        },
      });
      routeNotificationTarget({ ...target, type: target.type as NotificationType }, handlers);
    };
  });

  useEffect(() => {
    const target = readPushOpenTarget(search);
    if (target === null) return;
    navigate({ pathname, search: stripPushOpenParams(search), hash }, { replace: true });
    open.current(target);
  }, [search, pathname, hash, navigate]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const target = parsePushOpenMessage(event.data);
      if (target !== null) open.current(target);
    };
    const worker = navigator.serviceWorker;
    worker.addEventListener('message', onMessage);
    return () => worker.removeEventListener('message', onMessage);
  }, []);
}
