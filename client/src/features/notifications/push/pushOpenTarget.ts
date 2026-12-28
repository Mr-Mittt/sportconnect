/**
 * CLIENT-PWA-2: what a tap on a push hands to the running app, the same four fields the bell's click routes by. It travels two ways:
 * as a `postMessage` to a window that is already open, or as query parameters on the URL of a window the service worker has to open.
 * Both ends (the worker and `usePushOpen`) use this one module, so they cannot drift apart.
 */
export interface PushOpenTarget {
  notificationId: number;
  type: string;
  entityType: string;
  entityId: string;
}

/** The `kind` of the message the worker posts to an open window. */
export const PUSH_OPEN_MESSAGE = 'push-open';

const PARAM_ID = 'pushOpen';
const PARAM_TYPE = 'pushType';
const PARAM_ENTITY_TYPE = 'pushEntityType';
const PARAM_ENTITY_ID = 'pushEntityId';
const ALL_PARAMS = [PARAM_ID, PARAM_TYPE, PARAM_ENTITY_TYPE, PARAM_ENTITY_ID];

/** The URL (relative to the app root) a freshly opened window starts on. */
export function pushOpenUrl(target: PushOpenTarget): string {
  const params = new URLSearchParams({
    [PARAM_ID]: String(target.notificationId),
    [PARAM_TYPE]: target.type,
    [PARAM_ENTITY_TYPE]: target.entityType,
    [PARAM_ENTITY_ID]: target.entityId,
  });
  return `/?${params.toString()}`;
}

/** Reads a target from a location's `search`, or `null` when the URL carries none (or an incomplete one). */
export function readPushOpenTarget(search: string): PushOpenTarget | null {
  const params = new URLSearchParams(search);
  const id = Number(params.get(PARAM_ID));
  const type = params.get(PARAM_TYPE);
  const entityType = params.get(PARAM_ENTITY_TYPE);
  const entityId = params.get(PARAM_ENTITY_ID);
  if (!Number.isInteger(id) || id <= 0 || !type || !entityType || !entityId) return null;
  return { notificationId: id, type, entityType, entityId };
}

/** `search` without the push parameters (every other parameter is kept), so a reload does not open the target again. */
export function stripPushOpenParams(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of ALL_PARAMS) params.delete(name);
  const rest = params.toString();
  return rest === '' ? '' : `?${rest}`;
}

/** The message the worker posts to an open window. */
export function pushOpenMessage(target: PushOpenTarget): {
  kind: typeof PUSH_OPEN_MESSAGE;
  target: PushOpenTarget;
} {
  return { kind: PUSH_OPEN_MESSAGE, target };
}

/** Validates a target read from a notification's `data` or a message; `null` when it is not a well-formed target. */
export function parsePushOpenTarget(data: unknown): PushOpenTarget | null {
  if (typeof data !== 'object' || data === null) return null;
  const target = data as Record<string, unknown>;
  if (
    typeof target.notificationId !== 'number' ||
    typeof target.type !== 'string' ||
    typeof target.entityType !== 'string' ||
    typeof target.entityId !== 'string'
  ) {
    return null;
  }
  return {
    notificationId: target.notificationId,
    type: target.type,
    entityType: target.entityType,
    entityId: target.entityId,
  };
}

/** Reads a `message` event's data, or `null` when it is not a well-formed push-open message. */
export function parsePushOpenMessage(data: unknown): PushOpenTarget | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as { kind?: unknown; target?: unknown };
  return message.kind === PUSH_OPEN_MESSAGE ? parsePushOpenTarget(message.target) : null;
}
