/**
 * CLIENT-PWA-2: can this browser take a web push, and if not, is it only because the app is not installed yet?
 *  - `supported`: service workers, the Push API and notifications are all there.
 *  - `ios-install`: an iPhone or iPad where the page is a Safari tab. Apple delivers web push only to an app added to the Home Screen
 *    (iOS 16.4+), and a tab has no `PushManager`, so the section explains it instead of offering a switch that cannot work.
 *  - `unsupported`: anything else (an old browser, a webview): the section is not shown.
 */
export type PushSupport = 'supported' | 'ios-install' | 'unsupported';

export interface PushEnvironment {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** The page runs as an installed app (display-mode standalone, or Safari's `navigator.standalone`). */
  isStandalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}

/** The real browser's answers. */
export function readPushEnvironment(): PushEnvironment {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    isStandalone:
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches),
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
  };
}

/** An iPad that reports itself as a Mac (`MacIntel` with a touch screen) counts as iOS. */
function isIos(env: PushEnvironment): boolean {
  return (
    /iPad|iPhone|iPod/.test(env.userAgent) ||
    (env.platform === 'MacIntel' && env.maxTouchPoints > 1)
  );
}

export function detectPushSupport(env: PushEnvironment = readPushEnvironment()): PushSupport {
  if (env.hasServiceWorker && env.hasPushManager && env.hasNotification) return 'supported';
  if (isIos(env) && !env.isStandalone) return 'ios-install';
  return 'unsupported';
}
