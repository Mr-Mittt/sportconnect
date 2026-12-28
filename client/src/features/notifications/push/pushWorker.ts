import {
  buildGenericPushNotification,
  buildPushNotification,
  type PushNotificationSpec,
} from './pushContent';
import { parsePushPayload } from './pushPayload';
import { parsePushOpenTarget, pushOpenMessage, pushOpenUrl } from './pushOpenTarget';

/**
 * CLIENT-PWA-2: the two decisions of the service worker, written against small interfaces so a unit test can drive them with fakes (a
 * test cannot raise a real push or a real tap). `src/sw.ts` only wires the real worker objects into these.
 */

export interface PushHandlerDeps {
  /** Switches the language the notification text is written in (the payload's `lang`). */
  setLanguage: (language: 'en' | 'vi') => Promise<unknown>;
  /** Shows the notification (`registration.showNotification`). */
  show: (spec: PushNotificationSpec) => Promise<void>;
}

/**
 * A push arrived. `readJson` reads the body (it may throw: no body, or not JSON). A readable version-1 payload becomes the bell's sentence
 * in the payload's language (English when it names none). Anything else becomes the generic notification: every push must show one, or the
 * browser drops the subscription.
 */
export async function handlePush(readJson: () => unknown, deps: PushHandlerDeps): Promise<void> {
  let raw: unknown = null;
  try {
    raw = readJson();
  } catch {
    raw = null;
  }
  const payload = parsePushPayload(raw);
  await deps.setLanguage(payload?.lang ?? 'en');
  await deps.show(payload ? buildPushNotification(payload) : buildGenericPushNotification());
}

/** One open window of the app, as the worker sees it (`WindowClient`). */
export interface AppWindow {
  focus: () => Promise<unknown>;
  postMessage: (message: unknown) => void;
}

export interface ClickHandlerDeps {
  /** The windows of this app that are open (`clients.matchAll({ type: 'window' })`). */
  listWindows: () => Promise<AppWindow[]>;
  openWindow: (url: string) => Promise<unknown>;
}

/**
 * The user tapped a notification (`data` is what `buildPushNotification` stored). An open window is brought to the front and told which
 * notification to open (the running app routes it, as a bell click does: a session opens as a modal, which no URL can do). With no window
 * open, a new one starts on a URL that carries the same target. A notification without a readable target (the generic one) just opens the app.
 */
export async function handleNotificationClick(
  data: unknown,
  deps: ClickHandlerDeps,
): Promise<void> {
  const target = parsePushOpenTarget(data);
  const windows = await deps.listWindows();
  const window = windows[0];
  if (window) {
    await window.focus();
    if (target) window.postMessage(pushOpenMessage(target));
    return;
  }
  await deps.openWindow(target ? pushOpenUrl(target) : '/');
}
