import i18next from 'i18next';
import { BRAND_NAME } from '@/shared/lib/brand';
import { getNotificationText, notificationTextToString } from '../notificationText';
import type { Notification, NotificationType } from '../types';
import type { PushPayload } from './pushPayload';
import type { PushOpenTarget } from './pushOpenTarget';

/** What the worker passes to `registration.showNotification`. `data` is what a tap reads back (absent on the generic notification). */
export interface PushNotificationSpec {
  title: string;
  options: {
    body: string;
    /** One tag per notification: a second push for the same notification replaces the first instead of stacking. */
    tag: string;
    icon: string;
    data?: PushOpenTarget;
  };
}

const ICON = '/icons/icon-192.png';

/**
 * The notification for a valid payload: the brand as the title and, as the body, the very sentence the bell shows (`getNotificationText`),
 * so the wording lives in one place. The caller sets the i18next language first (the payload's `lang`).
 *
 * The push carries only the first actor's name, so a non-like row names that one person; a like row counts the rest with `actorCount`,
 * as the bell does. A type this client has never heard of gets the generic sentence (`enums:notifications.fallback`).
 */
export function buildPushNotification(payload: PushPayload): PushNotificationSpec {
  const notification: Notification = {
    id: payload.notificationId,
    type: payload.type as NotificationType,
    entityType: payload.entityType,
    entityId: payload.entityId,
    actorIds: [],
    actorCount: payload.actorCount,
    isRead: false,
    createdAt: '',
    updatedAt: '',
    actors: payload.actorName ? [{ id: '', fullName: payload.actorName }] : [],
    entityTitle: payload.entityTitle ?? null,
    message: payload.message ?? null,
  };
  const sentence = notificationTextToString(getNotificationText(notification));
  return {
    title: BRAND_NAME,
    options: {
      body: payload.message ? `${sentence}\n${payload.message}` : sentence,
      tag: `notification-${payload.notificationId}`,
      icon: ICON,
      data: {
        notificationId: payload.notificationId,
        type: payload.type,
        entityType: payload.entityType,
        entityId: payload.entityId,
      },
    },
  };
}

/**
 * The notification for a push that could not be read (no body, not JSON, another version). A push must always show something: a browser
 * that sees a push with no visible result drops the subscription. It carries no target, so a tap just opens the app.
 */
export function buildGenericPushNotification(): PushNotificationSpec {
  return {
    title: BRAND_NAME,
    options: {
      body: i18next.t('enums:notifications.fallback'),
      tag: 'notification-generic',
      icon: ICON,
    },
  };
}
