/**
 * CLIENT-PWA-1: registers /sw.js (src/sw.ts) after the page has loaded. Production build only: the Vite dev server and the e2e runs
 * never register it. A browser without service workers, or a failed registration, changes nothing for the user.
 */
export function registerServiceWorker(isProduction: boolean = import.meta.env.PROD): void {
  if (!isProduction || !('serviceWorker' in navigator)) return;
  window.addEventListener(
    'load',
    () => {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    },
    { once: true },
  );
}
