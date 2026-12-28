/**
 * CLIENT-PWA-2: which account turned push on **on this device**. A browser's push subscription belongs to the browser, not to an account,
 * so a second person signing in on a shared device must not be registered silently just because the first one subscribed. The silent
 * re-register on load runs only for the account recorded here; turning push off, or signing out, clears it. It holds a user id (not a
 * credential), the same kind of value `localeStore` keeps in `localStorage`.
 */
const KEY = 'push-opt-in-user';

export function readPushOptIn(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function writePushOptIn(userId: string): void {
  try {
    localStorage.setItem(KEY, userId);
  } catch {
    // Storage unavailable (private mode): the switch still works for this visit, it just is not restored on the next load.
  }
}

export function clearPushOptIn(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
