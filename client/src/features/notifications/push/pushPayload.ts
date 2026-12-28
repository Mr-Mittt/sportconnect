/**
 * CLIENT-PWA-2: the data the server puts in a web push (NTF-10, `WebPushDispatcher`). It is JSON, not text: the service worker writes the
 * sentence itself, in the language the server saw when the device registered. Nulls are omitted by the server.
 */
export interface PushPayload {
  v: 1;
  notificationId: number;
  type: string;
  entityType: string;
  entityId: string;
  /** The first actor's display name; the push carries no other name. */
  actorName?: string;
  actorCount: number;
  entityTitle?: string;
  /** A short reason some rejected or declined types carry (user content, shown as written). */
  message?: string;
  lang?: 'en' | 'vi';
  unreadCount: number;
}

/** The only payload version this client understands. A different one is shown as a generic notification (never dropped). */
export const PUSH_PAYLOAD_VERSION = 1;

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Validates a raw push body (already parsed from JSON). Returns `null` for anything that is not a version-1 payload with the fields the
 * click needs, so the caller falls back to a generic notification: a push must always show one, or the browser drops the subscription.
 */
export function parsePushPayload(raw: unknown): PushPayload | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== PUSH_PAYLOAD_VERSION) return null;
  if (typeof data.notificationId !== 'number' || !Number.isFinite(data.notificationId)) return null;
  if (
    typeof data.type !== 'string' ||
    typeof data.entityType !== 'string' ||
    typeof data.entityId !== 'string'
  )
    return null;
  const actorName = optionalString(data.actorName);
  return {
    v: PUSH_PAYLOAD_VERSION,
    notificationId: data.notificationId,
    type: data.type,
    entityType: data.entityType,
    entityId: data.entityId,
    actorName,
    actorCount:
      typeof data.actorCount === 'number' && data.actorCount >= 0
        ? data.actorCount
        : actorName
          ? 1
          : 0,
    entityTitle: optionalString(data.entityTitle),
    message: optionalString(data.message),
    lang: data.lang === 'vi' ? 'vi' : data.lang === 'en' ? 'en' : undefined,
    unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
  };
}
